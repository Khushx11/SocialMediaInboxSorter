# Social Media Inbox Sorter

**See what needs a reply first.**

**Social Media Inbox Sorter** turns a CSV of social posts into a reviewed queue. It ranks posts using sentiment evidence, keeps the original text and scores together, and exports your review decisions and notes.

This is a local review tool. It does not ingest live social data or post replies. Priority rules help order human review; their ability to identify urgent posts remains unverified.

Project by Khush Bhavin Maru · Adelaide University (Australia) MAAIM. The desk grew out of the Twitter Sentiment Analysis benchmark.

![Social Media Inbox Sorter showing the ranked mention inbox and selected mention evidence](docs/demo/inbox-sorter.png)

## Run the desk

```bash
python -m pip install .
python -m post_sentiment.web
```

Open [127.0.0.1:8001](http://127.0.0.1:8001/) and choose **Preview example CSV**. The default **Synthetic demo** uses a small fictional training set to exercise the workflow. Its scores are separate from the published benchmark.

## Review a batch

1. Choose **Import CSV** and select a UTF-8 file. Check the first five valid rows and counts of skipped blank, duplicate and over-length posts.
2. Choose **Score valid rows**, check predicted class counts and abstentions, then select **Add to inbox**.
3. Filter or search the queue. Select a mention to inspect its text, class scores, leading margin and priority reason. Mark it **Reviewed**, **Needs reply** or **No action**, and add a note if needed.
4. Pin a mention. Select another mention or type a draft in **Compare**, and inspect the score differences with both texts visible.
5. Export `social-media-inbox-sorter-review.csv`. The CSV includes text, metadata, scores, reasons, review statuses, notes, model identifiers, benchmark sources where available and timestamps. Values that spreadsheets might interpret as formulas are escaped.

A CSV needs a `text` column. Optional columns are `author`, `handle`, `timestamp`, `platform` and `url`. Each file may contain up to 5,000 data rows and 8 MB. Texts over 1,000 characters are skipped. Exact duplicate text is compared after trimming outer whitespace. The first accepted copy retains its metadata. Use ISO 8601 timestamps for **Newest** sorting. [Example CSV](post_sentiment/web_assets/mentions.csv)

IndexedDB stores the inbox, notes and pin in the browser profile. Independent row edits from multiple tabs are saved separately. Existing browser sessions from the earlier interface migrate on first load. Use the same browser origin to reopen the session. Existing rows retain the identifier of the checkpoint that scored them.

## Priority and review

The leading margin is the difference between the two highest class scores. Priority uses uncalibrated model outputs and a vocabulary check.

| Tier | Rule |
| --- | --- |
| Review first | Negative leads and either its score is at least 60% or its margin is at most 15 points. Mentions with no recognised vocabulary also enter this tier for human review. |
| Monitor | After the first check, negative leads, negative reaches 25%, or the margin is at most 15 points. |
| Low priority | Positive or neutral leads and the mention passes the preceding checks. |

The default sort uses tier, then negative score, then smaller leading margin. Priority helps order review. Its ability to predict urgency or the need for a reply has not been measured.

## Benchmark and checkpoint provenance

The published experiment used the same word and character TF-IDF features for both linear models. Features were fitted on 45,615 training posts. Regularisation was selected on 2,000 validation posts. The locked models were compared on 12,284 historical TweetEval test posts.

| Model | Macro recall | Macro-F1 | Accuracy |
| --- | ---: | ---: | ---: |
| Logistic regression | 62.23% | 60.85% | 60.96% |
| Linear SVM | 60.94% | 59.95% | 60.31% |
| Majority baseline | 33.33% | 21.72% | 48.33% |

Macro recall gives each class equal weight. The test split contained 5,937 neutral posts, of which logistic regression classified 1,799 as negative. The [published results](docs/tweeteval-results.json) include per-class recall, confusion matrices and input hashes. The overlap audit found zero exact normalised training-text matches in validation or test. Paraphrase, topic, author and temporal overlap remain possible.

The Benchmark drawer separates the **loaded checkpoint** from the **committed report**. One locally evaluated checkpoint shows **62.27%** macro recall while the committed report shows **62.23%**. The cause of the difference remains unverified. A checkpoint without an attached evaluation shows that state explicitly. The [earlier walkthrough](docs/demo/walkthrough.mp4) shows the previous single-tweet interface.

### Train and use the TweetEval checkpoint

```bash
git -c core.autocrlf=false clone https://github.com/cardiffnlp/tweeteval.git data/tweeteval
git -C data/tweeteval checkout 4fbd22cd78421f05b1ecdb4fc5725bc7a7bd8f66
python -m post_sentiment.benchmark data/tweeteval/datasets/sentiment --output runs/tweeteval
python -m post_sentiment.web --model runs/tweeteval/model.joblib
```

The runner verifies all six split files against pinned hashes. Check the [TweetEval source and terms](https://github.com/cardiffnlp/tweeteval) before downloading or reusing posts. Load only trusted, locally created joblib checkpoints.

For a separate labelled CSV experiment, use `post-sentiment train examples/labelled_posts.csv --output runs/demo`. The training CSV uses `text,label` and requires at least five distinct examples per class.

## Boundaries and checks

The loopback server processes imported posts locally. The workflow covers CSV intake and review, with no live ingestion or reply publishing. The classifier outputs three English sentiment labels. Sarcasm has no separate class. Performance on current platforms, other languages and author- or time-held-out samples remains unverified.

```bash
python -m unittest discover -s tests -v
python tests/browser_smoke.py
python tests/browser_smoke.py runs/tweeteval/model.joblib
```

The browser checks use Playwright and Chromium. They cover CSV preview, ranking, search, review persistence, comparison, benchmark provenance, export and the mobile inspector.

The historical Twitter bird mark is adapted from Twitter’s open-source website. Twitter branding belongs to its owner.
