import unittest

from backend.app.processing.prescription_parser import suggested_prescription_rows


class PrescriptionParserTests(unittest.TestCase):
    def test_parses_delimited_and_single_line_medicines(self):
        text = (
            "Tab. Napa 500 mg | 1+0+1 | After meal · 7 days\n"
            "2) Cap. Seclo 20mg - 1+0+0 - Before breakfast - 14 days\n"
            "3. Tab. Monas 10 mg 0+0+1 at bedtime\n"
            "Syp. Napa  5 ml  1+1+1  for 5 days"
        )
        self.assertEqual(suggested_prescription_rows(text), [
            {"label": "Tab. Napa", "value": "500 mg", "detail": "1+0+1, After meal · 7 days"},
            {"label": "Cap. Seclo", "value": "20mg", "detail": "1+0+0, Before breakfast, 14 days"},
            {"label": "Tab. Monas", "value": "10 mg", "detail": "0+0+1 at bedtime"},
            {"label": "Syp. Napa", "value": "5 ml", "detail": "1+1+1, for 5 days"},
        ])

    def test_handles_multiline_bangla_and_combination_doses(self):
        text = (
            "Rx\n"
            "1. Tab. Sergel 20 mg\n"
            "   ১+০+০ খাবার আগে (৩০ দিন)\n"
            "2. Tab. Bizoran 5/20 mg — 1+0+0 after breakfast\n"
            "ট্যাব. নাপা ৫০০ মি.গ্রা. | ১+০+১ | ভরা পেটে"
        )
        self.assertEqual(suggested_prescription_rows(text), [
            {"label": "Tab. Sergel", "value": "20 mg", "detail": "১+০+০ খাবার আগে (৩০ দিন)"},
            {"label": "Tab. Bizoran", "value": "5/20 mg", "detail": "1+0+0 after breakfast"},
            {"label": "ট্যাব. নাপা", "value": "৫০০ মি.গ্রা.", "detail": "১+০+১, ভরা পেটে"},
        ])

    def test_handles_schedule_or_quantity_without_strength_and_standalone_strength(self):
        text = (
            "Tab. Napa | 1+0+1 | After meal\n"
            "Tab. Azithromycin 500 mg"
        )
        self.assertEqual(suggested_prescription_rows(text), [
            {"label": "Tab. Napa", "value": "1+0+1", "detail": "After meal"},
            {"label": "Tab. Azithromycin", "value": "500 mg", "detail": ""},
        ])

    def test_skips_metadata_vitals_lab_results_and_ambiguous_lines(self):
        text = (
            "Dr. Example MBBS, FCPS\n"
            "Patient Name: Fictional Person\n"
            "Age: 62 yrs\n"
            "Date: 2026-12-01\n"
            "BP: 130/80 mmHg\n"
            "Hemoglobin: 11.5 g/dL\n"
            "Advice: Drink plenty of water\n"
            "Random line 123"
        )
        self.assertEqual(suggested_prescription_rows(text), [])
