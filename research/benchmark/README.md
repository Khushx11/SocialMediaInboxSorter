# Dataset and checkpoint provenance

The [committed in-domain result](in-domain.json) uses the official TweetEval partition. The external cohorts below were scored once with the existing local checkpoint, which reports 62.27% macro recall on its attached in-domain evaluation. The product rules and model weights were frozen for these tests. The cohorts are reported independently.

| Evaluation | Eligible / scored | Macro recall on scored rows | Macro-F1 on scored rows |
| --- | ---: | ---: | ---: |
| Reddit · GoEmotions mapped sentiment | 4,533 / 4,533 | 60.34% | 56.09% |
| Airline complaints · US Airline Sentiment | 14,248 / 14,248 | 68.47% | 63.30% |
| Instagram · publisher human-category pilot | 28 / 27 | 59.52% | 54.39% |
| YouTube · publisher-label stress slice | 100 / 97 | 53.45% | 51.18% |
| TikTok · CSMV induced-opinion test | 21,114 / 21,072 | 49.27% | 44.75% |
| Facebook · English Universal Joy polarity proxy (two reference classes) | 581 / 581 | 50.87% | 60.71% |

The [aggregate transfer record](transfer.json) contains source sizes, exclusions, SHA-256 hashes, per-class precision and recall, confusion matrices and the checkpoint hash. The Instagram pilot had one abstention. The YouTube stress slice had three. CSMV had 42 abstentions. The remaining cohorts had full vocabulary coverage. The script excluded any exact normalised matches to the official training or validation files and collapsed within-cohort identical texts. Conflicting duplicate labels were dropped. This does not establish author independence or exclude paraphrases.

For Reddit, use the GoEmotions official test TSV. Map the emotions listed in the evaluator to polarity. Keep an example only if all its labels map to a single polarity. Unmapped and mixed-valence examples are excluded. The result depends on this mapping and sample selection. US Airline Sentiment uses its provided three sentiment labels and measures a customer-service domain change on the same original platform.

For Instagram, use only the publisher's 56-row test file and select its 28 rows tagged `human`. Take the reference label from `sentiment_label_rater1`. The other 28 rows are marked hybrid or synthetic by the publisher and are excluded. The cohort recorded negative recall of 6/14 among scored posts. The publisher's category and single-rater labels are the available provenance. Independent annotation, broader sampling and author-level independence remain unverified.

For YouTube, use rows 0–99 from the English comment dataset's displayed train split. This fixed first-page slice was used only for evaluation with the existing checkpoint. Label-generation details and annotation agreement remain unverified. The result measures agreement with the supplied labels on that slice and is sensitive to ordering and topic composition.

For TikTok, join the publisher's official 21,454 test IDs to the annotated comments and use its `opinion_label`. The checkpoint only sees the comment text. CSMV annotates sentiment induced by a video and the author's task includes video context. This makes the result a transfer diagnostic, with no new independent annotation and no general TikTok performance claim.

For Facebook, filter the released Universal Joy test shard to English. Map joy to positive and anger, fear and sadness to negative. Drop anticipation rather than treating it as neutral. This produces a two-reference-class proxy. Predictions still use all three classes, so a neutral prediction counts as an error. Macro recall and macro-F1 average negative and positive only. The confusion matrix retains neutral predictions. The result measures proxy-label agreement and should not be compared directly with the three-reference-class cohorts.

