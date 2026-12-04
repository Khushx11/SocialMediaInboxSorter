"""Write the reproducible 5,000-row synthetic scale fixture to standard output."""
import csv
import sys

writer = csv.writer(sys.stdout, lineterminator="\n")
writer.writerow(("post_id", "platform", "author", "text", "created_at"))
for index in range(5000):
    platform = ("Instagram", "LinkedIn", "YouTube", "Reddit", "TikTok")[index % 5]
    writer.writerow((f"fixture-{index:04}", platform, "Fixture", f"The update failed {index}. " + "broken " * 130, "2026-12-04"))
