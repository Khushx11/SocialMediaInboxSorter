# Dataset and checkpoint provenance

The [committed in-domain result](in-domain.json) uses the official TweetEval partition. The external cohorts below were scored once with the existing local checkpoint, which reports 62.27% macro recall on its attached in-domain evaluation. The product rules and model weights were frozen for these tests. The cohorts are reported independently.

| Evaluation | Eligible and scored | Macro recall | Macro-F1 |
| --- | ---: | ---: | ---: |
| Reddit · GoEmotions mapped sentiment | 4,533 | 60.34% | 56.09% |
| Airline complaints · US Airline Sentiment | 14,248 | 68.47% | 63.30% |

The [aggregate transfer record](transfer.json) contains source sizes, exclusions, SHA-256 hashes, per-class precision and recall, confusion matrices and the checkpoint hash. All eligible rows had learned features. The script excluded any exact normalised matches to the official training or validation files and collapsed within-cohort identical texts. Conflicting duplicate labels were dropped. This does not establish author independence or exclude paraphrases.

For Reddit, use the GoEmotions official test TSV. Map the emotions listed in the evaluator to polarity. Keep an example only if all its labels map to a single polarity. Unmapped and mixed-valence examples are excluded. The result depends on this mapping and sample selection. US Airline Sentiment uses its provided three sentiment labels and measures a customer-service domain change on the same original platform.

- [GoEmotions paper](https://aclanthology.org/2020.acl-main.372/) and [publisher data](https://github.com/google-research/google-research/tree/master/goemotions).
- [CrowdFlower US Airline Sentiment](https://www.kaggle.com/datasets/crowdflower/twitter-airline-sentiment).
- [TweetEval](https://github.com/cardiffnlp/tweeteval).

Place the GoEmotions `test.tsv` and `emotions.txt` in an input directory as `go-test.tsv` and `emotions.txt`. Place the unmodified Kaggle archive there as `airline.zip`. Use the pinned TweetEval sentiment directory and a trusted checkpoint whose hash matches the result record. The following command runs the evaluation from the repository root.

```bash
PYTHONPATH=. python research/benchmark/evaluate_transfer.py \
  /path/to/model.joblib data/tweeteval/datasets/sentiment \
  /path/to/external-inputs /tmp/transfer.json
```

Only aggregate metrics are committed. Sentiment140 augmentation and the additional SemEval test were outside this frozen-checkpoint run. A permission-cleared human-adjudicated YouTube set and a 600-post gold slice across Reddit, YouTube and Instagram remain pending. No results are claimed for those cohorts, TikTok or Yelp.

[SenTube](https://aclanthology.org/L14-1188/) is a candidate for a separately reported YouTube test. Its annotations distinguish video sentiment from product sentiment. A future evaluation must declare the target and treatment of mixed labels before scoring.
