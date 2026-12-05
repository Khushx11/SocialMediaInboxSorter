from io import BytesIO
import json
import unittest

from openpyxl import load_workbook

from post_sentiment.workbook import COLUMNS, review_workbook


class WorkbookTest(unittest.TestCase):
    def test_literal_cells_and_numeric_scores(self):
        record = ["00042", "X", "=1+1", 'Café, "great" ☕', "2026-12-05", "positive",
                  0.1, 0.2, 0.7, 0.5, "low", "Positive leads", "no_action",
                  "First line\nSecond line", None, "checkpoint"]
        book = load_workbook(BytesIO(review_workbook(json.dumps([record]))))
        sheet = book["Reviews"]
        self.assertEqual(tuple(cell.value for cell in sheet[1]), COLUMNS)
        self.assertEqual([cell.value for cell in sheet[2]], record)
        self.assertEqual(sheet["A2"].data_type, "s")
        self.assertEqual(sheet["C2"].data_type, "s")
        self.assertEqual(sheet["G2"].data_type, "n")
