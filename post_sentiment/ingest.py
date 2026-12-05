"""Platform-neutral post intake."""
import csv
import re
from datetime import datetime
from io import StringIO

REQUIRED = ("post_id", "platform", "author", "text", "created_at")
OPTIONAL = ("url", "language", "source_label")
PLATFORMS = {name.casefold(): name for name in (
    "Instagram", "X", "TikTok", "Facebook", "LinkedIn", "YouTube", "Reddit", "Snapchat", "Other",
)}
MAX_ROWS = 5000
MAX_TEXT = 1000


def read_posts(body, *, strict=False):
    reader = csv.reader(StringIO(body, newline=""), strict=True)
    posts, errors, seen = [], [], set()
    total = 0
    try:
        columns = next(reader, [])
        missing = [key for key in REQUIRED if key not in columns]
        if missing:
            raise ValueError("Missing required columns: " + ", ".join(missing))
        if len(columns) != len(set(columns)):
            raise ValueError("Column names must be unique.")
        while True:
            line = reader.line_num + 1
            values = next(reader, None)
            if values is None:
                break
            total += 1
            if total > MAX_ROWS:
                raise ValueError("Import up to 5,000 rows at a time.")
            entry = dict(zip(columns, values))
            if not values:
                reason = "Empty text"
            elif len(values) != len(columns):
                reason = "Row does not match the header"
            else:
                reason = _validate(entry, seen)
            if reason:
                errors.append({"row": line, "reason": reason, "skipped": reason == "Empty text"})
                continue
            entry["post_id"] = entry["post_id"].strip()
            entry["platform"] = PLATFORMS[entry["platform"].strip().casefold()]
            seen.add(entry["post_id"])
            posts.append({key: entry.get(key, "") for key in (*REQUIRED, *OPTIONAL)})
    except csv.Error as error:
        raise ValueError(f"Invalid CSV near line {reader.line_num}. Check quotes and separators.") from error
    if strict and errors:
        posts = []
    return posts, errors, total


def _validate(entry, seen):
    if not entry["text"].strip():
        return "Empty text"
    if len(entry["text"]) > MAX_TEXT:
        return "Text exceeds 1,000 characters"
    identifier = entry["post_id"].strip()
    if identifier in {".", ".."}:
        return "Post ID cannot be a path marker"
    if not identifier or identifier in seen:
        return "Missing post ID" if not identifier else "Duplicate post ID"
    if entry["platform"].strip().casefold() not in PLATFORMS:
        return "Unknown platform. Use a supported platform or Other"
    if not entry["author"].strip():
        return "Missing author"
    if not entry["created_at"]:
        return None
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2}))?", entry["created_at"]):
        return "Use an ISO 8601 date or timestamp with a timezone"
    try:
        datetime.fromisoformat(entry["created_at"].replace("Z", "+00:00"))
    except ValueError:
        return "Invalid calendar date or time"
    return None
