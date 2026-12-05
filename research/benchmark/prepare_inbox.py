"""Sample historical dataset posts into a local preview without account metadata."""
import argparse
import csv
import hashlib
from datetime import datetime
from io import TextIOWrapper
from pathlib import Path
import random
from zipfile import ZipFile

from post_sentiment.ingest import MAX_TEXT, OPTIONAL, REQUIRED
from post_sentiment.text import normalise

from .evaluate_transfer import facebook_rows, reddit_rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--external-inputs", type=Path, help="Also sample Reddit and Facebook")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--count", type=int, default=24)
    args = parser.parse_args()
    if not 1 <= args.count <= 250:
        parser.error("Select between 1 and 250 preview posts.")
    posts = {}
    with ZipFile(args.archive) as archive:
        name, = [name for name in archive.namelist() if name.endswith("Tweets.csv")]
        with TextIOWrapper(archive.open(name), encoding="utf-8-sig", newline="") as source:
            for row in csv.DictReader(source):
                text = row["text"]
                key = normalise(text)
                if not key or len(text) > MAX_TEXT:
                    continue
                posts.setdefault(key, {
                    "post_id": "airline-" + row["tweet_id"], "platform": "X",
                    "author": "Dataset participant", "text": text,
                    "created_at": datetime.fromisoformat(row["tweet_created"]).isoformat(),
                    "source_label": "US Airline Sentiment · historical dataset post",
                })
    rng = random.Random(args.seed)
    if args.external_inputs:
        if args.count < 3:
            parser.error("Select at least 3 posts for a mixed sample.")
        target, remainder = divmod(args.count, 3)
        selection = rng.sample(list(posts.values()), target + remainder)
        seen = {normalise(row["text"]) for row in selection}
        for platform, dataset, loader in (
            ("Reddit", "GoEmotions", reddit_rows), ("Facebook", "Universal Joy", facebook_rows),
        ):
            candidates = {}
            for text, _ in loader(args.external_inputs):
                key = normalise(text)
                if key and key not in seen and len(text) <= MAX_TEXT:
                    candidates.setdefault(key, text)
            for key, text in rng.sample(list(candidates.items()), target):
                seen.add(key)
                selection.append({
                    "post_id": platform.lower() + "-" + hashlib.sha256(key.encode()).hexdigest()[:20],
                    "platform": platform, "author": "Dataset participant", "text": text,
                    "created_at": "", "source_label": dataset + " · historical dataset post",
                })
        rng.shuffle(selection)
    else:
        selection = rng.sample(list(posts.values()), args.count)
    with args.output.open("x", encoding="utf-8", newline="") as output:
        writer = csv.DictWriter(output, (*REQUIRED, *OPTIONAL))
        writer.writeheader()
        writer.writerows(selection)


if __name__ == "__main__":
    main()
