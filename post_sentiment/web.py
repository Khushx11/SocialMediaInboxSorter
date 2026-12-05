"""Serve the local browser interface."""
import argparse
import json
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from .ingest import read_posts
from .triage import score_mentions
from urllib.parse import urlsplit
from .priority import priority
from .workbook import review_workbook

ASSETS = Path(__file__).with_name("web_assets")
FILES = {
    "/": ("index.html", "text/html"),
    "/style.css": ("style.css", "text/css"),
    "/inbox-mark.svg": ("inbox-mark.svg", "image/svg+xml"),
    "/inbox-social.png": ("inbox-social.png", "image/png"),
    "/preferences.js": ("preferences.js", "text/javascript"),
    "/storage.js": ("storage.js", "text/javascript"),
    "/app.js": ("app.js", "text/javascript"),
    "/model-card.md": ("model-card.md", "text/plain"),
    "/export.js": ("export.js", "text/javascript"),
    "/benchmark.json": ("benchmark.json", "application/json"),
    "/sample.csv": ("sample.csv", "text/csv"),
}

for platform in ("instagram", "tiktok", "x", "facebook", "linkedin", "youtube", "reddit", "snapchat"):
    asset = f"platform-{platform}.svg"
    FILES[f"/{asset}"] = (asset, "image/svg+xml")


def serve(port, endpoint, process, limit, state=None, import_csv=None, example=None):
    class Handler(BaseHTTPRequestHandler):
        def send(self, status, kind, content):
            self.send_response(status)
            self.send_header("Content-Type", kind if kind.startswith(("image/", "application/vnd.")) else kind + "; charset=utf-8")
            self.send_header("Content-Length", str(len(content)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'")
            self.end_headers()
            self.wfile.write(content)

        def send_json(self, status, value):
            self.send(status, "application/json", json.dumps(value, allow_nan=False).encode())

        def do_GET(self):
            path = urlsplit(self.path).path
            if path == "/":
                self.send_response(302)
                self.send_header("Location", "/inbox")
                self.end_headers()
                return
            if path in {"/inbox", "/compare", "/export", "/benchmark", "/limitations"} or (
                path.startswith("/post/") and len(path.split("/")) == 3
            ):
                self.send(200, "text/html", (ASSETS / "index.html").read_bytes())
                return
            if self.path == "/api/session" and state is not None:
                self.send_json(200, state)
                return
            if path == "/posts.csv" and example is not None:
                self.send(200, "text/csv", example)
                return
            if self.path not in FILES:
                self.send_error(404)
                return
            name, kind = FILES[self.path]
            self.send(200, kind, (ASSETS / name).read_bytes())

        def do_POST(self):
            path = urlsplit(self.path)
            importing = import_csv is not None and path.path in {"/api/preview", "/api/prepare", "/api/import"}
            workbook = self.path == "/api/review-workbook"
            if self.path != endpoint and not importing and not workbook:
                self.send_error(404)
                return
            origin = self.headers.get("Origin")
            if origin and origin not in {f"http://127.0.0.1:{self.server.server_port}", f"http://localhost:{self.server.server_port}"}:
                self.send_error(403)
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= (32_000_000 if workbook else 8_000_000 if importing else limit):
                    self.send_json(413, {"error": "Request exceeds the input limit or is empty."})
                    return
                body = self.rfile.read(length).decode("utf-8-sig")
                if workbook:
                    content = review_workbook(body)
                    self.send(200, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", content)
                elif importing:
                    self.send_json(200, import_csv(body, stage=path.path.rsplit("/", 1)[1], strict=path.query == "strict=1"))
                else:
                    self.send_json(200, process(body))
            except UnicodeDecodeError:
                self.send_json(400, {"error": "Save the CSV as UTF-8 and try again."})
            except (ValueError, OverflowError) as error:
                self.send_json(400, {"error": str(error)})

    with ThreadingHTTPServer(("127.0.0.1", port), Handler) as server:
        print(f"Open http://127.0.0.1:{server.server_port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

from .artefacts import load_bundle
from .data import load
from .inference import predict
from .models import train
from .metrics import score
from .split import split
import numpy as np

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8001)
    parser.add_argument("--model", type=Path, help="Trusted model generated by the training CLI")
    parser.add_argument("--example-csv", type=Path, help="Permission-cleared local posts to offer in the inbox")
    args = parser.parse_args()
    example = args.example_csv.read_bytes() if args.example_csv else None
    if args.model:
        bundle = load_bundle(args.model)
        classifier = bundle["classifier"]
        evaluation = bundle.get("evaluation")
        state = {"mode": "Local checkpoint", "checkpoint": args.model.name}
        with args.model.open("rb") as model_file:
            state["model_id"] = hashlib.sha256(model_file.read()).hexdigest()
        if evaluation:
            state["evaluation"] = evaluation
            if evaluation.get("dataset") == "TweetEval sentiment":
                state["mode"] = "TweetEval checkpoint"
    else:
        train_x, test_x, train_y, test_y = split(*load(ASSETS / "sample.csv"), seed=42)
        classifier, baseline = train(train_x, train_y)
        state = {
            "mode": "Synthetic demo",
            "checkpoint": "Bundled synthetic demo",
            "model_id": "synthetic-" + hashlib.sha256((ASSETS / "sample.csv").read_bytes()).hexdigest(),
            "held_out": len(test_y),
            "model_f1": score(test_y, classifier.predict(test_x))["macro_f1"],
            "baseline_f1": score(test_y, baseline.predict(np.zeros((len(test_y), 1))))["macro_f1"],
        }

    def predict_post(body):
        if len(body) > 1000:
            raise ValueError("Use at most 1,000 characters.")
        prediction = predict(classifier, body)
        return {**prediction, "leading_margin": priority(prediction)["margin"], "model_id": state["model_id"]}

    def import_csv(body, *, stage, strict=False):
        posts, errors, total = read_posts(body, strict=strict)
        response = {"detected": total, "valid": len(posts), "errors": errors}
        if stage != "import":
            return {**response, "posts": posts[:5] if stage == "preview" else posts}
        return {
            **response, "posts": score_mentions(classifier, posts),
            "model_id": state["model_id"], "benchmark_source": (state.get("evaluation") or {}).get("source", ""),
        }

    state["example_available"] = example is not None
    if example is not None:
        state["example_id"] = "example-" + hashlib.sha256(example).hexdigest()
    serve(args.port, "/api/predict", predict_post, 4096, state, import_csv, example)

if __name__ == "__main__":
    main()
