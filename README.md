# Social Media Inbox Sorter

<!-- hosted-project-site -->
[Open the hosted app](https://khushx11-social-media-inbox-sorter.vercel.app/) · TweetEval classifier · interactive review

The hosted logistic regression checkpoint was fitted on 45,615 training posts and evaluated on 12,284 test posts. [Reproduced metrics](research/benchmark/hosted.json) include the pinned split hashes. The server processes imported text and workbook exports. Review state lives in this browser. Use fictional or non-sensitive data.
<!-- /hosted-project-site -->

**Review imported social posts and take a checked inbox into your next handover.** Sort a CSV by sentiment evidence, inspect each post, record decisions and notes, then export reviewed rows.

![Mixed-platform inbox with filters, priority reasons and review status](docs/screenshots/inbox.png)

Project by Khush Bhavin Maru · Adelaide University (Australia) MAAIM.

[Run locally](#quick-start) · [Review workflow](#review-workflow) · [Benchmark](#research-appendix)

Formerly Twitter Sentiment Analysis.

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
4. Open the post inspector. The original text stays visible while you record a decision and note. Desktop saves edits as you work. On mobile, **Save review** commits the draft together and asks for confirmation if another tab changed the same fields.
5. Open **Compare** to select two posts or edit a draft. On mobile, tap **Compare** once the selection is ready. Same-checkpoint comparisons show label, margin and score differences.
6. Open **Export** to download all posts or reviewed posts only as CSV or XLSX. The open export sheet refreshes counts when another tab saves a review.

[Post inspector](docs/screenshots/inspector.png) · [Mobile review](docs/screenshots/mobile-review.png) · [Compare](docs/screenshots/compare.png) · [Export](docs/screenshots/export.png) · [75-second walkthrough script](docs/demo-script.md)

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

The **Benchmark** view shows the attached checkpoint, the historical committed result and six separately reported transfer cohorts. The official TweetEval test set contains 12,284 posts.

| Model | Macro recall | Macro-F1 | Accuracy |
| --- | ---: | ---: | ---: |
| Logistic regression | 62.27% | 60.90% | 61.01% |
| Linear SVM | 60.94% | 59.95% | 60.31% |
| Majority baseline | 33.33% | 21.72% | 48.33% |

The table uses the fresh official-split run. The historical logistic regression result is **62.23% macro recall**, and the cause of the **0.04 percentage-point** difference remains unverified. Reddit, airline complaints, Instagram, YouTube, TikTok and Facebook each have separate transfer results. Several cohorts use publisher or mapped labels. Independent human-adjudicated cross-platform validation remains open. [Official-split results](research/benchmark/in-domain-rerun.json) · [External cohort results](research/benchmark/transfer-rerun.json)

[Benchmark screenshot](docs/screenshots/benchmark.png) · [External cohort screenshot](docs/screenshots/benchmark-transfer.png) · [Model card](research/model_card.md) · [Benchmark, dataset provenance and reproduction](research/benchmark/README.md)

## Asset licences and attribution

Original project code uses the [MIT licence](LICENSE). See [licences and attribution](LICENSES.md) for platform marks, research inputs and original assets, and [release verification](docs/release-verification.md) for control journeys and recovery behaviour.
