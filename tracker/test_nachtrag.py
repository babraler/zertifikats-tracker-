"""Tests für tracker/nachtrag.py (recherchierte Kurse für Lücken, über den Workflow eingetragen)."""
import contextlib
import io
import json
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

from tracker import nachtrag, speicher
from tracker.test_lauf import BERLIN, VONTOBEL_ISIN
from tracker.test_luecken import Z, voll

JETZT = datetime(2026, 12, 7, 10, 0, tzinfo=BERLIN)


class TestZerlegen(unittest.TestCase):
    def test_mehrere_eintraege_deutsche_zahlen(self):
        erg = nachtrag.zerlege(f"{VONTOBEL_ISIN.lower()};2026-12-01;DAX;25.578,27;boerse-frankfurt.de | "
                               f"{VONTOBEL_ISIN};2026-12-01;z_geld;146.46;Vontobel; Geld 17:30\n")
        self.assertEqual(erg, [(VONTOBEL_ISIN, "2026-12-01", "dax", 25578.27, "boerse-frankfurt.de"),
                               (VONTOBEL_ISIN, "2026-12-01", "z_geld", 146.46, "Vontobel; Geld 17:30")])

    def test_falsches_format(self):
        with self.assertRaises(ValueError):
            nachtrag.zerlege("DE000VY26180;2026-12-01;dax")
        with self.assertRaises(ValueError):
            nachtrag.zerlege("  |  ")


class TestEintragen(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.w = Path(self.tmp.name)
        (self.w / "config.json").write_text(json.dumps({"zertifikate": [Z]}), encoding="utf-8")
        self.ordner = self.w / "daten" / VONTOBEL_ISIN
        self.rows = voll("2026-11-23", "2026-12-04")
        self.rows["2026-12-01"]["dax"] = None
        speicher.schreibe_kurse(self.ordner / "kurse.csv", self.rows)
        speicher.schreibe_meta(self.ordner / "meta.json", {"produkt": {"cap": 150.0, "bezug": 1.0}})

    def tearDown(self):
        self.tmp.cleanup()

    def main(self, text, jetzt=JETZT):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = nachtrag.main(["eintragen", text], jetzt=jetzt, wurzel=self.w)
        self.out = out.getvalue()
        return code

    def test_gueltiger_nachtrag_fuellt_die_luecke_und_bleibt_gespeichert(self):
        self.assertEqual(self.main(f"{VONTOBEL_ISIN};2026-12-01;dax;25100;Xetra-Schluss laut boerse.de"), 0, self.out)
        self.assertEqual(speicher.lies_kurse(self.ordner / "kurse.csv")["2026-12-01"]["dax"], 25100.0)
        e = nachtrag.lies(self.ordner / nachtrag.DATEI)
        self.assertEqual([(x["datum"], x["feld"], x["wert"], x["quelle"]) for x in e],
                         [("2026-12-01", "dax", 25100.0, "Xetra-Schluss laut boerse.de")])

    def test_heute_erst_nach_xetra_schluss(self):
        text = f"{VONTOBEL_ISIN};2026-12-07;dax;25100;Xetra-Schluss laut boerse.de"
        self.assertEqual(self.main(text), 1, self.out)
        self.assertEqual(self.main(text, datetime(2026, 12, 7, 18, 0, tzinfo=BERLIN)), 0, self.out)
        self.assertEqual(speicher.lies_kurse(self.ordner / "kurse.csv")["2026-12-07"]["dax"], 25100.0)

    def test_vorhandener_wert_wird_nicht_ueberschrieben(self):
        self.assertEqual(self.main(f"{VONTOBEL_ISIN};2026-11-30;dax;25010;Test"), 0, self.out)
        self.assertEqual(speicher.lies_kurse(self.ordner / "kurse.csv")["2026-11-30"]["dax"], 25000.0)
        self.assertIn("hatte den Wert schon", self.out)

    def test_ablehnungen(self):
        faelle = {
            "DE000JE3NTM6;2026-12-01;dax;25100;x": "nicht in config.json",
            f"{VONTOBEL_ISIN};2026-12-05;dax;25100;x": "kein Xetra-Handelstag",
            f"{VONTOBEL_ISIN};2026-11-20;dax;25100;x": "außerhalb des Laufs",
            f"{VONTOBEL_ISIN};2026-12-07;dax;25100;x": "noch nicht abgeschlossen",
            f"{VONTOBEL_ISIN};2026-12-01;dax;30000;x": "weicht 20% vom Nachbartag ab",
            f"{VONTOBEL_ISIN};2026-12-01;z_geld;400;x": "weit über Cap",
            f"{VONTOBEL_ISIN};2026-12-01;brief;100;x": "unbekannt",
            f"{VONTOBEL_ISIN};2026-12-01;dax;25100;": "Quelle fehlt",
            f"{VONTOBEL_ISIN};2026-12-01;dax;abc;x": "Wert fehlt",
        }
        for text, grund in faelle.items():
            with self.subTest(text=text):
                self.assertEqual(self.main(text), 1, self.out)
                self.assertIn(grund, self.out)
        self.assertFalse((self.ordner / nachtrag.DATEI).exists())
        self.assertIsNone(speicher.lies_kurse(self.ordner / "kurse.csv")["2026-12-01"]["dax"])

    def test_anwenden_setzt_quelle_beim_geldkurs(self):
        rows, n = nachtrag.anwenden({"2026-12-01": {**speicher._leer_zeile("2026-12-01")}},
                                    [{"datum": "2026-12-01", "feld": "z_geld", "wert": 146.0}])
        self.assertEqual((n, rows["2026-12-01"]["z_geld"], rows["2026-12-01"]["z_quelle"]), (1, 146.0, "nachtrag"))


if __name__ == "__main__":
    unittest.main()
