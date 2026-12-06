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


def tiktok_rows(directory):
    with ZipFile(directory / "tiktok-labels.zip") as archive:
        name, = [name for name in archive.namelist() if Path(name).name == "lable_data_dict.json"]
        comments = json.loads(archive.read(name))
    test_ids = json.loads((directory / "tiktok-test.json").read_text(encoding="utf-8"))
    if len(test_ids) != len(set(test_ids)):
        raise ValueError("The published TikTok test split contains duplicate identifiers.")
    for identifier in test_ids:
        row = comments[identifier]
        yield row["comment"], row["opinion_label"]


def facebook_rows(directory):
    import pyarrow.parquet as parquet

    source = parquet.read_table(directory / "facebook-universal-joy.parquet",
                                columns=["text", "emotion", "language"])
    polarity = {"joy": "positive", "sadness": "negative", "anger": "negative", "fear": "negative"}
    for row in source.to_pylist():
        if row["language"] == "en":
            yield row["text"], polarity.get(row["emotion"])


def evaluate(classifier, source, reference, *, macro_labels=tuple(MAPPING)):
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
    if not actual:
        return {"counts": dict(counts), "scored_metrics": None}
    metrics = score(actual, predicted)
    for metric, name in (("recall", "macro_recall"), ("f1-score", "macro_f1")):
        metrics[name] = sum(metrics["class_metrics"][label][metric] for label in macro_labels) / len(macro_labels)
    metrics["macro_labels"] = list(macro_labels)
    return {"counts": dict(counts), "scored_metrics": metrics}


SOURCE_FILES = (
    "go-test.tsv", "emotions.txt", "airline.zip", "instagram-test.csv",
    "youtube-slice.json", "tiktok-test.json", "tiktok-labels.zip", "facebook-universal-joy.parquet",
)


def sha256(path):
    with path.open("rb") as source:
        digest = hashlib.sha256()
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
        return digest.hexdigest()


def input_hashes(directory):
    return {name: sha256(directory / name) for name in SOURCE_FILES}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("model", "tweeteval", "inputs", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    bundle = load_bundle(args.model)
    reference = {normalise(text) for name in ("train", "val")
                 for text in read_verified(args.tweeteval, f"{name}_text.txt")[0]}
    results = {
        "checkpoint_sha256": sha256(args.model),
        "input_sha256": input_hashes(args.inputs),
        "reddit_goemotions_mapped": evaluate(bundle["classifier"], reddit_rows(args.inputs), reference),
        "airline_complaints": evaluate(bundle["classifier"], airline_rows(args.inputs), reference),
        "instagram_human_category_pilot": evaluate(bundle["classifier"], instagram_rows(args.inputs), reference),
        "facebook_universal_joy_polarity_proxy": evaluate(
            bundle["classifier"], facebook_rows(args.inputs), reference, macro_labels=("negative", "positive"),
        ),
        "tiktok_csmv_opinion_transfer": evaluate(bundle["classifier"], tiktok_rows(args.inputs), reference),
        "youtube_publisher_label_stress": evaluate(bundle["classifier"], youtube_rows(args.inputs), reference),
    }
    args.output.write_text(json.dumps(results, indent=2, allow_nan=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
