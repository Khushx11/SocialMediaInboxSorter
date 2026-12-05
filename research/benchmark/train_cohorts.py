"""Run separate, exploratory within-cohort fits on the available labelled inputs."""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path

import numpy as np
from sklearn.dummy import DummyClassifier
from sklearn.model_selection import train_test_split
from sklearn.svm import LinearSVC

from post_sentiment.metrics import score
from post_sentiment.models import classifier_pipeline
from post_sentiment.text import normalise

from .evaluate_transfer import (
    airline_rows, facebook_rows, instagram_rows, reddit_rows, tiktok_rows, youtube_rows,
)


def fit_cohort(source):
    groups = defaultdict(set)
    for text, label in source:
        key = normalise(text)
        if key and label in {"negative", "neutral", "positive"}:
            groups[key].add(label)
    observations = [(text, next(iter(labels))) for text, labels in sorted(groups.items()) if len(labels) == 1]
    texts, labels = zip(*observations)
    train_x, test_x, train_y, test_y = train_test_split(
        texts, labels, test_size=0.25, stratify=labels, random_state=42,
    )
    model = classifier_pipeline()
    features = model.named_steps["featureunion"]
    train_features = features.fit_transform(train_x)
    test_features = features.transform(test_x)
    candidates = {
        "logistic_regression": model.named_steps["logisticregression"],
        "linear_svm": LinearSVC(class_weight="balanced", max_iter=10000, random_state=42),
        "majority_baseline": DummyClassifier(strategy="most_frequent"),
    }
    results = {}
    for name, estimator in candidates.items():
        estimator.fit(train_features, train_y)
        metrics = score(test_y, estimator.predict(test_features))
        reference_labels = sorted(set(test_y))
        for name_key, class_key in (("macro_recall", "recall"), ("macro_f1", "f1-score")):
            metrics[name_key] = float(np.mean([metrics["class_metrics"][label][class_key]
                                               for label in reference_labels]))
        metrics["macro_labels"] = reference_labels
        results[name] = metrics
    return {"train_support": dict(Counter(train_y)), "test_support": dict(Counter(test_y)),
            "models": results}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    cohorts = {"reddit": reddit_rows, "airline": airline_rows, "instagram": instagram_rows,
               "youtube": youtube_rows, "tiktok": tiktok_rows, "facebook": facebook_rows}
    results = {name: fit_cohort(reader(args.inputs)) for name, reader in cohorts.items()}
    args.output.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
