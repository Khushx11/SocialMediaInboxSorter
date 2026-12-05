# Cross-platform gold slice

Target 700–750 English items. Sample 200 from the official X test set, 200 TikTok comments from CSMV, 200 permission-cleared Instagram comments and 100–150 YouTube or Reddit comments. Report the X sample as a re-annotation audit of the existing test split. Freeze the approved source revisions and define the intended sentiment target before sampling. Confirm source terms and consent for any private material. Store source text and annotator files locally. Publish aggregate metrics and a manifest of sources, revisions and hashes when terms allow.

Sample across topics and creators, and keep at most one near-identical group. Compare normalised text against the training and validation partitions and retain an exclusion log. Record item ID, platform, source reference, snapshot hash, sampling stratum and annotation date.

Two human reviewers should independently assign negative, neutral or positive without seeing predictions. Mark unclear target, language mismatch, missing context or irreducibly mixed sentiment for adjudication. A third reviewer resolves disagreements. Keep the original annotations and report agreement, adjudication counts and exclusions before running the checkpoint. Freeze the final labels and keep them out of model and threshold tuning.

Report per-platform macro recall, macro-F1, per-class precision and recall, confusion matrices, abstention and eligible sample counts. Report uncertainty using clustered resampling by source post or thread where possible. Keep the pilot and stress cohorts separate from this gold slice. Do not infer priority or reply-need quality from sentiment labels.

The independent annotations and adjudicated gold set are pending. The publisher labels used in the pilot do not supply this independent verification.

## Prepare the blinded packet

A study coordinator first verifies source permissions, English-language eligibility, topic and creator coverage, and near-duplicate groups. The candidate CSV must contain `platform, source_ref, source_revision, stratum, text`. Supply only the official test split for X and keep source labels out of this file. Use a fixed seed recorded before sampling. Run from the repository root with a new private output directory outside the checkout.

```bash
python -m research.benchmark.prepare_gold CANDIDATES.csv TWEETEVAL_SENTIMENT_DIR PRIVATE_OUTPUT_DIR --seed gold-v1 --breadth Reddit
```

The script verifies the official training, validation and test files. It requires every X candidate’s exact text to appear in the official test split. It screens exact normalised text against training and validation and removes repeated text and references within the candidate pool. It stops on a quota shortage. The default packet contains 725 items. The coordinator handles strata and near-duplicate screening upstream. Keep the source map private and give each reviewer only their own packet. Open annotation CSVs as plain text with spreadsheet conversion disabled.

Enter `negative`, `neutral`, `positive` or `needs_adjudication` in `label`. Record a reason for adjudication and keep the reviewer identity and completion date on the private study register. A third reviewer receives the disputed items after both independent files are frozen. Retain a final decision or explicit exclusion per item. Independent reviewers, an adjudicator and a permission-cleared candidate pool are still required.
