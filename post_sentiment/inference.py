from .text import normalise

def has_model_features(features):
    """Return a mask for rows that meet the live vocabulary requirement."""
    return features.getnnz(axis=1) > 0


def predict(classifier, post):
    clean = normalise(post)
    if not clean:
        raise ValueError("Prediction text cannot be blank")
    features = classifier.named_steps["featureunion"].transform([clean])
    if not has_model_features(features)[0]:
        raise ValueError("No terms or character patterns from the training vocabulary were recognised.")
    return score_features(classifier, features)[0]


def score_features(classifier, features):
    estimator = classifier.named_steps["logisticregression"]
    labels = estimator.classes_
    return [
        {"label": str(labels[scores.argmax()]),
         "model_scores": {str(label): float(value) for label, value in zip(labels, scores)}}
        for scores in estimator.predict_proba(features)
    ]
