"""Review ordering from uncalibrated class scores."""


def priority(prediction):
    if prediction is None:
        return {"tier": "Review first", "reason": "No vocabulary", "margin": None}
    scores = prediction["model_scores"]
    first, second = sorted(scores.values(), reverse=True)[:2]
    margin = first - second
    negative = scores["negative"]
    if prediction["label"] == "negative" and (negative >= .60 or margin <= .15):
        tier, reason = "Review first", "Strong negative" if negative >= .60 else "Close call"
    elif prediction["label"] == "negative" or negative >= .25 or margin <= .15:
        tier, reason = "Monitor", "Close call" if margin <= .15 else "Negative signal"
    else:
        tier, reason = "Low priority", "High neutral" if prediction["label"] == "neutral" else "Positive leads"
    return {"tier": tier, "reason": reason, "margin": margin}
