"""Tests für gettex.py: Dateiadressen, letzter Handelstag, Suche im Datenstrom, Fehler und Rückwärtssuche.

Zeilenformat wie in pretrade.20261208.16.15.mund.csv.gz (gettex, 08.12.2026):
DE000UN3TQH3,16:04:11.797562,EUR,156.85,15000,156.87,15000
"""
import gzip
import io
import unittest
import urllib.error
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

from tracker import gettex, onvista

UC = "DE000UN3TQH3"
BERLIN = ZoneInfo("Europe/Berlin")
UTC = timezone.utc
FREITAG = date(2026, 12, 4)
ABEND = datetime(2026, 12, 4, 18, 40, tzinfo=BERLIN)
PRODUKT = {"isin": UC, "emittent": "UniCredit", "cap": 160.0, "bezug": 1.0}


def datei(*zeilen):
    return gzip.compress(("\n".join(zeilen) + "\n").encode("ascii"))


class BytesAntwort(io.BytesIO):
    """Antwort wie von urlopen: lesbar in Teilen, als Kontextmanager."""


class Router:
    """Liefert gettex-Dateien nach Namen; unbekannte Dateien: 404. fehler: [Code, …] für die nächsten Abrufe."""

    def __init__(self, dateien=None, fehler=None):
        self.dateien, self.fehler, self.urls = dateien or {}, list(fehler or []), []

    def __call__(self, req, timeout=None):
        url = req.full_url
        self.urls.append(url)
        assert req.get_header("User-agent") == onvista.USER_AGENT
        if self.fehler:
            raise urllib.error.HTTPError(url, self.fehler.pop(0), "x", {}, io.BytesIO(b""))
        name = url.rsplit("/", 1)[-1]
        if name not in self.dateien:
            raise urllib.error.HTTPError(url, 404, "x", {}, io.BytesIO(b""))
        return BytesAntwort(self.dateien[name])


def kw(router):
    return {"oeffnen": router, "schlafen": lambda s: None}


class TestAdressenUndTage(unittest.TestCase):
    def test_datei_url_winter_und_sommer(self):
        self.assertEqual(gettex.datei_url(gettex.schluss_utc(FREITAG)),
                         "https://erdk.bayerische-boerse.de:8000/delayed-data/MUNC-MUND/pretrade/"
                         "pretrade.20261204.16.30.mund.csv.gz")
        self.assertEqual(gettex.schluss_utc(date(2026, 7, 1)), datetime(2026, 7, 1, 15, 30, tzinfo=UTC))
        with self.assertRaises(ValueError):
            gettex.datei_url(datetime(2026, 12, 4, 16, 31, tzinfo=UTC))

    def test_letzter_tag(self):
        t = gettex.letzter_tag
        self.assertEqual(t(ABEND), FREITAG)
        self.assertEqual(t(datetime(2026, 12, 4, 17, 40, tzinfo=BERLIN)), date(2026, 12, 3))   # noch nicht veröffentlicht
        self.assertEqual(t(datetime(2026, 12, 4, 17, 50, tzinfo=BERLIN)), FREITAG)
        self.assertEqual(t(datetime(2026, 12, 5, 12, 0, tzinfo=BERLIN)), FREITAG)              # Samstag
        self.assertEqual(t(datetime(2026, 12, 7, 8, 0, tzinfo=BERLIN)), FREITAG)               # Montagmorgen
        self.assertEqual(t(datetime(2026, 12, 27, 12, 0, tzinfo=BERLIN)), date(2026, 12, 23))  # 24.–26.12. frei


class TestSuche(unittest.TestCase):
    INHALT = (b"DE000UN3TQH3,16:15:00.000376,EUR,156.80,15000,156.82,15000\n"
              b"DE000XX3TQH3,16:20:00.000000,EUR,1.00,1,1.10,1\n"
              b"DE000UN3TQH3,16:20:10.5,USD,170.00,1,170.02,1\n"
              b"DE000UN3TQH3,16:29:59.649363,EUR,156.85,15000,156.87,15000\n"
              b"DE000UN3TQH3,kaputt,EUR,1,1,1,1\n"
              b"DE0007164600,16:29:59.9,EUR,190.86,700,190.92,700\n"
              b"DE000UN3TQH3,16:30:00.000100,EUR,157.00,15000,157.02,15000")   # ab 17:30 Berlin, letzte ohne \n

    def finde(self, groesse, bis=None):
        bloecke = [self.INHALT[i:i + groesse] for i in range(0, len(self.INHALT), groesse)]
        return gettex.suche(bloecke, UC, FREITAG, bis or gettex.schluss_utc(FREITAG))

    def test_letzter_quote_vor_1730_auch_bei_geteilten_zeilen(self):
        erwartet = (datetime(2026, 12, 4, 16, 29, 59, 649363, tzinfo=UTC), 156.85, 156.87)
        for groesse in (1, 7, 50, 10_000):
            with self.subTest(groesse=groesse):
                self.assertEqual(self.finde(groesse), erwartet)

    def test_letzte_zeile_ohne_zeilenende_zaehlt_vor_der_grenze(self):
        bis = datetime(2026, 12, 4, 16, 31, tzinfo=UTC)
        self.assertEqual(self.finde(9, bis)[1:], (157.0, 157.02))

    def test_isin_fehlt(self):
        self.assertIsNone(gettex.suche([b"DE0007164600,16:29:59.9,EUR,190.86,700,190.92,700\n"], UC, FREITAG,
                                       gettex.schluss_utc(FREITAG)))


