"""Tests für tracker/yahoo.py (Ersatzquelle für Lücken bei DAX und Basiswert, Netz gemockt)."""
import json
import unittest
from datetime import date, datetime

from tracker import onvista, yahoo
from tracker.test_lauf import BERLIN, FakeAntwort


def chart(symbol, werte, waehrung="EUR"):
    tage = sorted(werte)
    zeiten = [int(datetime.fromisoformat(d + "T09:00:00+01:00").timestamp()) for d in tage]
    return {"chart": {"result": [{"meta": {"symbol": symbol, "currency": waehrung}, "timestamp": zeiten,
                                  "indicators": {"quote": [{"close": [werte[d] for d in tage]}]}}], "error": None}}


SUCHE = {"quotes": [{"symbol": "SAP", "exchange": "NYQ", "quoteType": "EQUITY"},
                    {"symbol": "SAP.F", "exchange": "FRA", "quoteType": "EQUITY"},
                    {"symbol": "SAP.DE", "exchange": "GER", "quoteType": "EQUITY"}]}


class TestParse(unittest.TestCase):
    def test_suche_nimmt_xetra(self):
        self.assertEqual(yahoo.parse_suche(SUCHE), "SAP.DE")
        self.assertIsNone(yahoo.parse_suche({"quotes": [{"symbol": "SAP", "exchange": "NYQ", "quoteType": "EQUITY"}]}))
        self.assertIsNone(yahoo.parse_suche("kaputt"))

    def test_chart_tage_in_berlin_und_leere_werte(self):
        d = chart("^GDAXI", {"2026-12-17": 25175.51, "2026-12-18": 25464.88})
        d["chart"]["result"][0]["indicators"]["quote"][0]["close"][0] = None
        self.assertEqual(yahoo.parse_chart(d, "^GDAXI"), {"2026-12-18": 25464.88})

    def test_falsche_reihe_oder_waehrung_ist_ein_fehler(self):
        with self.assertRaises(onvista.DatenFehler):
            yahoo.parse_chart(chart("SAP", {"2026-12-18": 200.0}), "SAP.DE")
        with self.assertRaises(onvista.DatenFehler):
            yahoo.parse_chart(chart("SAP.DE", {"2026-12-18": 200.0}, "USD"), "SAP.DE")
        with self.assertRaises(onvista.DatenFehler):
            yahoo.parse_chart({"chart": {"result": None}}, "SAP.DE")

    def test_passt_zur_reihe(self):
        alt = {"a": 100.0, "b": 101.0, "c": 102.0}
        self.assertTrue(yahoo.passt_zur_reihe({"a": 100.2, "b": 101.1, "c": 101.9}, alt))
        self.assertFalse(yahoo.passt_zur_reihe({"a": 10.0, "b": 10.1, "c": 10.2}, alt))
        self.assertTrue(yahoo.passt_zur_reihe({"x": 5.0}, alt))     # nichts gemeinsam


class TestLade(unittest.TestCase):
    def test_aktie_ueber_die_suche_heute_zaehlt_nicht(self):
        urls = []

        def oeffnen(req, timeout=None):
            urls.append(req.full_url)
            self.assertEqual(req.get_header("User-agent"), onvista.USER_AGENT)
            if "/search?" in req.full_url:
                return FakeAntwort(json.dumps(SUCHE).encode())
            return FakeAntwort(json.dumps(chart("SAP.DE", {"2026-12-17": 183.34, "2026-12-18": 187.2,
                                                           "2026-12-19": 190.0})).encode())
        erg = yahoo.lade("DE0007164600", date(2026, 12, 17), date(2026, 12, 19), oeffnen=oeffnen)
        self.assertEqual(erg, {"2026-12-17": 183.34, "2026-12-18": 187.2})
        self.assertIn("q=DE0007164600", urls[0])
        self.assertIn("/v8/finance/chart/SAP.DE?period1=", urls[1])

    def test_dax_ohne_suche_und_plausibel(self):
        def oeffnen(req, timeout=None):
            self.assertIn("%5EGDAXI", req.full_url)
            return FakeAntwort(json.dumps(chart("^GDAXI", {"2026-12-18": 254.6})).encode())
        with self.assertRaises(onvista.DatenFehler):
            yahoo.lade(onvista.DAX_ISIN, date(2026, 12, 17), date(2026, 12, 19), oeffnen=oeffnen)


if __name__ == "__main__":
    unittest.main()
