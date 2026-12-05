"""Write review records with explicit spreadsheet cell types."""
import json
from io import BytesIO
from math import isfinite

from openpyxl import Workbook
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE, WriteOnlyCell

COLUMNS = (
    "post_id", "platform", "author", "text", "created_at", "sentiment_label",
    "score_negative", "score_neutral", "score_positive", "leading_margin", "priority",
    "priority_reasons", "review_status", "notes", "reviewed_at", "checkpoint_id",
)


def review_workbook(body):
    records = json.loads(body)
    if not isinstance(records, list) or not 0 < len(records) <= 50_000:
        raise ValueError("Export between 1 and 50,000 records per workbook.")
    for record in records:
        if not isinstance(record, list) or len(record) != len(COLUMNS):
            raise ValueError("A review record has the wrong number of columns.")
        for value in record:
            if value is not None and type(value) not in (str, int, float):
                raise ValueError("A review record contains an unsupported value.")
            if isinstance(value, str) and (len(value) > 32_767 or ILLEGAL_CHARACTERS_RE.search(value)):
                raise ValueError("A text field exceeds workbook limits. Download CSV for this record.")
            if isinstance(value, float) and not isfinite(value):
                raise ValueError("A review score must be finite.")
    book = Workbook(write_only=True)
    sheet = book.create_sheet("Reviews")
    sheet.freeze_panes = "A2"
    sheet.append(COLUMNS)
    for record in records:
        cells = []
        for value in record:
            cell = WriteOnlyCell(sheet, value=value)
            if isinstance(value, str):
                cell.data_type = "s"
            cells.append(cell)
        sheet.append(cells)
    stream = BytesIO()
    book.save(stream)
    return stream.getvalue()
