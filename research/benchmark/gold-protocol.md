# Cross-platform gold slice

Target 600 items, with 200 English posts each from Instagram, YouTube and Reddit. Freeze the approved source revisions and define the intended sentiment target before sampling. Confirm source terms and consent for any private material. Store source text and annotator files locally. Publish aggregate metrics and a manifest of sources, revisions and hashes when terms allow.

Sample across topics and creators, and keep at most one near-identical group. Compare normalised text against the training and validation partitions and retain an exclusion log. Record item ID, platform, source reference, snapshot hash, sampling stratum and annotation date.

Two human reviewers should independently assign negative, neutral or positive without seeing predictions. Mark unclear target, language mismatch, missing context or irreducibly mixed sentiment for adjudication. A third reviewer resolves disagreements. Keep the original annotations and report agreement, adjudication counts and exclusions before running the checkpoint. Freeze the final labels and keep them out of model and threshold tuning.

Report per-platform macro recall, macro-F1, per-class precision and recall, confusion matrices, abstention and eligible sample counts. Report uncertainty using clustered resampling by source post or thread where possible. Keep the pilot and stress cohorts separate from this gold slice. Do not infer priority or reply-need quality from sentiment labels.

The independent annotations and adjudicated gold set are pending. The shipped examples are synthetic, and publisher labels used in the pilot do not supply this independent verification.
