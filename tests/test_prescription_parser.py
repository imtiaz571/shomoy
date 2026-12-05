import unittest

from backend.app.processing.prescription_parser import suggested_prescription_rows


class PrescriptionParserTests(unittest.TestCase):
    def test_preserves_literal_fields_and_numbering_is_excluded(self):
        self.assertEqual(suggested_prescription_rows("1. Example A 250 mg 1+0+1 after meals"), [
            {"label": "Example A", "value": "250 mg", "detail": "1+0+1", "meal_instruction": "after meals"},
        ])

    def test_adjacent_instructions_and_bangla_are_preserved(self):
        text = "ওষুধ: নমুনা বি ৫ মিলিগ্রাম\nসকালে খাবারের পরে"
        self.assertEqual(suggested_prescription_rows(text), [
            {"label": "নমুনা বি", "value": "৫ মিলিগ্রাম", "detail": "সকালে", "meal_instruction": "খাবারের পরে"},
        ])

    def test_does_not_fill_missing_fields_or_attach_disconnected_instructions(self):
        text = "Age: 32\nExample C 10 mg\nUnreadable text\n1+0+1 before food"
        self.assertEqual(suggested_prescription_rows(text), [
            {"label": "Example C", "value": "10 mg", "detail": "", "meal_instruction": ""},
        ])

    def test_multiple_quantities_are_preserved_or_left_for_manual_review(self):
        self.assertEqual(suggested_prescription_rows("Example D 10 mg, take 1 tablet")[0]["value"], "10 mg, take 1 tablet")
        self.assertEqual(suggested_prescription_rows("Example E 10 mg or 5 mg")[0]["value"], "")

    def test_recognizes_parenthesized_strength_and_bulleted_instructions(self):
        text = "Tab. Example(৫০০mg)\n- ১+০+১ খাবারের পরে\nCap. Sample (20 mg) 1+0+0"
        self.assertEqual(suggested_prescription_rows(text), [
            {"label": "Tab. Example", "value": "৫০০mg", "detail": "১+০+১", "meal_instruction": "খাবারের পরে"},
            {"label": "Cap. Sample", "value": "20 mg", "detail": "1+0+0", "meal_instruction": ""},
        ])

    def test_keeps_names_when_the_strength_is_missing_or_unreadable(self):
        text = "- Susp. Example\nTab.Short (5m9)\nCap. 5 mg\nUnreadable text"
        self.assertEqual(suggested_prescription_rows(text), [
            {"label": "Susp. Example", "value": "", "detail": "", "meal_instruction": ""},
            {"label": "Tab.Short", "value": "", "detail": "", "meal_instruction": ""},
        ])

    def test_leaves_conflicting_strengths_blank_and_preserves_concentrations(self):
        rows = suggested_prescription_rows("Tab. Sample (2.5 mg/3 mg)\nSusp. Sample 250mg/5ml")
        self.assertEqual([row["value"] for row in rows], ["", "250mg/5ml"])
