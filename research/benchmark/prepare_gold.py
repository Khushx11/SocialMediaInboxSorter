"""Prepare a blinded packet from a locally approved and screened candidate CSV."""
import argparse
import csv
import hashlib
import json
from collections import Counter
from pathlib import Path

from post_sentiment.benchmark import read_verified
from post_sentiment.text import normalise

FIELDS = ("platform", "source_ref", "source_revision", "stratum", "text")
TARGETS = {"X": 200, "TikTok": 200, "Instagram": 200, "YouTube": 125, "Reddit": 125}


def prepare(candidates, output, training, seed, breadth, official_test):
    targets = {key: TARGETS[key] for key in ("X", "TikTok", "Instagram", breadth)}
    excluded = Counter()
    with candidates.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        if not set(FIELDS).issubset(reader.fieldnames or []):
            raise ValueError("Missing candidate fields. Required: " + ", ".join(FIELDS))
        eligible = []
        for row in reader:
            if any(not (row.get(field) or "").strip() for field in FIELDS):
                raise ValueError(f"Missing candidate value at CSV line {reader.line_num}.")
            if row["platform"] not in targets:
                raise ValueError(f"Unexpected platform at CSV line {reader.line_num}.")
            if row["platform"] == "X" and row["text"] not in official_test:
                raise ValueError(f"X text is absent from the official test split at CSV line {reader.line_num}.")
            eligible.append({field: row[field] for field in FIELDS})

    def key(row):
        payload = json.dumps([seed, *(row[field] for field in FIELDS)], ensure_ascii=False)
        return hashlib.sha256(payload.encode()).hexdigest()

    sampled = []
    seen = set(training)
    references = set()
    counts = Counter()
    for row in sorted(eligible, key=key):
        text = normalise(row["text"])
        reference = (row["platform"], row["source_ref"], row["source_revision"])
        if not text or text in seen or reference in references:
            excluded[row["platform"]] += 1
            continue
        if counts[row["platform"]] >= targets[row["platform"]]:
            continue
        seen.add(text)
        references.add(reference)
        counts[row["platform"]] += 1
        sampled.append({"item_id": key(row), **row})

    shortages = {platform: target - counts[platform] for platform, target in targets.items()
                 if counts[platform] < target}
    if shortages:
        raise ValueError(f"Eligible candidate shortages: {shortages}")

    output.mkdir(mode=0o700)
    for filename, fields in (
        ("private-source-map.csv", ("item_id", *FIELDS)),
        ("reviewer-a.csv", ("item_id", "text", "label", "reason")),
        ("reviewer-b.csv", ("item_id", "text", "label", "reason")),
    ):
        with (output / filename).open("x", encoding="utf-8", newline="") as destination:
            writer = csv.DictWriter(destination, fieldnames=fields, extrasaction="ignore")
            writer.writeheader()
            writer.writerows(sampled)

    manifest = {"seed": seed, "candidate_sha256": hashlib.sha256(candidates.read_bytes()).hexdigest(),
                "selected": dict(counts), "excluded_before_quota": dict(excluded)}
    (output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("candidates", type=Path)
    parser.add_argument("tweeteval", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--seed", required=True)
    parser.add_argument("--breadth", choices=["YouTube", "Reddit"], default="Reddit")
    args = parser.parse_args()
    training = {normalise(text) for split in ("train", "val")
                for text in read_verified(args.tweeteval, f"{split}_text.txt")[0]}
    official_test = set(read_verified(args.tweeteval, "test_text.txt")[0])
    try:
        prepare(args.candidates, args.output, training, args.seed, args.breadth, official_test)
    except ValueError as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
