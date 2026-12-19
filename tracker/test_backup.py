"""Tests für backup.py: zusammenführen ohne Verlust, sichern und wiederherstellen."""
import contextlib
import io
import json
import shutil
import tempfile
import unittest
from pathlib import Path

from tracker import backup, speicher

KOPF = "datum,z_geld,z_brief,z_quelle,basis,dax,delta,theta_tag,iv\n"
Z1 = "2026-12-01,139.67,140.37,snapshot,189.34,25550.18,0.1,0.04,47.5\n"
Z2 = "2026-12-02,139.78,,historie,189.0,25755.49,,,\n"
Z3 = "2026-12-03,139.49,139.79,snapshot,186.02,25812.68,0.11,0.04,44.9\n"
ISIN = "DE000JE3NTM6"


class Basis(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        w = Path(self.tmp.name)
        self.daten, self.bk = w / "daten", w / "backup" / "daten"
        self.schreibe(self.daten, "kurse.csv", KOPF + Z1 + Z2 + Z3)
        self.schreibe(self.daten, "nachrichten.jsonl", '{"datum": "2026-12-01", "leer": true}\n')
        self.schreibe(self.daten, "meta.json", '{"abruf": {"datum": "2026-12-03"}}\n')
        self.schreibe(self.daten, "tagesberichte.json",
                      json.dumps({"2026-12-01": {"t": 1}, "2026-12-03": {"t": 3}}, indent=1) + "\n")

    def tearDown(self):
        self.tmp.cleanup()

    def schreibe(self, ordner, name, text):
        p = ordner / ISIN / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(text.encode("utf-8"))   # LF wie speicher.py, auch unter Windows

    def lies(self, ordner, name):
        return (ordner / ISIN / name).read_text(encoding="utf-8")

    def cli(self, *args):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = backup.main([str(a) for a in args])
        self.out = out.getvalue()
        return code


class TestSichern(Basis):
    def test_erstes_backup_ist_genaue_kopie(self):
        self.assertEqual(self.cli("sichern", self.daten, self.bk), backup.EXIT_OK)
        for name in ("kurse.csv", "nachrichten.jsonl", "meta.json", "tagesberichte.json"):
            self.assertEqual(self.lies(self.bk, name), self.lies(self.daten, name), name)

    def test_neue_tage_kommen_dazu(self):
        self.schreibe(self.daten, "kurse.csv", KOPF + Z1 + Z2)
        self.cli("sichern", self.daten, self.bk)
        self.schreibe(self.daten, "kurse.csv", KOPF + Z1 + Z2 + Z3)
        self.assertEqual(self.cli("sichern", self.daten, self.bk), backup.EXIT_OK)
        self.assertEqual(self.lies(self.bk, "kurse.csv"), KOPF + Z1 + Z2 + Z3)

    def test_verlorene_tage_bleiben_im_backup_und_melden_exit_3(self):
        self.cli("sichern", self.daten, self.bk)
        self.schreibe(self.daten, "kurse.csv", KOPF + Z3)            # zwei Tage verschwunden
        self.assertEqual(self.cli("sichern", self.daten, self.bk), backup.EXIT_LUECKE)
        self.assertIn("::warning::", self.out)
        self.assertEqual(self.lies(self.bk, "kurse.csv"), KOPF + Z1 + Z2 + Z3)

    def test_geloeschter_ordner_bleibt_im_backup(self):
        self.cli("sichern", self.daten, self.bk)
        shutil.rmtree(self.daten / ISIN)
        (self.daten / "DE000BE4S0F9").mkdir()
        self.assertEqual(self.cli("sichern", self.daten, self.bk), backup.EXIT_LUECKE)
        self.assertEqual(self.lies(self.bk, "kurse.csv"), KOPF + Z1 + Z2 + Z3)
        self.assertTrue((self.bk / ISIN / "meta.json").exists())

    def test_neuere_werte_aus_daten_gehen_vor_leeres_fuellt_das_backup(self):
        self.cli("sichern", self.daten, self.bk)
        self.schreibe(self.daten, "kurse.csv", KOPF + Z1 + "2026-12-02,139.8,139.9,historie,189.0,25755.49,,,\n" + Z3)
        self.cli("sichern", self.daten, self.bk)
        rows = speicher.lies_kurse(self.bk / ISIN / "kurse.csv")
        self.assertEqual((rows["2026-12-02"]["z_geld"], rows["2026-12-02"]["z_brief"]), (139.8, 139.9))

    def test_nachrichten_und_berichte_werden_ergaenzt_nicht_ersetzt(self):
        self.cli("sichern", self.daten, self.bk)
        self.schreibe(self.daten, "nachrichten.jsonl", '{"datum": "2026-12-03", "leer": true}\n')
        self.schreibe(self.daten, "tagesberichte.json", json.dumps({"2026-12-03": {"t": 33}}) + "\n")
        self.cli("sichern", self.daten, self.bk)
        self.assertEqual(len(self.lies(self.bk, "nachrichten.jsonl").splitlines()), 2)
        berichte = json.loads(self.lies(self.bk, "tagesberichte.json"))
        self.assertEqual(berichte, {"2026-12-01": {"t": 1}, "2026-12-03": {"t": 33}})


    def test_nur_schlagzeilen_fehlen_ist_eine_warnung_kein_exit_3(self):
        # 19.12.2026: Ein Lauf sicherte Schlagzeilen, sein Push scheiterte; der nächste holte andere für denselben Tag
        self.schreibe(self.daten, "nachrichten.jsonl", '{"datum": "2026-12-18", "titel": "A"}\n')
        self.cli("sichern", self.daten, self.bk)
        self.schreibe(self.daten, "nachrichten.jsonl", '{"datum": "2026-12-18", "titel": "B"}\n')
        self.assertEqual(self.cli("sichern", self.daten, self.bk), backup.EXIT_OK)
        self.assertIn("::warning::", self.out)
        self.assertEqual(len(self.lies(self.bk, "nachrichten.jsonl").splitlines()), 2)

    def test_nachtraege_werden_vereinigt_und_verlust_meldet_exit_3(self):
        kopf = "datum,feld,wert,quelle,eingetragen\n"
        a, b = "2026-12-01,dax,25100.0,x,2026-12-07T10:00:00+01:00\n", "2026-12-02,dax,25200.0,y,2026-12-08T10:00:00+01:00\n"
        self.schreibe(self.daten, "nachtrag.csv", kopf + a)
        self.cli("sichern", self.daten, self.bk)
        self.schreibe(self.daten, "nachtrag.csv", kopf + b)
        self.assertEqual(self.cli("sichern", self.daten, self.bk), backup.EXIT_LUECKE)
        self.assertEqual(self.lies(self.bk, "nachtrag.csv"), kopf + b + a)


class TestWiederherstellen(Basis):
    def test_bringt_verlorene_tage_zurueck_und_aendert_vorhandenes_nicht(self):
        self.cli("sichern", self.daten, self.bk)
        self.schreibe(self.daten, "kurse.csv", KOPF + Z3.replace("139.49", "139.5"))
        self.assertEqual(self.cli("wiederherstellen", self.bk, self.daten), backup.EXIT_OK)
        self.assertEqual(self.lies(self.daten, "kurse.csv"), KOPF + Z1 + Z2 + Z3.replace("139.49", "139.5"))
        self.assertIn("ergänzt", self.out)

    def test_vollstaendige_daten_bleiben_unberuehrt(self):
        self.cli("sichern", self.daten, self.bk)
        vorher = {p: p.read_bytes() for p in self.daten.rglob("*") if p.is_file()}
        self.cli("wiederherstellen", self.bk, self.daten)
        self.assertEqual({p: p.read_bytes() for p in self.daten.rglob("*") if p.is_file()}, vorher)
        self.assertIn("vollständig", self.out)


class TestAufruf(Basis):
    def test_falscher_aufruf_und_fehlender_ordner(self):
        self.assertEqual(self.cli("kopieren", self.daten, self.bk), backup.EXIT_AUFRUF)
        self.assertEqual(self.cli("sichern", self.daten / "gibtsnicht", self.bk), backup.EXIT_AUFRUF)
        self.assertFalse(self.bk.exists())


if __name__ == "__main__":
    unittest.main()
