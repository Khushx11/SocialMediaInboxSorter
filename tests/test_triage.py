import json
import unittest
from pathlib import Path

from post_sentiment.data import load
from post_sentiment.inference import predict
from post_sentiment.models import train
from post_sentiment.triage import priority, read_mentions, score_mentions


class TriageTests(unittest.TestCase):
    def test_csv_quotes_unicode_and_skip_counts(self):
        rows, counts = read_mentions('text,handle\r\n"hello,\nworld",@a\r\n"",@b\r\n"hello,\nworld",@c\r\n' + "x" * 1001 + ",@d\r\n🫠,@e")
        self.assertEqual(counts, {"detected": 5, "empty": 1, "duplicate": 1, "over_limit": 1})
        self.assertEqual([row["text"] for row in rows], ["hello,\nworld", "🫠"])
        self.assertEqual(rows[0]["handle"], "@a")

    def test_invalid_or_oversized_csv(self):
        for raw in ("body\nx", "text,text\nx,y", "text,author\nx", 'text\n"unfinished'):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                read_mentions(raw)
        with self.assertRaisesRegex(ValueError, "5,000"):
            read_mentions("text\n" + "one\n" * 5001)

    def test_priority_categories_and_abstention(self):
        for scores, expected in [
            ((.65, .20, .15), ("Review first", "Strong negative")),
            ((.44, .38, .18), ("Review first", "Close call")),
            ((.32, .48, .20), ("Monitor", "Negative signal")),
            ((.09, .78, .13), ("Low priority", "High neutral")),
            ((.08, .12, .80), ("Low priority", "Positive leads")),
        ]:
            values = dict(zip(("negative", "neutral", "positive"), scores))
            result = priority({"label": max(values, key=values.get), "model_scores": values})
            self.assertEqual((result["tier"], result["reason"]), expected)
        self.assertEqual(priority(None)["reason"], "No vocabulary")

    def test_batch_matches_single_prediction_and_keeps_abstentions(self):
        texts, labels = load(Path(__file__).parents[1] / "examples/labelled_posts.csv")
        classifier, _ = train(texts, labels)
        parsed, _ = read_mentions("text\n🫠\n" + texts[0])
        blank, scored = score_mentions(classifier, parsed)
        self.assertFalse(blank["features"])
        self.assertIsNone(blank["prediction"])
        expected = predict(classifier, texts[0])
        self.assertEqual(scored["prediction"]["label"], expected["label"])
        for key, value in expected["model_scores"].items():
            self.assertAlmostEqual(scored["prediction"]["model_scores"][key], value)

    def test_bundled_benchmark_matches_committed_record(self):
        root = Path(__file__).parents[1]
        bundled = json.loads((root / "post_sentiment/web_assets/benchmark.json").read_text())
        transfer = bundled.pop("external_transfer")
        self.assertEqual(bundled, json.loads((root / "docs/tweeteval-results.json").read_text()))
        archived = json.loads((root / "research/benchmark/transfer-rerun.json").read_text())
        self.assertEqual(transfer["checkpoint_sha256"], archived["checkpoint_sha256"])
        self.assertEqual({row["key"] for row in transfer["cohorts"]}, set(archived) - {"checkpoint_sha256", "input_sha256"})
        for row in transfer["cohorts"]:
            result = archived[row["key"]]
            for key in ("eligible", "scored"):
                self.assertEqual(row[key], result["counts"][key])
            for key in ("macro_recall", "macro_f1"):
                self.assertEqual(row[key], result["scored_metrics"][key])

    def test_new_schema_reports_rows_and_supports_strict_mode(self):
        from post_sentiment.ingest import read_posts

        raw = ('post_id,platform,author,text,created_at\n'
               '001,instagram,A,"  Original, as written  ",2026-12-04\n'
               '002,Reddit,B,Second,2026-13-01\n'
               '003,YouTube,C,,2026-12-04\n'
               '001,TikTok,D,Repeat,2026-12-04\n'
               '004,Other,E,Valid again,2026-12-04T09:00:00Z\n')
        posts, errors, total = read_posts(raw)
        self.assertEqual(total, 5)
        self.assertEqual([row["post_id"] for row in posts], ["001", "004"])
        self.assertEqual(posts[0]["text"], "  Original, as written  ")
        self.assertEqual(posts[0]["platform"], "Instagram")
        self.assertEqual([issue["row"] for issue in errors], [3, 4, 5])
        self.assertEqual(read_posts(raw, strict=True)[0], [])
