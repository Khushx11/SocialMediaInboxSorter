import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from post_sentiment.benchmark import read_verified


class BenchmarkInputTests(unittest.TestCase):
    def test_rejects_modified_official_split(self):
        with TemporaryDirectory() as folder:
            directory = Path(folder)
            (directory / "train_text.txt").write_bytes(b"modified")
            with self.assertRaisesRegex(ValueError, "pinned TweetEval revision"):
                read_verified(directory, "train_text.txt")


    def test_transfer_reports_unavailable_metrics_without_predictions(self):
        from unittest.mock import patch

        from research.benchmark.evaluate_transfer import evaluate

        with patch("research.benchmark.evaluate_transfer.score_mentions",
                   return_value=[{"prediction": None}]):
            result = evaluate(None, [("example", "neutral")], set())
        self.assertEqual(result["counts"]["eligible"], 1)
        self.assertEqual(result["counts"]["abstained"], 1)
        self.assertEqual(result["counts"]["scored"], 0)
        self.assertIsNone(result["scored_metrics"])
        json.dumps(result, allow_nan=False)
