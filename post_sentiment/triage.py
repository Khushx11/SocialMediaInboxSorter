"""Bounded CSV intake and explainable mention ordering."""
import csv
from io import StringIO

from .inference import has_model_features, score_features
from .text import normalise
from .priority import priority

FIELDS = ("text", "author", "handle", "timestamp", "platform", "url")
MAX_ROWS = 5000
MAX_TEXT = 1000


def read_mentions(body):
    reader = csv.DictReader(StringIO(body, newline=""), strict=True)
    counts = dict(detected=0, empty=0, duplicate=0, over_limit=0)
    mentions, seen = [], set()
    try:
        columns = reader.fieldnames or []
        if "text" not in columns:
            raise ValueError("The file needs a text column.")
        if len(columns) != len(set(columns)):
            raise ValueError("Column names must be unique.")
        for entry in reader:
            counts["detected"] += 1
            if counts["detected"] > MAX_ROWS:
                raise ValueError("Import up to 5,000 rows at a time.")
            if None in entry or any(value is None for value in entry.values()):
                raise ValueError(f"CSV line {reader.line_num} does not match its header.")
            original = entry["text"]
            if not original.strip():
                counts["empty"] += 1
            elif len(original) > MAX_TEXT:
                counts["over_limit"] += 1
            elif original.strip() in seen:
                counts["duplicate"] += 1
            else:
                seen.add(original.strip())
                mentions.append({key: entry.get(key, "") for key in FIELDS})
    except csv.Error as error:
        raise ValueError(f"Invalid CSV near line {reader.line_num}. Check quotes and separators.") from error
    return mentions, counts


def score_mentions(classifier, mentions):
    if not mentions:
        return []
    features = classifier.named_steps["featureunion"].transform([normalise(item["text"]) for item in mentions])
    covered = has_model_features(features)
    predictions = iter(score_features(classifier, features[covered])) if covered.any() else iter(())
    result = []
    for item, available in zip(mentions, covered, strict=True):
        prediction = next(predictions) if available else None
        result.append({**item, "prediction": prediction, "features": bool(available), **priority(prediction)})
    return result