class TestAbruf(unittest.TestCase):
    D1630 = "pretrade.20261204.16.30.mund.csv.gz"
    D1615 = "pretrade.20261204.16.15.mund.csv.gz"

    def test_sucht_rueckwaerts_bis_zum_letzten_quote(self):
        # Wie am 08.12.2026: von 16:15 bis 16:30 UTC kein Quote, der letzte um 16:04
        r = Router({self.D1630: datei("DE0007164600,16:29:59.9,EUR,190.86,700,190.92,700"),
                    self.D1615: datei("DE000UN3TQH3,16:04:11.797562,EUR,156.85,15000,156.87,15000")})
        erg = gettex.lade(UC, ABEND, PRODUKT, **kw(r))
        self.assertEqual(erg, {"historie": {}, "schluss": {"2026-12-04": 156.85},
                               "brief": {"z_brief": 156.87, "datum": FREITAG}})
        self.assertEqual([u.rsplit("/", 1)[-1] for u in r.urls], [self.D1630, self.D1615])

    def test_kein_quote_in_einer_stunde(self):
        r = Router({self.D1630: datei("DE0007164600,16:29:59.9,EUR,190.86,700,190.92,700")})
        with self.assertRaises(onvista.DatenFehler):
            gettex.schlusskurs(UC, FREITAG, **kw(r))
        self.assertEqual(len(r.urls), 2)          # 16.15 fehlt (404): Abbruch statt weiterer Downloads

    def test_alle_dateien_ohne_quote(self):
        leer = datei("DE0007164600,16:00:00.0,EUR,190.86,700,190.92,700")
        namen = [f"pretrade.20261204.{z}.mund.csv.gz" for z in ("16.30", "16.15", "16.00", "15.45")]
        r = Router(dict.fromkeys(namen, leer))
        with self.assertRaisesRegex(onvista.DatenFehler, "keinen Quote"):
            gettex.schlusskurs(UC, FREITAG, **kw(r))
        self.assertEqual([u.rsplit("/", 1)[-1] for u in r.urls], namen)

    def test_sperre_ohne_wiederholung(self):
        r = Router(fehler=[429])
        with self.assertRaises(onvista.GesperrtFehler):
            gettex.lade(UC, ABEND, PRODUKT, **kw(r))
        self.assertEqual(len(r.urls), 1)

    def test_serverfehler_wird_wiederholt(self):
        r = Router({self.D1630: datei("DE000UN3TQH3,16:29:00.0,EUR,156.80,1,156.82,1")}, fehler=[502, 503])
        self.assertEqual(gettex.lade(UC, ABEND, PRODUKT, **kw(r))["schluss"], {"2026-12-04": 156.8})
        self.assertEqual(len(r.urls), 3)

    def test_kaputte_datei_ist_ein_fehler(self):
        r = Router({self.D1630: b"kein gzip"})
        with self.assertRaises(onvista.AbrufFehler):
            gettex.lade(UC, ABEND, PRODUKT, **kw(r))

    def test_quote_passt_nicht_zum_cap(self):
        r = Router({self.D1630: datei("DE000UN3TQH3,16:29:00.0,EUR,400.0,1,400.5,1")})
        with self.assertRaisesRegex(onvista.DatenFehler, "Cap"):
            gettex.lade(UC, ABEND, PRODUKT, **kw(r))

    def test_ohne_brief(self):
        r = Router({self.D1630: datei("DE000UN3TQH3,16:29:00.0,EUR,156.80,1,0,0")})
        self.assertIsNone(gettex.lade(UC, ABEND, PRODUKT, **kw(r))["brief"])


if __name__ == "__main__":
    unittest.main()
