# Product limitations

- The desk reviews imported English posts locally. It has no live feed or reply publishing.
- Class scores are uncalibrated. A class score cannot stand in for the likelihood a post deserves a reply.
- Priority rules order human review. Urgency and reply-need detection remain unverified.
- Platform labels identify the source of an import. They do not change the checkpoint or establish sentiment accuracy on that platform.
- The bundled cross-platform example contains fictional posts. The fixed historical evaluation covers one source platform, and the external tests use independently defined cohorts with their own limitations.
- Browser data is scoped to the current profile and origin. Export before clearing browser data. Existing records preserve their original identifiers and scores.
- CSV export preserves original text. Import the output columns as text when opening it in a spreadsheet.
- The interface verifies HTTP and HTTPS source links before offering navigation. Imported content itself is handled as text.

See the [research model card](../research/model_card.md) for dataset, checkpoint and provenance details.
