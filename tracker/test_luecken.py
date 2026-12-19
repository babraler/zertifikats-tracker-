"""Tests für die Lückenprüfung (tracker/luecken.py) und das Nachholen im Lauf (lauf.py, Netz gemockt)."""
import contextlib
import io
import json
import tempfile
import unittest
from datetime import date, datetime, timedelta
from pathlib import Path
from unittest import mock

import lauf
from tracker import luecken, nachtrag, speicher
from tracker.test_lauf import BERLIN, VONTOBEL_ISIN
from tracker.test_lauf_quellen import ABEND, MitConfig, RouterSap

Z = {"isin": VONTOBEL_ISIN, "start": "2026-11-23", "wochen": 10}


def zeile(d, z=146.0, basis=190.0, dax=25000.0):
    return {**speicher._leer_zeile(d), "z_geld": z, "z_quelle": "emittent" if z else None, "basis": basis, "dax": dax}


def voll(von, bis):
    """Vollständige Zeilen für alle Handelstage von von bis bis."""
    rows, tag = {}, date.fromisoformat(von)
    while tag <= date.fromisoformat(bis):
        if luecken.kalender.ist_handelstag(tag):
            rows[tag.isoformat()] = zeile(tag.isoformat())
        tag += timedelta(days=1)
    return rows


class TestFinde(unittest.TestCase):
    def test_vollstaendig_keine_luecke(self):
        jetzt = datetime(2026, 12, 7, 12, 0, tzinfo=BERLIN)
        self.assertEqual(luecken.finde(Z, voll("2026-11-23", "2026-12-04"), jetzt), {})

    def test_fehlende_felder_und_fehlende_zeile(self):
        rows = voll("2026-11-23", "2026-12-04")
        rows["2026-11-25"]["dax"] = None
        rows["2026-12-01"].update(z_geld=None, basis=None)
        del rows["2026-12-03"]
        jetzt = datetime(2026, 12, 7, 12, 0, tzinfo=BERLIN)
        self.assertEqual(luecken.finde(Z, rows, jetzt), {"2026-11-25": ["dax"], "2026-12-01": ["z_geld", "basis"],
                                                         "2026-12-03": ["z_geld", "basis", "dax"]})

    def test_nur_handelstage_im_lauf_bis_zum_letzten_schluss(self):
        jetzt = datetime(2026, 11, 25, 17, 0, tzinfo=BERLIN)      # vor Xetra-Schluss: der 25.11. zählt noch nicht
        self.assertEqual(sorted(luecken.finde(Z, {}, jetzt)), ["2026-11-23", "2026-11-24"])
        jetzt = datetime(2026, 11, 25, 17, 40, tzinfo=BERLIN)
        self.assertEqual(sorted(luecken.finde(Z, {}, jetzt)), ["2026-11-23", "2026-11-24", "2026-11-25"])
        vorher = {"2026-11-20": zeile("2026-11-20", z=None)}       # Vorlauf vor dem Start zählt nicht
        self.assertNotIn("2026-11-20", luecken.finde(Z, vorher, jetzt))

    def test_wochenende_feiertag_und_laufende(self):
        z = {**Z, "start": "2026-12-21", "wochen": 1}                # Ende 27.12.; 24.-26.12. handelsfrei
        jetzt = datetime(2027, 1, 5, 12, 0, tzinfo=BERLIN)
        self.assertEqual(sorted(luecken.finde(z, {}, jetzt)), ["2026-12-21", "2026-12-22", "2026-12-23"])

    def test_ueberfaellig_ab_handelsbeginn_des_naechsten_handelstags(self):
        freitag = date(2026, 12, 4)
        self.assertFalse(luecken.ueberfaellig(freitag, datetime(2026, 12, 6, 23, 0, tzinfo=BERLIN)))
        self.assertFalse(luecken.ueberfaellig(freitag, datetime(2026, 12, 7, 8, 59, tzinfo=BERLIN)))
        self.assertTrue(luecken.ueberfaellig(freitag, datetime(2026, 12, 7, 9, 0, tzinfo=BERLIN)))
        # 23.12. → nächster Handelstag 28.12. (24.–27.12. frei)
        self.assertFalse(luecken.ueberfaellig(date(2026, 12, 23), datetime(2026, 12, 27, 12, 0, tzinfo=BERLIN)))

    def test_versuch_faellig_und_text(self):
        jetzt = datetime(2026, 12, 7, 12, 0, tzinfo=BERLIN)
        self.assertTrue(luecken.versuch_faellig({}, jetzt))
        self.assertFalse(luecken.versuch_faellig({"letzter_lauf": "2026-12-07T11:30:00+01:00"}, jetzt))
        self.assertTrue(luecken.versuch_faellig({"letzter_lauf": "2026-12-07T11:00:00+01:00"}, jetzt))
        self.assertTrue(luecken.versuch_faellig({"letzter_lauf": "kaputt"}, jetzt))
        self.assertEqual(luecken.text({"2026-12-01": ["z_geld", "dax"], "2026-11-25": ["dax"]}),
                         "25.11. DAX; 01.12. Geldkurs, DAX")


