"""Exercise CSV triage on an isolated SignalDesk server."""
import argparse
import csv
from io import StringIO
import os
from pathlib import Path
import subprocess
import sys

from playwright.sync_api import expect, sync_playwright


def run(model):
    args = [sys.executable, "-m", "post_sentiment.web", "--port", "0"]
    if model:
        args.extend(("--model", str(model.resolve())))
    with subprocess.Popen(args, stdout=subprocess.PIPE, text=True) as server:
        try:
            address = server.stdout.readline().strip().removeprefix("Open ")
            assert address.startswith("http://127.0.0.1:"), address
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=os.environ.get("SENTIMENT_CHROMIUM"))
                context = browser.new_context(viewport={"width": 1440, "height": 950}, accept_downloads=True)
                page = context.new_page()
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(address)
                expect(page.get_by_text("SignalDesk", exact=True)).to_be_visible()
                page.locator("#open-import").click()
                page.locator("#file").set_input_files({"name": "bad.csv", "mimeType": "text/csv", "buffer": b"body\nx"})
                expect(page.locator("#import-status")).to_have_text("The file needs a text column.")
                page.locator("#import-dialog").get_by_role("button", name="Close").click()
                page.locator("#example").click()
                expect(page.locator("#preview li")).to_have_count(5)
                page.locator("#score-import").click()
                expect(page.locator("#class-preview")).to_contain_text("1 abstained")
                page.locator("#add-import").click()
                expect(page.locator(".mention")).to_have_count(5)
                tiers = page.locator(".mention .priority").evaluate_all("(nodes) => nodes.map(node => node.dataset.tier)")
                order = ["Review first", "Monitor", "Low priority"]
                assert tiers == sorted(tiers, key=order.index)
                page.locator("#sort").select_option("newest")
                expect(page.locator(".mention").first).to_contain_text("Casey")
                page.get_by_text("No recognised features", exact=True).click()
                expect(page.locator(".mention")).to_have_count(1)
                page.locator(".mention").click()
                expect(page.locator("#evidence")).to_contain_text("Prediction withheld")
                page.locator("#close-inspector").click()
                page.get_by_text("All mentions", exact=True).click()
                page.locator("#search").fill("@sample_release")
                page.locator(".mention").click()
                expect(page.locator("#evidence progress")).to_have_count(3)
                page.get_by_role("button", name="Needs reply", exact=True).click()
                page.locator("#note").fill('Handle, carefully.\nSecond line.')
                if preview := os.environ.get("SIGNALDESK_PREVIEW"):
                    page.locator("#search").fill("")
                    page.locator("#sort").select_option("priority")
                    page.evaluate("document.activeElement.blur(); window.scrollTo(0, 0)")
                    page.screenshot(path=preview, full_page=True, animations="disabled")
                page.locator("#pin").click()
                expect(page.locator("#pinned-text")).to_contain_text("rollout went smoothly")
                page.locator("#compare-text").fill("The update crashed again and support ignored my messages.")
                page.locator("#compare-submit").click()
                expect(page.locator("#compare-results tbody tr")).to_have_count(3)
                expect(page.locator("#compare-results")).to_contain_text("Leading margin")
                page.locator("#compare-dialog").get_by_role("button", name="Close").click()
                page.reload()
                expect(page.locator("#note")).to_have_value('Handle, carefully.\nSecond line.')
                expect(page.get_by_role("button", name="Needs reply", exact=True)).to_have_attribute("aria-pressed", "true")
                with page.expect_download() as download:
                    page.locator("#export").click()
                assert download.value.suggested_filename.startswith("signalsdesk-triage-")
                exported = list(csv.DictReader(StringIO(download.value.path().read_text())))
                assert len(exported) == 5
                reviewed = next(row for row in exported if row["review_status"] == "Needs reply")
                assert reviewed["reviewer_note"] == "Handle, carefully.\nSecond line."
                assert reviewed["model_identifier"] and reviewed["predicted_label"]
                assert all("risk" not in key for key in reviewed)
                page.locator("#open-benchmark").click()
                expect(page.locator("#benchmark-content")).to_contain_text("Committed TweetEval benchmark")
                expect(page.locator("#benchmark-content")).to_contain_text("62.23%")
                expect(page.locator("#benchmark-content")).to_contain_text("1,799")
                if not model:
                    expect(page.locator("#benchmark-content")).to_contain_text("No evaluation record attached.")
                session = page.request.get(address + "/api/session").json()
                if session.get("evaluation", {}).get("logistic_regression", {}).get("macro_recall") == 0.6227383705655375:
                    expect(page.locator("#benchmark-content")).to_contain_text("62.27% versus 62.23%")
                page.locator("#benchmark-dialog").get_by_role("button", name="Close").click()
                page.set_viewport_size({"width": 390, "height": 844})
                expect(page.locator("#inspector")).to_be_visible()
                assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
                page.locator("#close-inspector").click()
                page.reload()
                page.keyboard.press("Tab")
                expect(page.get_by_role("link", name="Skip to queue")).to_be_focused()
                page.keyboard.press("Enter")
                expect(page.locator("#queue")).to_be_focused()
                assert not errors, errors
                browser.close()
        finally:
            server.terminate()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", nargs="?", type=Path)
    run(parser.parse_args().model)
