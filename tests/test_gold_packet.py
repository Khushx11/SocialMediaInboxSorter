import csv
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from post_sentiment.text import normalise
from research.benchmark import prepare_gold


class GoldPacketTest(unittest.TestCase):
    def test_blinded_deterministic_packet_and_shortage(self):
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp)
            source = base / "candidates.csv"
            platforms = ("X", "TikTok", "Instagram", "Reddit")
            with source.open("w", encoding="utf-8", newline="") as output:
                writer = csv.writer(output)
                writer.writerow((*prepare_gold.FIELDS, "published_label"))
                for platform in platforms:
                    writer.writerow([platform, "overlap", "v1", "topic", "Training text", "positive"])
                    writer.writerow([platform, "sample", "v1", "topic", f"{platform} example", "negative"])
            training = {normalise("Training text")}
            with patch.dict(prepare_gold.TARGETS, dict.fromkeys(platforms, 1)):
                for folder in ("first", "second"):
                    prepare_gold.prepare(source, base / folder, training, "fixed", "Reddit", {"Training text", "X example"})
            first = (base / "first/reviewer-a.csv").read_bytes()
            self.assertEqual(first, (base / "first/reviewer-b.csv").read_bytes())
            self.assertEqual(first, (base / "second/reviewer-a.csv").read_bytes())
            self.assertEqual(len(first.splitlines()), 5)
            for hidden in (b"Training text", b"published_label", b"negative", b"source_ref"):
                self.assertNotIn(hidden, first)
            with self.assertRaisesRegex(ValueError, "shortage"):
                prepare_gold.prepare(source, base / "shortage", training, "fixed", "Reddit", {"Training text", "X example"})
            self.assertFalse((base / "shortage").exists())
            with self.assertRaisesRegex(ValueError, "absent from the official test split"):
                prepare_gold.prepare(source, base / "unknown", training, "fixed", "Reddit", set())
