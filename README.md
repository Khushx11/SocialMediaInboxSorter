# Social Media Inbox Sorter

**See what needs a reply first.** Import social posts, rank them by sentiment evidence, review what needs attention, and export a human-checked inbox.

![Mixed-platform inbox with filters, priority reasons and review status](docs/screenshots/inbox.png)

Project by Khush Bhavin Maru · Adelaide University (Australia) MAAIM.

## What the desk does

Sort a CSV of English posts into a review queue. Filter by platform, sentiment and review status. Keep the original text beside its class scores, review reason and saved notes. Export every row or just the reviewed posts. The workspace runs locally and keeps saved data in the current browser profile.

## Quick start

```bash
python -m pip install .
python -m post_sentiment.web
```

Choose **System**, **Light** or **Dark** in the top bar and **Comfortable** or **Compact** in Filters. Desktop uses a collapsible navigation rail. Mobile uses bottom tabs, a filter sheet and a full-screen inspector. Preferences are saved locally. [Dark inbox preview](docs/screenshots/inbox-dark.png) · [Mobile interaction guide](docs/mobile-interaction.md). The screenshots use fictional browser test posts to demonstrate the workflow.

Open [127.0.0.1:8001](http://127.0.0.1:8001/). A fresh inbox opens empty. Import your own CSV or configure a locally held dataset sample with `--example-csv /path/to/posts.csv`. The bundled smoke-test scorer lets you try the workflow offline. To use the evaluated model, start the same server with `--model /path/to/model.joblib` and a trusted checkpoint. The [official benchmark instructions](research/benchmark/README.md#reproduce-the-official-split) show how to build that checkpoint.

## Review workflow

1. Open **Import posts**. Browse a file or preview the configured example CSV. Check validation counts and row-specific explanations. In strict mode, a row error blocks the entire batch.
2. Choose **Score valid rows**, inspect the class and review-order distributions, then add the batch.
3. Start with **Review first · unreviewed** or choose a sentiment shortcut. Search by text or author and combine platform, sentiment, priority and review filters. Sort by priority then newest, or by newest across all priorities. Search and filters survive a reload through the local URL. Large queues render a scrolling window within each 100-post page. Use the arrow keys to move between posts in that window.
4. Open the post inspector. The original text remains visible while you record a disposition and note. Notes autosave and review decisions are committed locally.
5. Open **Compare** to select two posts or edit a draft. Same-checkpoint comparisons show label, margin and score differences.
6. Open **Export** to download the full inbox or reviewed posts only.

[Post inspector](docs/screenshots/inspector.png) · [Compare](docs/screenshots/compare.png) · [Export](docs/screenshots/export.png) · [75-second walkthrough script](docs/demo-script.md)

## What is verified

The Python checks cover parsing, row validation, scoring completeness and priority reasons. Browser checks exercise import, the inspector, cross-tab review, note persistence, comparison, deterministic CSV export, research provenance and the narrow layout. Design checks cover both themes, principal text contrast pairs, reduced motion, keyboard review and export, and widths from 390 to 1,280 px. The 5,000-row synthetic fixture exercises scoring and reload recovery.

```bash
python -m unittest discover -s tests -v
python -m pip install playwright
python -m playwright install chromium
python tests/browser_smoke.py
python tests/browser_smoke.py /path/to/model.joblib
python data/fixtures/generate.py > /tmp/5000.csv
```

## What remains unverified

Class scores are uncalibrated. Priority rules order review and have not been verified against urgency or reply-need labels. Real-world sentiment quality across those platforms remains unverified. The desk has no live feed or reply publishing. [Product limitations](docs/limitations.md)

## Input and export

Input columns are `post_id, platform, author, text, created_at`. Optional columns are `url, language, source_label`. Use unique post IDs and UTF-8 text. `created_at` accepts an ISO 8601 date or timestamp with timezone. Leave the value empty if the source does not provide a date. Platform values are Instagram, X, TikTok, Facebook, LinkedIn, YouTube, Reddit, Snapchat and Other. Maximum per batch is 5,000 data rows and 8 MB. Posts may contain up to 1,000 characters. An existing post ID retains its saved text and reviews.

The `social-media-inbox-sorter-review.csv` export contains `post_id, platform, author, text, created_at, sentiment_label, score_negative, score_neutral, score_positive, leading_margin, priority, priority_reasons, review_status, notes, reviewed_at, checkpoint_id`. The UTF-8 export includes a BOM and orders records by post ID. It prefixes spreadsheet-formula-like strings with an apostrophe. The inbox retains the original text. Existing records from earlier versions retain their stored identifiers and use their earlier timestamp when available. Use the XLSX download for spreadsheet review. It stores identifiers as text and scores as numbers. When opening CSV, import the ID column as text. See the [spreadsheet import checks](docs/release-verification.md#spreadsheet-import).

## Research appendix

The optional **Benchmark** view distinguishes the loaded checkpoint from the committed evaluation. The current evaluated checkpoint reports **62.27%** TweetEval macro recall. The committed report records **62.23%**. The **0.04 percentage-point** difference has an unverified cause. The official-split benchmark was subsequently rerun, and the fresh checkpoint was evaluated on all six external cohorts. External evaluation results are separated by dataset. Instagram and YouTube checks use limited publisher-labelled cohorts. TikTok and Facebook use different label targets, documented alongside the metrics. Independent cross-platform validation remains open.

[Benchmark screenshot](docs/screenshots/benchmark.png) · [External cohort screenshot](docs/screenshots/benchmark-transfer.png) · [Model card](research/model_card.md) · [Benchmark, dataset provenance and reproduction](research/benchmark/README.md)

## Asset licences and attribution

Original project code uses the [MIT licence](LICENSE). See [licences and attribution](LICENSES.md) for platform marks, research inputs and original assets, and [release verification](docs/release-verification.md) for control journeys and recovery behaviour.
