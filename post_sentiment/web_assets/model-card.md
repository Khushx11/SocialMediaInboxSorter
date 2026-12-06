# Sentiment evidence model card

## Intended use

Assist a human reviewing imported English posts. The classifier emits negative, neutral and positive class scores. The local desk abstains when no learned term or character pattern is active. Scores are uncalibrated. The priority policy orders human review and has not been evaluated against reply need or urgency labels.

## In-domain evidence

The frozen logistic regression checkpoint uses word and character TF-IDF fitted on the official TweetEval sentiment training split. Regularisation was selected on the official validation split, using macro recall. The committed evaluation uses 45,615 training posts, 2,000 validation posts and 12,284 test posts. Macro recall averages the recall of the three classes equally.

| Model | Macro recall | Macro-F1 | Accuracy |
| --- | ---: | ---: | ---: |
| Logistic regression | 62.23% | 60.85% | 60.96% |
| Linear SVM | 60.94% | 59.95% | 60.31% |
| Majority baseline | 33.33% | 21.72% | 48.33% |

The locally evaluated checkpoint reports 62.27% macro recall. The committed result is 62.23%, a difference of 0.04 percentage points at the displayed precision. The reason for the difference remains unverified. The drawer shows the evaluation actually attached to the loaded checkpoint.

The committed test set includes 5,937 neutral posts. The logistic regression model predicted negative for 1,799 of those. Exact normalised text overlap with training was zero for the official validation and test sets. This check does not cover authors, time periods or paraphrases.

## Transfer and limitations

See [external evaluations](https://github.com/Khushx11/TwitterSentimentAnalysis/blob/main/research/benchmark/README.md) for the separately scored Reddit, airline, Instagram pilot, YouTube stress, CSMV and Universal Joy cohorts. Reddit emotion-to-sentiment mapping is approximate. The airline cohort measures a domain change within the original platform. The Instagram pilot uses one publisher rater and the YouTube check uses publisher labels of unverified annotation provenance. TikTok uses induced-opinion labels and Facebook uses a two-class emotion proxy. General performance across these platforms remains unverified. LinkedIn and Snapchat have no evaluation in this project. Automated moderation, urgency detection and risk scoring are outside the intended use. Broad performance on present-day posts, other languages and sarcasm remains unverified.

[Committed aggregate metrics](https://github.com/Khushx11/TwitterSentimentAnalysis/blob/main/research/benchmark/in-domain.json) · [Publisher repository and data terms](https://github.com/cardiffnlp/tweeteval)