- [GoEmotions paper](https://aclanthology.org/2020.acl-main.372/) and [publisher data](https://github.com/google-research/google-research/tree/master/goemotions).
- [CrowdFlower US Airline Sentiment](https://www.kaggle.com/datasets/crowdflower/twitter-airline-sentiment).
- [TweetEval](https://github.com/cardiffnlp/tweeteval).
- [TikTok CSMV publisher release and split](https://github.com/IEIT-AGI/MSA-CRVI/tree/99d14240254b1381dde0b9c56add140381f65117/CSMV/Comments_Anno).
- [Universal Joy publication](https://aclanthology.org/2021.wassa-1.7/), [publisher release and CC BY 4.0 notice](https://github.com/sotlampr/universal-joy), and [test parquet shard](https://huggingface.co/datasets/tasksource/universal-joy/resolve/refs%2Fconvert%2Fparquet/default/test/0000.parquet).
- [Instagram pilot source, pinned test file](https://huggingface.co/datasets/pgurazada1/instagram-comments-sentiment/blob/a6b5d2b30a6497edd4d2fa02e7920f769af3c5e2/test.csv).
- [YouTube stress source](https://huggingface.co/datasets/Arshia82sbn/youtube-sentiment-dataset) and [fixed dataset-viewer page](https://datasets-server.huggingface.co/rows?dataset=Arshia82sbn%2Fyoutube-sentiment-dataset&config=default&split=train&offset=0&length=100).

Place the GoEmotions `test.tsv` and `emotions.txt` in an input directory as `go-test.tsv` and `emotions.txt`. Place the unmodified Kaggle archive there as `airline.zip`, the pinned Instagram file as `instagram-test.csv` and the linked YouTube viewer response as `youtube-slice.json`. Save the CSMV publisher's `test_set.json` as `tiktok-test.json` and its `lable_data_dict.json.zip` as `tiktok-labels.zip`. Save the Universal Joy test shard as `facebook-universal-joy.parquet` and install `pyarrow` in the evaluation environment. Verify the exact input hashes against the result record because the YouTube viewer can change. Use the pinned TweetEval sentiment directory and a trusted checkpoint whose hash matches the result record. The following command runs the evaluation from the repository root.

```bash
PYTHONPATH=. python research/benchmark/evaluate_transfer.py \
  /path/to/model.joblib data/tweeteval/datasets/sentiment \
  /path/to/external-inputs /tmp/transfer.json
```

Only aggregate metrics are committed. Sentiment140 augmentation was outside this frozen-checkpoint run. SemEval-2017 English Subtask A underlies the in-domain benchmark and is not counted as an independent test. A permission-cleared human-adjudicated YouTube set and a 700–750-post cross-platform audit slice remain pending. The pilot results above apply only to the named cohorts. No results are claimed for independent gold, LinkedIn, Snapchat or Yelp.

[SenTube](https://aclanthology.org/L14-1188/) is a candidate for a separately reported YouTube test. Its annotations distinguish video sentiment from product sentiment. A future evaluation must declare the target and treatment of mixed labels before scoring.

[Gold-slice annotation protocol](gold-protocol.md)

[Platform dataset coverage and scope](platform-coverage.md)

## Benchmark rerun and separate within-cohort fits

The six frozen-checkpoint transfer results reproduced exactly, including all input hashes, counts and metrics. A separate exploratory experiment trains logistic regression, a linear SVM and a majority baseline within each of those six available cohorts. It normalises text, drops conflicting labels, deduplicates exact normalised matches, and uses a fixed, stratified 75/25 train/test split. These experiments do not replace the original checkpoint or its transfer results. The fixed split is row-level. Author, topic and thread overlap remain possible. Several inputs use mapped or publisher-supplied labels, and Instagram and YouTube have especially small test sets.

| Cohort | Train / test | Logistic macro recall | SVM macro recall | Majority macro recall |
| --- | ---: | ---: | ---: | ---: |
| Reddit | 3,399 / 1,134 | 63.29% | 61.61% | 33.33% |
| Airline complaints | 10,686 / 3,562 | 77.26% | 75.17% | 33.33% |
| Instagram pilot | 21 / 7 | 66.67% | 66.67% | 33.33% |
| YouTube stress slice | 75 / 25 | 23.28% | 26.98% | 33.33% |
| TikTok opinion proxy | 15,835 / 5,279 | 53.34% | 49.58% | 33.33% |
| Facebook two-class polarity proxy | 435 / 146 | 71.62% | 70.15% | 50.00% |

The result record includes SHA-256 hashes for all eight inputs, the split seed and fraction, and the Python and package versions. The rerun reproduced all six prior metric records. [Per-class results and confusion matrices](cohort-fits.json)

```bash
python -m research.benchmark.train_cohorts /path/to/external-inputs /tmp/cohort-fits.json
```

## Local historical-post preview

Keep the example CSV outside the repository. The command below samples and shuffles historical posts from Airline Sentiment, GoEmotions and Universal Joy using a recorded seed. It retains available source dates and leaves account names out of the author field. The inbox applies its normal review ordering after scoring. Use source material you are permitted to process.

```bash
python -m research.benchmark.prepare_inbox /path/to/airline.zip /tmp/local-inbox.csv --seed 164 --external-inputs /path/to/external-inputs
python -m post_sentiment.web --model /path/to/model.joblib --example-csv /tmp/local-inbox.csv
```

### Fresh official-split checkpoint

The official train, validation and test files were reverified and all three models were fitted again. Test macro recall was 62.2709% for logistic regression, 60.9431% for the linear SVM and 33.3333% for the majority baseline. The archived committed result and earlier 62.27% checkpoint record remain separately attributable. The matching rounded value does not establish the reason for the historical provenance gap.

[Official-split rerun metrics](in-domain-rerun.json) · [Fresh checkpoint transfer by cohort](transfer-rerun.json)

The fresh checkpoint was scored on all six external cohorts with the same input hashes and eligibility rules. Scored macro recall by cohort was Reddit 60.34%, airline complaints 68.35%, Instagram pilot 59.52%, YouTube stress slice 55.61%, TikTok opinion proxy 49.25% and Facebook two-class proxy 50.87%. These cohort-specific figures use the original publisher or mapped labels. Independent human-adjudicated evaluation remains pending.


## Reproduce the official split

Run from the project root after installing the project. The benchmark verifies the SHA-256 of every split file before training. Choose a new output directory for each run.

```bash
git clone https://github.com/cardiffnlp/tweeteval.git data/tweeteval
git -C data/tweeteval checkout 4fbd22cd78421f05b1ecdb4fc5725bc7a7bd8f66
python -m post_sentiment.benchmark data/tweeteval/datasets/sentiment --output runs/tweeteval-local
python -m post_sentiment.web --model runs/tweeteval-local/model.joblib
```