class TestKommandozeile(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.w = Path(self.tmp.name)
        (self.w / "config.json").write_text(json.dumps({"zertifikate": [Z]}), encoding="utf-8")
        self.rows = voll("2026-11-23", "2026-12-04")

    def tearDown(self):
        self.tmp.cleanup()

    def pruefe(self, jetzt):
        speicher.schreibe_kurse(self.w / "daten" / VONTOBEL_ISIN / "kurse.csv", self.rows)
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = luecken.main([], jetzt=jetzt, wurzel=self.w)
        return code, out.getvalue()

    def test_exit_1_nur_bei_ueberfaelligen_luecken(self):
        self.assertEqual(self.pruefe(datetime(2026, 12, 7, 12, 0, tzinfo=BERLIN))[0], 0)
        del self.rows["2026-12-04"]
        code, out = self.pruefe(datetime(2026, 12, 6, 12, 0, tzinfo=BERLIN))   # Sonntag: Freitag noch offen
        self.assertEqual(code, 0)
        self.assertIn("offen", out)
        code, out = self.pruefe(datetime(2026, 12, 7, 9, 5, tzinfo=BERLIN))
        self.assertEqual(code, 1)
        self.assertIn("FEHLT (überfällig): 04.12. Geldkurs, Basiswert, DAX", out)


class RouterYahoo(RouterSap):
    """Wie RouterSap; Yahoo kennt den DAX (yahoo_dax: {Datum: Schluss}), Vontobel-DAX optional gesperrt."""

    def __init__(self, yahoo_dax=None, **kw):
        super().__init__(**kw)
        self.yahoo_dax = yahoo_dax

    def yahoo(self, url):
        if self.yahoo_dax is None or "%5EGDAXI" not in url:
            return super().yahoo(url)
        tage = sorted(self.yahoo_dax)
        zeiten = [int(datetime.fromisoformat(d + "T09:00:00+01:00").timestamp()) for d in tage]
        return json.dumps({"chart": {"result": [{"meta": {"symbol": "^GDAXI", "currency": "EUR"}, "timestamp": zeiten,
                                                  "indicators": {"quote": [{"close": [self.yahoo_dax[d] for d in tage]}]}}],
                                     "error": None}}).encode("utf-8")


class TestNachholenImLauf(MitConfig):
    LUECKEN = True
    ZERTIFIKATE = [Z]
    SPAETER = datetime(2026, 12, 4, 19, 30, tzinfo=BERLIN)      # 50 Minuten nach ABEND: noch Pause
    NOCH_SPAETER = datetime(2026, 12, 4, 19, 45, tzinfo=BERLIN)   # über eine Stunde nach ABEND

    def setUp(self):
        super().setUp()
        self.assertEqual(self.lauf(RouterSap(), jetzt=ABEND), 0, self.out)
        self.kurse = self.pfad("daten", VONTOBEL_ISIN, "kurse.csv")
        self.rows = speicher.lies_kurse(self.kurse)
        self.assertEqual(luecken.finde(Z, self.rows, ABEND), {}, self.out)
        self.dax_25 = self.rows["2026-11-25"]["dax"]
        speicher.schreibe_kurse(self.kurse, {**self.rows, "2026-11-25": {**self.rows["2026-11-25"], "dax": None}})

    def test_luecke_holt_der_naechste_lauf_nach_erledigt_aber_hoechstens_stuendlich(self):
        r = RouterSap()
        self.assertEqual(self.lauf(r, jetzt=self.SPAETER), 0, self.out)
        self.assertEqual(r.urls, [])                                   # Pause seit dem letzten Versuch
        meta_vorher = self.pfad("daten", VONTOBEL_ISIN, "meta.json").read_bytes()
        r = RouterSap()
        self.assertEqual(self.lauf(r, jetzt=self.NOCH_SPAETER), 0, self.out)
        self.assertTrue(r.urls)
        self.assertEqual(speicher.lies_kurse(self.kurse)["2026-11-25"]["dax"], self.dax_25)   # von Vontobel zurück
        self.assertEqual(speicher.lies_kurse(self.kurse), self.rows)                         # sonst nichts geändert
        self.assertEqual(self.pfad("daten", VONTOBEL_ISIN, "meta.json").read_bytes(), meta_vorher)
        st = self.status(VONTOBEL_ISIN)
        self.assertTrue(st["ok"])
        self.assertIn("Lücken nachgeholt: 25.11. DAX", st["meldung"])

    def test_yahoo_springt_ein_wenn_vontobel_den_dax_nicht_liefert(self):
        r = RouterYahoo(yahoo_dax={"2026-11-24": 25021.0, "2026-11-25": 24751.1, "2026-11-26": 25234.0},
                        fehler={"/charts/underlyings/64/": 429})
        self.assertEqual(self.lauf(r, jetzt=self.NOCH_SPAETER), 0, self.out)
        self.assertTrue(any("finance.yahoo.com" in u for u in r.urls))
        rows = speicher.lies_kurse(self.kurse)
        self.assertEqual(rows["2026-11-25"]["dax"], 24751.1)
        self.assertEqual(rows["2026-11-24"]["dax"], self.rows["2026-11-24"]["dax"])   # Vorhandenes bleibt
        self.assertTrue(self.status(VONTOBEL_ISIN)["ok"])

    def test_yahoo_reihe_die_nicht_passt_wird_nicht_uebernommen(self):
        r = RouterYahoo(yahoo_dax={"2026-11-24": 2502.1, "2026-11-25": 2475.1, "2026-11-26": 2523.4},
                        fehler={"/charts/underlyings/64/": 429})
        self.assertEqual(self.lauf(r, jetzt=self.NOCH_SPAETER), 1, self.out)
        self.assertIsNone(speicher.lies_kurse(self.kurse)["2026-11-25"]["dax"])

    def test_bleibt_die_luecke_wird_der_lauf_rot_und_meldet_sie(self):
        r = RouterSap(fehler={"/charts/underlyings/64/": 429})        # Yahoo: 404 (Router)
        self.assertEqual(self.lauf(r, jetzt=self.NOCH_SPAETER), 1, self.out)
        st = self.status(VONTOBEL_ISIN)
        self.assertFalse(st["ok"])
        self.assertIn("Es fehlen Kurse: 25.11. DAX", st["meldung"])
        self.assertIn("::warning::DE000VY26180: Es fehlen Kurse: 25.11. DAX", self.out)
        self.assertEqual(speicher.lies_kurse(self.kurse)["2026-12-04"], self.rows["2026-12-04"])   # nichts verloren

    def test_nachtrag_fuellt_die_luecke_ohne_netz(self):
        nachtrag._schreibe(self.pfad("daten", VONTOBEL_ISIN, nachtrag.DATEI), [
            {"datum": "2026-11-25", "feld": "dax", "wert": 24750.0, "quelle": "Test", "eingetragen": "x"},
            {"datum": "2026-11-24", "feld": "dax", "wert": 1.0, "quelle": "Test", "eingetragen": "x"}])
        r = RouterSap()
        self.assertEqual(self.lauf(r, ["--neu-bauen"], jetzt=self.SPAETER), 0, self.out)
        self.assertEqual(r.urls, [])
        rows = speicher.lies_kurse(self.kurse)
        self.assertEqual(rows["2026-11-25"]["dax"], 24750.0)
        self.assertEqual(rows["2026-11-24"]["dax"], self.rows["2026-11-24"]["dax"])   # Nachtrag überschreibt nie


class TestErsatzFehlerKostetNichts(MitConfig):
    LUECKEN = True
    ZERTIFIKATE = [Z]

    def test_fehler_in_den_ersatzquellen_speichert_trotzdem_den_abruf(self):
        with mock.patch.object(lauf, "ersatz_fuellen", side_effect=RuntimeError("kaputt")):
            self.assertEqual(self.lauf(RouterSap(), jetzt=ABEND), 0, self.out)
        self.assertIn("Ersatzquellen für Lücken übersprungen (RuntimeError)", self.out)
        self.assertEqual(luecken.finde(Z, speicher.lies_kurse(self.pfad("daten", VONTOBEL_ISIN, "kurse.csv")), ABEND),
                         {})


class TestNachLaufende(MitConfig):
    LUECKEN = True
    ZERTIFIKATE = [{**Z, "wochen": 1}]                               # Ende 29.11.2026

    def test_nach_dem_ende_nur_die_luecken_im_lauf(self):
        kurse = self.pfad("daten", VONTOBEL_ISIN, "kurse.csv")
        rows = voll("2026-11-23", "2026-11-27")
        rows["2026-11-25"]["dax"] = None
        speicher.schreibe_kurse(kurse, rows)
        r = RouterSap()
        self.assertEqual(self.lauf(r, jetzt=ABEND), 0, self.out)
        neu = speicher.lies_kurse(kurse)
        self.assertEqual(sorted(neu), sorted(rows))                   # keine Tage nach dem Ende dazu
        self.assertGreater(neu["2026-11-25"]["dax"], 20000)
        self.assertEqual(neu["2026-11-24"], rows["2026-11-24"])
        r2 = RouterSap()
        self.lauf(r2, jetzt=ABEND + timedelta(hours=2))
        self.assertEqual(r2.urls, [])                                 # ohne Lücke nach dem Ende keine Abrufe


if __name__ == "__main__":
    unittest.main()
