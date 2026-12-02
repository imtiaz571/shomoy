import unittest

from backend.app.processing.report_parser import suggested_report_rows


class ReportParserTests(unittest.TestCase):
    def test_suggests_rows_and_preserves_the_printed_values(self):
        text = "Synthetic A: 9 g/L 4–8 g/L\nSynthetic B\t4.1 %\nDate: 2026-12-01"
        self.assertEqual(suggested_report_rows(text), [
            {"label": "Synthetic A", "value": "9 g/L", "detail": "4–8 g/L"},
            {"label": "Synthetic B", "value": "4.1 %", "detail": ""},
        ])

    def test_ambiguous_lines_do_not_become_suggested_rows(self):
        self.assertEqual(suggested_report_rows("Patient Example 65\nTest unknown\nTest  3 or 4"), [])

    def test_handles_a_printed_limit_and_bangla_digits(self):
        self.assertEqual(suggested_report_rows("গ্লুকোজ | ১২ mmol/L | < ১০ mmol/L"), [
            {"label": "গ্লুকোজ", "value": "১২ mmol/L", "detail": "< ১০ mmol/L"},
        ])

    def test_skips_common_metadata_and_recomputes_flags_from_the_printed_range(self):
        text = "Age\t64\nHemoglobin | 9 g/dL | L | 12–16 g/dL"
        self.assertEqual(suggested_report_rows(text), [
            {"label": "Hemoglobin", "value": "9 g/dL", "detail": "12–16 g/dL"},
        ])
