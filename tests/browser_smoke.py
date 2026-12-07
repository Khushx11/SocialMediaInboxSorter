"""Verify the local inbox with an optional trusted checkpoint."""
import argparse
import csv
from io import StringIO
import os
from pathlib import Path
import re
import subprocess
import sys

from openpyxl import load_workbook
from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
HEADER = b"post_id,platform,author,text,created_at\n"


def capture(page, name):
    directory = os.environ.get("INBOX_SCREENSHOTS")
    if directory:
        page.evaluate("document.activeElement.blur(); window.scrollTo(0, 0)")
        page.screenshot(path=Path(directory) / f"{name}.png", animations="disabled")


def download(page):
    with page.expect_download() as result:
        page.locator("#download").click()
    assert result.value.suggested_filename == "social-media-inbox-sorter-review.csv"
    payload = result.value.path().read_bytes()
    assert payload.startswith(bytes.fromhex("efbbbf"))
    return payload.decode("utf-8-sig")


def check_design_system(context, address):
    page = context.new_page()
    page.emulate_media(color_scheme="dark", reduced_motion="reduce")
    page.goto(address)
    expect(page.locator("#total")).to_have_text("9")
    expect(page.locator("body")).to_have_css("background-color", "rgb(11, 11, 15)")
    assert page.locator("#loading i").first.evaluate("el => getComputedStyle(el, '::after').animationName") == "none"

    def contrast(tokens):
        def luminance(value):
            channels = [int(value[i:i+2], 16) / 255 for i in (1, 3, 5)]
            linear = [n / 12.92 if n <= .04045 else ((n + .055) / 1.055) ** 2.4 for n in channels]
            return sum(n * weight for n, weight in zip(linear, (.2126, .7152, .0722), strict=True))

        def ratio(a, b):
            x, y = sorted([luminance(a), luminance(b)])
            return (y + .05) / (x + .05)

        for fg, bg in [
            ("ink", "paper"), ("ink", "page"), ("muted", "paper"), ("link", "paper"),
            ("negative", "negative-bg"), ("neutral", "neutral-bg"), ("positive", "positive-bg"),
            ("warning", "warning-bg"),
        ]:
            assert ratio(tokens[fg], tokens[bg]) >= 4.5, (fg, bg, tokens)
        for stop in re.findall(r"#[0-9a-f]{6}", tokens["gradient-action"]):
            assert ratio("#ffffff", stop) >= 4.5, stop

    for theme in ("dark", "light"):
        page.locator("#theme").select_option(theme)
        tokens = page.evaluate("""() => {
          const style = getComputedStyle(document.documentElement);
          const names = ['ink','paper','page','muted','link','negative','negative-bg','neutral','neutral-bg',
            'positive','positive-bg','warning','warning-bg','gradient-action'];
          return Object.fromEntries(names.map(key => [key, style.getPropertyValue('--' + key).trim().replace(/^#fff$/, '#ffffff')]));
        }""")
        contrast(tokens)
        for label in page.locator(".platform-label").all():
            platform = label.get_attribute("data-platform")
            color = label.evaluate("el => getComputedStyle(el).color")
            rgb = list(map(int, re.findall(r"\d+", color)))[:3]
            platform_hex = "#" + "".join(f"{value:02x}" for value in rgb)
            contrast({**tokens, "link": platform_hex})
        for width in (1440, 1280, 1024, 768, 390, 360):
            page.set_viewport_size({"width": width, "height": 844})
            assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        page.set_viewport_size({"width": 1440, "height": 950})
        if theme == "dark":
            capture(page, "inbox-dark")
    page.locator("#density").select_option("compact")
    expect(page.locator(".post-card").first).to_have_css("padding-top", "10px")
    page.reload()
    expect(page.locator("#theme")).to_have_value("light")
    expect(page.locator("#density")).to_have_value("compact")
    page.keyboard.press("Tab")
    expect(page.get_by_role("link", name="Skip to queue")).to_be_focused()
    page.keyboard.press("Enter")
    first = page.locator(".mention").first
    first.focus()
    page.keyboard.press("Enter")
    expect(page.locator("#inspector-title")).to_be_focused()
    review = page.get_by_role("button", name="Mark reviewed")
    review.focus()
    page.keyboard.press("Enter")
    expect(review).to_have_attribute("aria-pressed", "true")
    export = page.get_by_role("link", name="Export", exact=True)
    export.focus()
    page.keyboard.press("Enter")
    expect(page.locator("#export-dialog")).to_be_visible()
    page.locator("#download").focus()
    with page.expect_download():
        page.keyboard.press("Enter")
    page.close()


