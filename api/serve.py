import hashlib
import json
from functools import lru_cache
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlsplit

from pathlib import Path
from post_sentiment.artefacts import load_bundle
from post_sentiment.inference import predict
from post_sentiment.ingest import read_posts
from post_sentiment.priority import priority
from post_sentiment.triage import score_mentions
from post_sentiment.workbook import review_workbook

MODEL_SHA = "268951cb574731c0708157492761fbffe5e6c2c92e44410f1fe1c13eb4e2aaf9"

@lru_cache(maxsize=1)
def demo():
    artifact = Path(__file__).with_name("sentiment.joblib")
    if hashlib.sha256(artifact.read_bytes()).hexdigest() != MODEL_SHA:
        raise RuntimeError("Unexpected checkpoint hash")
    bundle = load_bundle(artifact)
    report = bundle["evaluation"]
    return bundle["classifier"], {
        "mode": "TweetEval", "checkpoint": "TweetEval sentiment · logistic regression",
        "model_id": "sha256-" + MODEL_SHA, "evaluation": report,
        "held_out": report["split_sizes"]["test"],
        "model_f1": report["logistic_regression"]["macro_f1"],
        "baseline_f1": report["majority_baseline"]["macro_f1"],
        "example_available": True, "example_id": "example-tweeteval-v1",
    }

class handler(BaseHTTPRequestHandler):
    def reply(self, status, value, kind="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(json.dumps(value, allow_nan=False).encode() if kind=="application/json" else value)

    def action(self):
        params = parse_qs(urlsplit(self.path).query)
        return params.get("action", [""])[0], params.get("strict") == ["1"]

    def do_GET(self):
        action, _ = self.action()
        if action == "session":
            self.reply(200, demo()[1])
        else:
            self.reply(404, {"error":"Unknown operation."})

    def do_POST(self):
        action, strict = self.action()
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 2 * 1024 * 1024:
                raise ValueError("Request exceeds the hosted 2 MiB limit or is empty.")
            body = self.rfile.read(length).decode("utf-8-sig")
            classifier, state = demo()
            if action in {"preview", "prepare", "import"}:
                posts, errors, total = read_posts(body, strict=strict)
                if len(posts) > 5_000:
                    raise ValueError("The hosted demo accepts up to 5,000 posts.")
                result = {"detected":total,"valid":len(posts),"errors":errors}
                if action == "import":
                    result.update(posts=score_mentions(classifier, posts),
                                  model_id=state["model_id"], benchmark_source=state["evaluation"]["source"])
                else:
                    result["posts"] = posts[:5] if action == "preview" else posts
                self.reply(200, result)
            elif action == "predict":
                if len(body) > 1000:
                    raise ValueError("Use at most 1,000 characters.")
                prediction = predict(classifier, body)
                self.reply(200, {**prediction,"leading_margin":priority(prediction)["margin"],
                                 "model_id":state["model_id"]})
            elif action == "review-workbook":
                self.reply(200, review_workbook(body), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
            else:
                self.reply(404, {"error":"Unknown operation."})
        except (ValueError, OverflowError) as error:
            self.reply(400, {"error":str(error)})
