"""Evaluate the frozen checkpoint on each external dataset independently."""
import argparse
import csv
import hashlib
from collections import Counter, defaultdict
from io import TextIOWrapper
import json
from pathlib import Path
from zipfile import ZipFile

from post_sentiment.artefacts import load_bundle
from post_sentiment.benchmark import read_verified
from post_sentiment.metrics import score
from post_sentiment.text import normalise
from post_sentiment.triage import score_mentions

MAPPING = {
    "positive": set("admiration amusement approval caring desire excitement gratitude joy love optimism pride relief".split()),
    "negative": set("anger annoyance disappointment disapproval disgust embarrassment fear grief nervousness remorse sadness".split()),
    "neutral": {"neutral"},
}


def reddit_rows(directory):
    names = (directory / "emotions.txt").read_text().splitlines()
    mapping = {emotion: label for label, emotions in MAPPING.items() for emotion in emotions}
    with (directory / "go-test.tsv").open(encoding="utf-8", newline="") as source:
        for text, ids, _ in csv.reader(source, delimiter="\t", quoting=csv.QUOTE_NONE):
            mapped = {mapping.get(names[int(index)]) for index in ids.split(",")}
            yield text, next(iter(mapped)) if len(mapped) == 1 and None not in mapped else None


def airline_rows(directory):
    with ZipFile(directory / "airline.zip") as archive:
        name, = [name for name in archive.namelist() if name.endswith("Tweets.csv")]
        with TextIOWrapper(archive.open(name), encoding="utf-8-sig", newline="") as source:
            for row in csv.DictReader(source):
                yield row["text"], row["airline_sentiment"]


def instagram_rows(directory):
    with (directory / "instagram-test.csv").open(encoding="utf-8-sig", newline="") as source:
        for row in csv.DictReader(source):
            if row["split"] == "test" and row["category"] == "human":
                yield row["text"], row["sentiment_label_rater1"]


def youtube_rows(directory):
    response = json.loads((directory / "youtube-slice.json").read_text())
    for entry in response["rows"]:
        row = entry["row"]
        yield row["CommentText"], row["Sentiment"].strip().lower()


def evaluate(classifier, source, reference):
    counts = Counter()
    grouped = defaultdict(list)
    for text, label in source:
        counts["source_rows"] += 1
        key = normalise(text)
        if label not in MAPPING or not key:
            counts["unmapped_or_empty"] += 1
        elif key in reference:
            counts["exact_train_or_validation_overlap"] += 1
        else:
            grouped[key].append((text, label))
    rows = []
    for group in grouped.values():
        if len({label for _, label in group}) > 1:
            counts["conflicting_duplicate_rows"] += len(group)
        else:
            counts["duplicate_rows_removed"] += len(group) - 1
            rows.append(group[0])
    counts["eligible"] = len(rows)
    actual, predicted = [], []
    for start in range(0, len(rows), 1000):
        batch = rows[start:start + 1000]
        scored = score_mentions(classifier, [{"text": text} for text, _ in batch])
        for (_, label), item in zip(batch, scored, strict=True):
            if item["prediction"] is None:
                counts["abstained"] += 1
            else:
                actual.append(label)
                predicted.append(item["prediction"]["label"])
    counts["scored"] = len(actual)
    metrics = score(actual, predicted)
    metrics["macro_recall"] = sum(item["recall"] for item in metrics["class_metrics"].values()) / len(MAPPING)
    return {"counts": dict(counts), "scored_metrics": metrics}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("model", "tweeteval", "inputs", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    bundle = load_bundle(args.model)
    reference = {normalise(text) for name in ("train", "val")
                 for text in read_verified(args.tweeteval, f"{name}_text.txt")[0]}
    paths = [args.inputs / name for name in ("go-test.tsv", "emotions.txt", "airline.zip", "instagram-test.csv", "youtube-slice.json")]

    def sha(path):
        return hashlib.sha256(path.read_bytes()).hexdigest()

    results = {
        "checkpoint_sha256": sha(args.model),
        "input_sha256": {path.name: sha(path) for path in paths},
        "reddit_goemotions_mapped": evaluate(bundle["classifier"], reddit_rows(args.inputs), reference),
        "airline_complaints": evaluate(bundle["classifier"], airline_rows(args.inputs), reference),
        "instagram_human_category_pilot": evaluate(bundle["classifier"], instagram_rows(args.inputs), reference),
        "youtube_publisher_label_stress": evaluate(bundle["classifier"], youtube_rows(args.inputs), reference),
    }
    args.output.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
