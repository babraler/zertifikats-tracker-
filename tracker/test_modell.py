"""Tests für tracker/modell.py (Delta, Theta, IV nach Black-Scholes)."""
import math
import unittest
from datetime import datetime
from zoneinfo import ZoneInfo

from tracker import daten, modell

BERLIN = ZoneInfo("Europe/Berlin")
# DE000VY26180 am 03.12.2026: Geldkurs 17:30, SAP-Schluss, onvista-Kennzahlen desselben Abends (kurse.csv)
VY = {"cap": 150.0, "bezug": 1.0, "faellig": "2027-03-19"}
VY_TAG = {"z_geld": 146.27, "basis": 186.29, "delta": 0.147975687143, "theta_tag": 0.0457280694043, "iv": 41.7105758667}


class TestKennzahlen(unittest.TestCase):
    def test_nah_an_onvista(self):
        k = modell.kennzahlen(VY_TAG["z_geld"], VY_TAG["basis"], 150.0, 1.0, "2026-12-03", "2027-03-19")
        self.assertAlmostEqual(k["iv"], VY_TAG["iv"], delta=2.0)
        self.assertAlmostEqual(k["delta"], VY_TAG["delta"], delta=0.02)
        self.assertAlmostEqual(k["theta_tag"], VY_TAG["theta_tag"], delta=0.002)

    def test_vola_trifft_kurs(self):
        t = 106 / 365
        vola = modell.implizite_vola(146.27, 186.29, 150.0, t)
        self.assertAlmostEqual(modell.wert(186.29, 150.0, t, vola), 146.27, places=6)

    def test_bezug_skaliert_kurs_delta_theta(self):
        eins = modell.kennzahlen(146.27, 186.29, 150.0, 1.0, "2026-12-03", "2027-03-19")
        zehntel = modell.kennzahlen(14.627, 186.29, 150.0, 0.1, "2026-12-03", "2027-03-19")
        self.assertAlmostEqual(zehntel["iv"], eins["iv"], places=6)
        self.assertAlmostEqual(zehntel["delta"], eins["delta"] / 10, places=6)
        self.assertAlmostEqual(zehntel["theta_tag"], eins["theta_tag"] / 10, places=6)

    def test_delta_sinkt_mit_steigender_aktie(self):
        tief = modell.kennzahlen(146.0, 180.0, 150.0, 1.0, "2026-12-03", "2027-03-19")
        hoch = modell.kennzahlen(146.0, 200.0, 150.0, 1.0, "2026-12-03", "2027-03-19")
        self.assertGreater(tief["delta"], hoch["delta"])
        self.assertGreater(tief["theta_tag"], 0)

    def test_ohne_loesung_none(self):
        # DE000BE4S0F9 am 04.12.2026: Geldkurs 192,81 über SAP 190,72 (onvista zeigte Delta 1, Theta 0)
        self.assertIsNone(modell.kennzahlen(192.81, 190.72, 219.81, 1.0, "2026-12-04", "2027-02-18"))
        self.assertIsNone(modell.kennzahlen(150.0, 186.29, 150.0, 1.0, "2026-12-03", "2027-03-19"))   # = Cap
        self.assertIsNone(modell.kennzahlen(146.27, 186.29, 150.0, 1.0, "2027-03-19", "2027-03-19"))  # fällig
        self.assertIsNone(modell.kennzahlen(146.27, 186.29, 150.0, 1.0, "2026-12-03", None))
        for kaputt in (0.0, -1.0, math.nan, math.inf, None):
            self.assertIsNone(modell.kennzahlen(kaputt, 186.29, 150.0, 1.0, "2026-12-03", "2027-03-19"))
            self.assertIsNone(modell.kennzahlen(146.27, kaputt, 150.0, 1.0, "2026-12-03", "2027-03-19"))


class TestErgaenze(unittest.TestCase):
    def rows(self):
        return {"2026-12-03": {"datum": "2026-12-03", **VY_TAG},
                "2026-12-04": {"datum": "2026-12-04", "z_geld": 146.73, "basis": 190.72,
                               "delta": None, "theta_tag": None, "iv": None},
                "2026-12-05": {"datum": "2026-12-05", "z_geld": None, "basis": 190.72,
                               "delta": None, "theta_tag": None, "iv": None}}

    def test_nur_fehlende_werte_berechnet(self):
        r = self.rows()
        e = modell.ergaenze(r, VY)
        self.assertEqual({k: e["2026-12-03"][k] for k in VY_TAG}, VY_TAG)        # onvista bleibt
        self.assertFalse(e["2026-12-03"]["kz_berechnet"])
        self.assertTrue(e["2026-12-04"]["kz_berechnet"])
        self.assertGreater(e["2026-12-04"]["delta"], 0)
        self.assertIsNone(e["2026-12-05"]["delta"])                              # ohne Geldkurs nichts
        self.assertFalse(e["2026-12-05"]["kz_berechnet"])
        self.assertIsNone(r["2026-12-04"]["delta"])                              # Eingabe unverändert
        self.assertNotIn("kz_berechnet", r["2026-12-04"])

    def test_ohne_stammdaten_nichts(self):
        e = modell.ergaenze(self.rows(), {"cap": None, "faellig": "2027-03-19"})
        self.assertIsNone(e["2026-12-04"]["delta"])
        self.assertEqual(modell.ergaenze({}, None), {})


class TestDaten(unittest.TestCase):
    def test_daten_json_kennzeichnet_berechnete_kennzahlen(self):
        config = {"isin": "DE000VY26180", "start": "2026-12-01", "wochen": 10, "basis_suchbegriff": None}
        meta = {"produkt": {"isin": "DE000VY26180", "cap": 150.0, "bezug": 1.0, "faellig": "2027-03-19",
                            "basis_name": "SAP"}, "kennzahlen": {}}
        rows = {d: {"datum": d, "z_geld": g, "z_brief": None, "z_quelle": "emittent", "basis": b, "dax": 25800.0,
                    "delta": None, "theta_tag": None, "iv": None}
                for d, g, b in (("2026-12-02", 146.48, 189.13), ("2026-12-04", 146.73, 190.72))}
        rows["2026-12-03"] = {"datum": "2026-12-03", "z_brief": 146.61, "z_quelle": "emittent", "dax": 25826.61, **VY_TAG}
        d = daten.baue_daten(config, meta, rows, {}, datetime(2026, 12, 5, 12, 0, tzinfo=BERLIN), True, "")
        tage = {t["datum"]: t for t in d["tage"]}
        self.assertEqual([tage[x]["kz_berechnet"] for x in sorted(tage)], [True, False, True])
        self.assertIsNotNone(tage["2026-12-02"]["delta"])                         # erster Tag: Delta trotzdem da
        self.assertAlmostEqual(tage["2026-12-03"]["delta"], round(VY_TAG["delta"], 6))
        self.assertGreater(tage["2026-12-04"]["theta_tag"], 0)
        self.assertTrue(d["aktuell"]["delta_berechnet"])
        self.assertAlmostEqual(d["aktuell"]["delta"], tage["2026-12-04"]["delta"], places=6)
        self.assertIsNone(rows["2026-12-04"]["delta"])                            # Eingabe unverändert


if __name__ == "__main__":
    unittest.main()
