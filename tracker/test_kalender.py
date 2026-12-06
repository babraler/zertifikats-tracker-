"""Tests für den Xetra-Kalender."""
import unittest
from datetime import date, timedelta

from tracker import kalender


class TestKalender(unittest.TestCase):
    def test_ostersonntag(self):
        for jahr, tag in ((2024, date(2024, 3, 31)), (2025, date(2025, 4, 20)), (2026, date(2026, 4, 5)),
                          (2027, date(2027, 3, 28)), (2028, date(2028, 4, 16))):
            self.assertEqual(kalender.ostersonntag(jahr), tag)

    def test_handelsfreie_tage_2026(self):
        # Handelskalender 2026 der Deutschen Börse: alle Werktage, an denen Xetra ruht
        frei = [date(2026, 1, 1), date(2026, 4, 3), date(2026, 4, 6), date(2026, 5, 1), date(2026, 12, 24),
                date(2026, 12, 25), date(2026, 12, 31)]
        tag, gefunden = date(2026, 1, 1), []
        while tag.year == 2026:
            if tag.weekday() < 5 and not kalender.ist_handelstag(tag):
                gefunden.append(tag)
            tag += timedelta(days=1)
        self.assertEqual(gefunden, frei)

    def test_normale_tage(self):
        # Gründonnerstag, Dienstag nach Ostern, Pfingstmontag, 3. Oktober (2025 ein Freitag) sind Handelstage
        for tag in (date(2026, 12, 4), date(2026, 4, 2), date(2026, 4, 7), date(2026, 5, 25), date(2025, 10, 3),
                    date(2026, 12, 23), date(2026, 12, 28)):
            self.assertTrue(kalender.ist_handelstag(tag), tag)
        for tag in (date(2026, 12, 5), date(2026, 12, 6), date(2027, 12, 24), date(2027, 3, 26), date(2027, 3, 29)):
            self.assertFalse(kalender.ist_handelstag(tag), tag)


if __name__ == "__main__":
    unittest.main()