def check_panel_layout(context, address):
    page = context.new_page()
    for width in (360, 768, 1024, 1440):
        page.set_viewport_size({"width": width, "height": 844})
        page.goto(address)
        expect(page.locator("#loading")).to_be_hidden()
        back = page.locator("#mobile-inspector-back" if width < 768 else "#close-inspector")
        if back.is_visible():
            back.click()
            expect(page.locator("#inspector")).to_be_hidden()
        assert page.locator(".masthead").evaluate("""header => {
          const controls = [...header.querySelectorAll('.brand, #theme, #open-import, .reference-nav a')];
          const boxes = controls.filter(control => control.getClientRects().length).map(control => control.getBoundingClientRect());
          return boxes.every((a, index) => a.left >= 0 && a.right <= innerWidth &&
            boxes.slice(index + 1).every(b => a.right <= b.left || b.right <= a.left ||
              a.bottom <= b.top || b.bottom <= a.top));
        }"""), f"Header controls overlap at {width}px."
        if width < 768:
            assert page.locator("#floating-import").evaluate("""button => {
              const box = button.getBoundingClientRect();
              return [...document.querySelectorAll('.workspace-nav a')].every(tab => {
                const bounds = tab.getBoundingClientRect();
                return !bounds.width || bounds.right <= box.left;
              });
            }"""), f"Import overlaps a bottom tab at {width}px."
        if width <= 1100:
            page.locator("#filters-toggle").click()
            expect(page.locator("#filters-dialog")).to_be_visible()
            assert page.locator("#filters-dialog").evaluate("el => el.scrollWidth <= el.clientWidth + 1")
            page.locator("#filters-dialog [data-close]").click()
        else:
            expect(page.locator("#filters-panel")).to_be_visible()
        for name, ready in (
            ("compare", "#second-post"), ("export", "#download-workbook"),
            ("benchmark", ".benchmark-section"),
        ):
            page.goto(address + name)
            panel = page.locator(f"#{name}-dialog")
            expect(panel.locator(ready).first).to_be_visible()
            assert panel.evaluate("el => el.scrollWidth <= el.clientWidth + 1"), (name, width)
        page.goto(address + "post/demo-002")
        expect(page.locator("#inspector")).to_be_visible()
        assert page.locator("#inspector").evaluate("el => el.scrollWidth <= el.clientWidth + 1"), width
    page.close()


