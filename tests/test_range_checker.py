import unittest

from backend.app.safety.range_checker import printed_range_status


class PrintedRangeTests(unittest.TestCase):
    def test_bounds_and_direction(self):
        cases = [
            ("4 mg/L", "4–8 mg/L", "within"),
            ("8 mg/L", "4–8 mg/L", "within"),
            ("3.99 mg/L", "4-8", "below"),
            ("8.01 mg/L", "4 - 8 mg/L", "above"),
            ("−1", "−2–0", "within"),
            ("১২ g/L", "৮ to ১০ g/L", "above"),
            ("10 mg/L", "< 10 mg/L", "above"),
            ("10 mg/L", "≤ 10 mg/L", "within"),
            ("4", "> 4", "below"),
            ("4", ">= 4", "within"),
            ("4.3 10^3/µL", "4–11 10^3/μL", "within"),
        ]
        for reading, interval, status in cases:
            with self.subTest(reading=reading, interval=interval):
                self.assertEqual(printed_range_status(reading, interval), status)

    def test_missing_ambiguous_or_incompatible_data_is_unclassified(self):
        for reading, interval in [("5", ""), ("5", "< 10 mg/L"), ("5", "8–4"),
                                  ("5 mg/L", "4-8 g/L"), ("5,000", "4-8"),
                                  ("5.4.2", "4-8"), ("<5", "4-8"), ("1e3", "4-8"),
                                  ("5 or 9", "4-8")]:
            with self.subTest(reading=reading, interval=interval):
                self.assertIsNone(printed_range_status(reading, interval))
