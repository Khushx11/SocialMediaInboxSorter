# Dataset and checkpoint provenance

The [committed in-domain result](in-domain.json) uses the official TweetEval partition. The external cohorts below were scored once with the existing local checkpoint, which reports 62.27% macro recall on its attached in-domain evaluation. The product rules and model weights were frozen for these tests. The cohorts are reported independently.

| Evaluation | Eligible / scored | Macro recall on scored rows | Macro-F1 on scored rows |
| --- | ---: | ---: | ---: |
| Reddit · GoEmotions mapped sentiment | 4,533 / 4,533 | 60.34% | 56.09% |
| Airline complaints · US Airline Sentiment | 14,248 / 14,248 | 68.47% | 63.30% |
| Instagram · publisher human-category pilot | 28 / 27 | 59.52% | 54.39% |
| YouTube · publisher-label stress slice | 100 / 97 | 53.45% | 51.18% |

The [aggregate transfer record](transfer.json) contains source sizes, exclusions, SHA-256 hashes, per-class precision and recall, confusion matrices and the checkpoint hash. The Instagram pilot had one abstention. The YouTube stress slice had three. The other cohorts had full vocabulary coverage. The script excluded any exact normalised matches to the official training or validation files and collapsed within-cohort identical texts. Conflicting duplicate labels were dropped. This does not establish author independence or exclude paraphrases.

For Reddit, use the GoEmotions official test TSV. Map the emotions listed in the evaluator to polarity. Keep an example only if all its labels map to a single polarity. Unmapped and mixed-valence examples are excluded. The result depends on this mapping and sample selection. US Airline Sentiment uses its provided three sentiment labels and measures a customer-service domain change on the same original platform.

For Instagram, use only the publisher's 56-row test file and select its 28 rows tagged `human`. Take the reference label from `sentiment_label_rater1`. The other 28 rows are marked hybrid or synthetic by the publisher and are excluded. The cohort recorded negative recall of 6/14 among scored posts. The publisher's category and single-rater labels are the available provenance. Independent annotation, broader sampling and author-level independence remain unverified.

For YouTube, use rows 0–99 from the English comment dataset's displayed train split. This fixed first-page slice was used only for evaluation with the existing checkpoint. Label-generation details and annotation agreement remain unverified. The result measures agreement with the supplied labels on that slice and is sensitive to ordering and topic composition.

- [GoEmotions paper](https://aclanthology.org/2020.acl-main.372/) and [publisher data](https://github.com/google-research/google-research/tree/master/goemotions).
- [CrowdFlower US Airline Sentiment](https://www.kaggle.com/datasets/crowdflower/twitter-airline-sentiment).
- [TweetEval](https://github.com/cardiffnlp/tweeteval).
- [Instagram pilot source, pinned test file](https://huggingface.co/datasets/pgurazada1/instagram-comments-sentiment/blob/a6b5d2b30a6497edd4d2fa02e7920f769af3c5e2/test.csv).
- [YouTube stress source](https://huggingface.co/datasets/Arshia82sbn/youtube-sentiment-dataset) and [fixed dataset-viewer page](https://datasets-server.huggingface.co/rows?dataset=Arshia82sbn%2Fyoutube-sentiment-dataset&config=default&split=train&offset=0&length=100).

Place the GoEmotions `test.tsv` and `emotions.txt` in an input directory as `go-test.tsv` and `emotions.txt`. Place the unmodified Kaggle archive there as `airline.zip`, the pinned Instagram file as `instagram-test.csv` and the linked YouTube viewer response as `youtube-slice.json`. Verify the exact input hashes against the result record because the YouTube viewer can change. Use the pinned TweetEval sentiment directory and a trusted checkpoint whose hash matches the result record. The following command runs the evaluation from the repository root.

```bash
PYTHONPATH=. python research/benchmark/evaluate_transfer.py \
  /path/to/model.joblib data/tweeteval/datasets/sentiment \
  /path/to/external-inputs /tmp/transfer.json
```

Only aggregate metrics are committed. Sentiment140 augmentation and the additional SemEval test were outside this frozen-checkpoint run. A permission-cleared human-adjudicated YouTube set and a 600-post gold slice across Reddit, YouTube and Instagram remain pending. The pilot results above apply only to the named cohorts. No results are claimed for independent gold, TikTok or Yelp.

[SenTube](https://aclanthology.org/L14-1188/) is a candidate for a separately reported YouTube test. Its annotations distinguish video sentiment from product sentiment. A future evaluation must declare the target and treatment of mixed labels before scoring.

[Gold-slice annotation protocol](gold-protocol.md)