def verify(browser, address, model):
    with browser.new_context(viewport={"width": 1440, "height": 950}, accept_downloads=True) as context:
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(address)
        expect(page).to_have_url(address + "inbox")
        expect(page.locator("#total")).to_have_text("8")
        expect(page.get_by_role("heading", name="Inbox", exact=True)).to_be_visible()
        assert "tweeteval" not in page.locator("body").inner_text().lower()
        expect(page.locator(".platform-label[data-platform=snapchat]")).to_be_visible()
        capture(page, "inbox")
        review_first = page.locator("#review-first-shortcut")
        review_first.click()
        expect(review_first).to_have_attribute("aria-pressed", "true")
        expect(page).to_have_url(re.compile(r"status=unreviewed.*priority=Review\+first"))
        page.reload()
        expect(review_first).to_have_attribute("aria-pressed", "true")
        review_first.click()
        abstained = page.locator('[data-queue-label="abstained"]')
        abstained.click()
        expect(page.locator(".mention")).to_have_count(1)
        expect(page.locator(".mention .sentiment")).to_have_text("Abstained")
        abstained.click()
        expect(page.locator(".mention")).to_have_count(8)

        page.locator("#platform-filter").select_option("LinkedIn")
        page.locator("#search").fill("Release")
        expect(page.locator(".mention")).to_have_count(1)
        expect(page).to_have_url(re.compile(r"q=Release.*platform=LinkedIn"))
        page.reload()
        expect(page.locator("#search")).to_have_value("Release")
        expect(page.locator("#platform-filter")).to_have_value("LinkedIn")
        expect(page.locator(".mention")).to_have_count(1)
        page.locator("#clear-filters").click()
        page.locator("#search").fill("priority")
        expect(page).to_have_url(re.compile(r"[?&]q=priority"))
        page.reload()
        expect(page.locator("#search")).to_have_value("priority")
        page.locator("#clear-filters").click()
        page.locator("#sort").select_option("newest")
        expect(page.locator(".mention").first).to_contain_text("Emery")
        page.locator("#sentiment-filter").select_option("abstained")
        expect(page.locator(".mention")).to_have_count(1)
        page.locator(".mention").click()
        expect(page.locator("#evidence")).to_contain_text("Prediction withheld")
        page.locator("#close-inspector").click()
        page.locator("#clear-filters").click()

        with page.expect_file_chooser() as choose:
            page.locator("#open-import").click()
        choose.value.set_files({"name": "bad.txt", "mimeType": "text/plain", "buffer": b"text"})
        expect(page.locator("#import-status")).to_contain_text("Choose a .csv file")
        with page.expect_file_chooser():
            page.locator("#pick-file").click()
        page.locator("#file").set_input_files({"name": "bad.csv", "mimeType": "text/csv", "buffer": b"text\nx"})
        expect(page.locator("#import-status")).to_contain_text("Missing required columns")
        pending_example = []
        page.route("**/posts.csv", lambda route: pending_example.append(route), times=1)
        page.locator("#example").click()
        body = HEADER + b'new-01,YouTube,=1+1,"  It crashed, again.  ",2026-12-05\ninvalid,Other,Alex,Okay,2026-02-30'
        page.locator("#file").set_input_files({"name": "mixed.csv", "mimeType": "text/csv", "buffer": body})
        expect(page.locator("#import-status")).to_contain_text("1 valid · 1 invalid")
        assert pending_example
        pending_example[0].continue_()
        page.wait_for_load_state("networkidle")
        expect(page.locator("#import-status")).to_contain_text("1 valid · 1 invalid")
        expect(page.locator("#preview")).to_contain_text("It crashed, again.")

        page.locator("#error-details summary").click()
        expect(page.locator("#row-errors")).to_contain_text("Row 3")
        page.locator("#strict").check()
        expect(page.locator("#import-status")).to_contain_text("Strict mode blocked")
        expect(page.locator("#score-import")).to_be_disabled()
        page.locator("#strict").uncheck()
        page.route("**/api/import", lambda route: route.fulfill(status=503, json={"error": "Offline test fixture"}), times=1)
        page.locator("#score-import").click()
        expect(page.locator("#class-preview")).to_contain_text("new-01")
        expect(page.locator("#class-preview")).to_contain_text("Retry scoring")
        page.locator("#score-import").click()
        expect(page.locator("#class-preview")).to_contain_text("Checkpoint")
        page.locator("#add-import").click()
        expect(page.locator("#total")).to_have_text("9")

        card = page.locator(".post-card").filter(has_text="Release desk")
        expect(card.locator("img")).to_have_attribute("src", "/platform-linkedin.svg")
        model_id = page.request.get(address + "api/session").json()["model_id"]
        expect(card).not_to_contain_text(model_id)
        context.grant_permissions(["clipboard-read", "clipboard-write"])
        card.locator("summary").click()
        card.get_by_role("button", name="Copy post ID").click()
        expect(page.locator("#announcement")).to_contain_text("Post ID copied")
        assert page.evaluate("navigator.clipboard.readText()") == "demo-002"
        card.get_by_role("button", name="Add note").click()
        expect(page.locator("#note")).to_be_focused()
        expect(page).to_have_url(re.compile(re.escape(address + "post/demo-002") + r"(?:\?.*)?$"))
        model_details = page.locator("#evidence .model-details")
        expect(model_details.locator("code")).to_be_hidden()
        model_details.locator("summary").click()
        expect(model_details.locator("code")).to_have_text(model_id)
        model_details.locator("summary").click()
        capture(page, "inspector")
        other = context.new_page()
        other.goto(address + "post/demo-003")
        expect(other.locator("#identity")).to_contain_text("Schedule desk")
        page.locator("#note").fill("Note from tab one")
        other.locator("#note").fill("Note from tab two")
        expect(other.locator("#announcement")).to_contain_text("saved locally")
        page.get_by_role("button", name="Needs reply", exact=True).click()
        expect(page.get_by_role("button", name="Needs reply", exact=True)).to_have_attribute("aria-pressed", "true")
        other.reload()
        expect(other.locator("#note")).to_have_value("Note from tab two")
        other.goto(address + "post/demo-002")
        expect(other.locator("#note")).to_have_value("Note from tab one")
        expect(other.get_by_role("button", name="Needs reply", exact=True)).to_have_attribute("aria-pressed", "true")

        page.locator("#pin").click()
        expect(page).to_have_url(re.compile(re.escape(address + "compare") + r"(?:\?.*)?$"))
        jordan = page.locator("#second-post").get_by_role("option", name=re.compile(r"^TikTok · Jordan · "))
        page.locator("#second-post").select_option(value=jordan.get_attribute("value"))
        expect(page.locator("#compare-results tbody tr")).to_have_count(3)
        capture(page, "compare")
        def changed_model(route):
            response = route.fetch()
            route.fulfill(response=response, json={**response.json(), "model_id": "later-checkpoint"})
        page.route("**/api/predict", changed_model)
        page.locator("#compare-text").fill("The update crashed again and support ignored my messages.")
        page.locator("#compare-submit").click()
        expect(page.locator("#compare-results")).to_contain_text("different checkpoints")
        expect(page.locator("#compare-results table")).to_have_count(0)

        page.goto(address + "export")
        expect(page.locator("#export-summary")).to_have_text("1 reviewed · 8 unreviewed")
        capture(page, "export")
        page.locator("#export-scope").select_option("reviewed")
        first_export = download(page)
        assert first_export == download(page)
        with page.expect_download() as switched:
            page.evaluate("""() => {
                document.querySelector('#download').click();
                const scope = document.querySelector('#export-scope');
                scope.value = 'all';
                scope.dispatchEvent(new Event('change'));
            }""")
        assert switched.value.path().read_bytes().decode("utf-8-sig") == first_export

        records = list(csv.DictReader(StringIO(first_export)))
        assert len(records) == 1
        record = records[0]
        assert record["notes"] == "Note from tab one"
        assert record["post_id"] == "demo-002" and record["review_status"] == "needs_reply"
        assert record["checkpoint_id"] and record["reviewed_at"]
        page.locator("#export-scope").select_option("all")
        all_records = list(csv.DictReader(StringIO(download(page))))
        assert len(all_records) == 9
        assert next(row["author"] for row in all_records if row["post_id"] == "new-01") == "'=1+1"
        assert next(row["author"] for row in all_records if row["post_id"] == "demo-007") == "Renée"
        assert "🎬" in next(row["text"] for row in all_records if row["post_id"] == "demo-007")
        assert next(row["text"] for row in all_records if row["post_id"] == "new-01") == "  It crashed, again.  "

        with page.expect_download() as workbook:
            page.locator("#download-workbook").click()
        assert workbook.value.suggested_filename == "social-media-inbox-sorter-review.xlsx"
        sheet = load_workbook(workbook.value.path().open("rb"))["Reviews"]
        assert sheet.max_row == 10
        inserted = next(row for row in sheet.iter_rows(min_row=2) if row[0].value == "new-01")
        assert inserted[2].value == "=1+1" and inserted[2].data_type == "s"

        page.goto(address + "benchmark")
        expect(page.locator("#benchmark-content")).to_contain_text("62.23%")
        expect(page.locator("#benchmark-content")).to_contain_text("1,799")
        transfer = page.get_by_role("region", name="External cohort metrics")
        expect(transfer.get_by_role("row")).to_have_count(7)
        expect(transfer).to_contain_text("55.61%")

        state = page.request.get(address + "api/session").json()
        if state.get("evaluation", {}).get("logistic_regression", {}).get("macro_recall") == 0.6227383705655375:
            expect(page.locator("#benchmark-content")).to_contain_text("62.27% versus 62.23%")
            expect(page.locator("#benchmark-content")).to_contain_text("0.04 percentage points")
        if not model:
            expect(page.locator("#benchmark-content")).to_contain_text("No evaluation record attached.")
        capture(page, "benchmark")
        expect(page.get_by_role("link", name="Model card")).to_have_attribute(
            "href", re.compile(r"https://github.com/.+/research/model_card\.md$"))
        if os.environ.get("INBOX_SCREENSHOTS"):
            transfer.scroll_into_view_if_needed()
            capture(page, "benchmark-transfer")

        page.goto(address + "limitations")
        expect(page.locator("#limitations-dialog")).to_be_visible()
        page.goto(address + "post/demo-002")
        page.set_viewport_size({"width": 360, "height": 844})
        expect(page.locator("#inspector")).to_be_visible()
        expect(page.locator("#inspector")).to_have_attribute("aria-modal", "true")
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        expect(page.locator("#open-import")).to_be_hidden()
        expect(page.locator("#export")).to_be_hidden()
        expect(page.locator("#save-note")).to_be_hidden()
        save = page.locator("#save-review")
        expect(save).to_be_disabled()
        page.locator("#note").fill("Mobile review note")
        page.get_by_role("button", name="No action", exact=True).click()
        expect(page.get_by_role("button", name="No action", exact=True)).to_have_attribute("aria-pressed", "true")
        expect(save).to_be_enabled()
        reviewer = context.new_page()
        reviewer.goto(address + "post/demo-002")
        reviewer.get_by_role("button", name="Escalate", exact=True).click()
        expect(reviewer.get_by_role("button", name="Escalate", exact=True)).to_have_attribute("aria-pressed", "true")
        page.once("dialog", lambda dialog: dialog.dismiss())
        save.click()
        expect(page.locator("#note-status")).to_contain_text("Your draft is still here.")
        expect(page.locator("#note")).to_have_value("Mobile review note")
        expect(reviewer.get_by_role("button", name="Escalate", exact=True)).to_have_attribute("aria-pressed", "true")
        page.once("dialog", lambda dialog: dialog.accept())
        save.click()
        reviewer.close()
        expect(page.locator("#note-status")).to_have_text("Review saved locally.")
        expect(save).to_be_disabled()
        capture(page, "mobile-review")
        page.locator("#mobile-inspector-more").click()
        expect(page.get_by_role("button", name="Copy text", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name="Remove from inbox")).to_be_visible()
        page.locator("#post-actions-dialog [data-close]").click()
        page.locator("#mobile-inspector-back").click()
        expect(page.locator("#inspector")).to_be_hidden()
        page.goto(address + "post/demo-002")
        expect(page.locator("#note")).to_have_value("Mobile review note")
        expect(page.get_by_role("button", name="No action", exact=True)).to_have_attribute("aria-pressed", "true")
        page.locator("#mobile-inspector-compare").click()
        expect(page.locator("#compare-dialog")).to_be_visible()
        first = page.locator("#first-post")
        second = page.locator("#second-post")
        first_id = first.input_value()
        second.select_option(index=1 if second.locator("option").nth(1).get_attribute("value") != first_id else 2)
        second_id = second.input_value()
        expect(page.locator("#compare-results")).to_be_hidden()
        page.locator("#mobile-compare").click()
        expect(page.locator("#compare-results")).to_contain_text("Current prediction")
        page.locator("#swap-posts").click()
        expect(page.locator("#compare-results")).to_be_hidden()
        expect(first).to_have_value(second_id)
        expect(second).to_have_value(first_id)
        page.locator("#clear-comparison").click()
        expect(first).to_have_value("")
        expect(second).to_have_value("")
        page.get_by_role("button", name="Back from Compare").click()
        page.locator("#mobile-inspector-back").click()
        expect(page.locator("#inspector")).to_be_hidden()
        card = page.locator(".mention").filter(has_text="Unreviewed").first
        card.evaluate("""el => {
            for (const [type, x] of [['pointerdown', 40], ['pointermove', 155], ['pointerup', 155]]) {
                el.dispatchEvent(new PointerEvent(type, {pointerType:'touch', isPrimary:true, clientX:x, clientY:40}));
            }
        }""")
        expect(page.locator("#announcement")).to_contain_text("Post marked reviewed.")
        page.locator("#filters-toggle").click()
        expect(page.locator("#filters-dialog")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.locator("#filters-dialog")).to_be_hidden()
        page.reload()
        expect(page.locator("#total")).to_have_text("9")
        page.keyboard.press("Tab")
        expect(page.get_by_role("link", name="Skip to queue")).to_be_focused()
        page.goto(address + "post/absent")
        expect(page.locator("#announcement")).to_contain_text("Post unavailable")
        expect(page).to_have_url(address + "inbox")
        assert not errors, errors
        check_design_system(context, address)
        check_panel_layout(context, address)

    export_context = browser.new_context()
    exporter = export_context.new_page()
    exporter.set_viewport_size({"width": 360, "height": 844})
    exporter.goto(address + "export")
    expect(exporter.locator("#export-summary")).to_have_text("0 reviewed · 8 unreviewed")
    exporter.locator("#export-scope").select_option("reviewed")
    expect(exporter.locator("#download")).to_be_disabled()
    reviewer = export_context.new_page()
    reviewer.goto(address + "post/demo-002")
    reviewer.get_by_role("button", name="Mark reviewed", exact=True).click()
    expect(exporter.locator("#export-summary")).to_have_text("1 reviewed · 7 unreviewed")
    expect(exporter.locator("#download")).to_be_enabled()
    export_context.close()

    race_context = browser.new_context()
    delayed = race_context.new_page()
    pending = []
    delayed.route("**/api/import", lambda route: pending.append(route), times=1)
    delayed.goto(address)
    reset = race_context.new_page()
    reset.goto(address)
    expect(reset.locator("#total")).to_have_text("8")
    assert pending, "The first tab must have an outstanding automatic preview request."
    reset.goto(address + "limitations")
    reset.once("dialog", lambda dialog: dialog.accept())
    reset.locator("#reset").click()
    expect(reset.locator("#total")).to_have_text("0")
    pending[0].continue_()
    expect(delayed.locator("#loading")).to_be_hidden()
    expect(delayed.locator("#total")).to_have_text("0")
    reset.reload()
    expect(reset.locator("#total")).to_have_text("0")
    race_context.close()

    page = browser.new_page()
    page.goto(address)
    expect(page.locator("#total")).to_have_text("8")
    page.goto(address + "limitations")
    page.once("dialog", lambda dialog: dialog.accept())
    page.locator("#reset").click()
    expect(page.locator("#total")).to_have_text("0")
    page.locator("#open-import").click()
    legacy_like = HEADER.rstrip(b"\n") + b",source_label\ndemo-001,Other,Reviewer,A real imported post @team,2026-12-05,Synthetic demo\n"
    page.locator("#file").set_input_files({"name": "user.csv", "mimeType": "text/csv", "buffer": legacy_like})
    expect(page.locator("#import-status")).to_contain_text("1 valid")
    page.locator("#score-import").click()
    page.locator("#add-import").click()
    expect(page.locator("#total")).to_have_text("1")
    page.reload()
    expect(page.locator("#total")).to_have_text("1")
    expect(page.locator(".mention")).to_contain_text("A real imported post")
    expect(page.locator(".mention .handle")).to_have_text("@team")
    page.locator(".mention").click()
    expect(page.locator("#original")).to_have_text("A real imported post @team")
    expect(page.locator("#original .handle")).to_have_text("@team")
    page.close()

    page = browser.new_page()
    page.goto(address)
    expect(page.locator("#total")).to_have_text("8")
    fixture = subprocess.check_output([sys.executable, str(ROOT / "data/fixtures/generate.py")])
    page.locator("#open-import").click()
    page.locator("#file").set_input_files({"name": "fixture.csv", "mimeType": "text/csv", "buffer": fixture})
    expect(page.locator("#import-status")).to_contain_text("5000 valid")
    page.locator("#score-import").click()
    page.locator("#add-import").click(timeout=30000)
    expect(page.locator("#total")).to_have_text("5,008")
    assert 1 <= page.locator(".mention").count() <= 9
    page.get_by_role("button", name="Next 100").click()
    expect(page.get_by_text("Page 2 of 51", exact=True)).to_be_visible()
    viewport = page.get_by_role("region", name=re.compile("Posts window"))
    viewport.focus()
    for _ in range(12):
        page.keyboard.press("ArrowDown")
    assert viewport.evaluate("el => el.scrollTop") > 2000
    assert 1 <= page.locator(".mention").count() <= 9
    page.reload()
    expect(page.locator("#total")).to_have_text("5,008")
    page.close()


def run(model):
    args = [sys.executable, "-m", "post_sentiment.web", "--port", "0", "--example-csv", str(ROOT / "tests/browser-posts.csv")]
    if model:
        args.extend(("--model", str(model.resolve())))
    with subprocess.Popen(args, stdout=subprocess.PIPE, text=True) as server:
        try:
            address = server.stdout.readline().strip().removeprefix("Open ") + "/"
            assert address.startswith("http://127.0.0.1:"), address
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=os.environ.get("SENTIMENT_CHROMIUM"))
                verify(browser, address, model)
        finally:
            server.terminate()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", nargs="?", type=Path)
    run(parser.parse_args().model)
