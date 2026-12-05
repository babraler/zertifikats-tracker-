"""Tests für unicredit.py: Adressen aus der Produktseite, Tages- und Minutenreihe, Schutz vor falschem Datum.

Testdaten vom 05.12.2026 (www.onemarkets.de, DE000UN3TQH3): unicredit_produkt.html ist ein Auszug der Produktseite,
unicredit_tage.csv die Tagesreihe seit Ausgabe. unicredit_intraday.csv sind die Minutenwerte vom 04.12.2026;
der Dienst hatte sie am 05.12. mit seinem Datum beschriftet (2026-12-05T…), hier steht der echte Tag.
"""
import io
import unittest
import urllib.error
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from tracker import onvista, unicredit

DATEN = Path(__file__).parent / "testdaten"
UC = "DE000UN3TQH3"
BERLIN = ZoneInfo("Europe/Berlin")
ABEND = datetime(2026, 12, 4, 18, 40, tzinfo=BERLIN)
PRODUKT = {"isin": UC, "emittent": "UniCredit", "cap": 160.0, "bezug": 1.0}


def intraday_bis(zeit, datum="2026-12-04"):
    """Minutenreihe bis einschließlich zeit (so sähe sie zu dieser Zeit aus), mit Datum datum beschriftet."""
    teile = [z for z in (DATEN / "unicredit_intraday.csv").read_text(encoding="utf-8").split()
             if datetime.fromisoformat(z.split(";")[0]) <= zeit]
    return " ".join(teile).replace("2026-12-04T", f"{datum}T").encode("utf-8")


class FakeAntwort:
    def __init__(self, b):
        self.b = b

    def read(self, n=-1):
        return self.b

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class Router:
    """Liefert Produktseite, Tages- und Minutenreihe. intraday: Inhalt der Minutenreihe. fehler: {Teil: Code}."""

    def __init__(self, intraday=None, fehler=None, seite=None, tage=None):
        self.urls, self.fehler = [], fehler or {}
        self.intraday = intraday if intraday is not None else intraday_bis(ABEND)
        self.seite, self.tage = seite, tage

    def __call__(self, req, timeout=None):
        url = req.full_url
        self.urls.append(url)
        for teil, code in self.fehler.items():
            if teil in url:
                raise urllib.error.HTTPError(url, code, "x", {}, io.BytesIO(b""))
        if url.startswith(unicredit.SEITE_URL):
            return FakeAntwort(self.seite or (DATEN / "unicredit_produkt.html").read_bytes())
        if "intraday=true" in url:
            return FakeAntwort(self.intraday)
        if url.startswith(unicredit.HOST + unicredit.CSV_PFAD):
            return FakeAntwort(self.tage or (DATEN / "unicredit_tage.csv").read_bytes())
        raise AssertionError("unerwartete Adresse " + url)


def lade(router, jetzt=ABEND, produkt=PRODUKT):
    return unicredit.lade(UC, jetzt, produkt, oeffnen=router, schlafen=lambda s: None)


class TestSeite(unittest.TestCase):
    def test_adressen_der_kursreihen(self):
        tage, intraday = unicredit.parse_seite((DATEN / "unicredit_produkt.html").read_text(encoding="utf-8"), UC)
        self.assertTrue(tage.startswith("https://www.onemarkets.de/bin/onemarkets-relaunch/multi-chartdata.csv?"))
        self.assertIn("isin=DE000UN3TQH3", tage)
        self.assertIn("extras=160", tage)
        self.assertNotIn("intraday", tage)
        self.assertTrue(intraday.endswith("&intraday=true"))

    def test_fremde_isin_oder_fremder_host_wird_nicht_genommen(self):
        seite = (DATEN / "unicredit_produkt.html").read_text(encoding="utf-8")
        with self.assertRaises(onvista.DatenFehler):
            unicredit.parse_seite(seite, "DE000UN3THQ3")
        fremd = seite.replace('data-chart-src="/bin/', 'data-chart-src="https://boese.example/bin/')
        with self.assertRaises(onvista.DatenFehler):
            unicredit.parse_seite(fremd, UC)

    def test_seite_ohne_kursreihe(self):
        with self.assertRaises(onvista.DatenFehler):
            unicredit.parse_seite("<html><body>Wartung</body></html>", UC)


class TestReihen(unittest.TestCase):
    def test_tagesreihe_ist_geldkurs_zum_handelsschluss(self):
        t = unicredit.parse_tage((DATEN / "unicredit_tage.csv").read_bytes())
        self.assertEqual(len(t), 220)
        self.assertEqual((t["2026-01-27"], t["2026-11-27"], t["2026-12-03"]), (147.69, 156.47, 156.13))
        self.assertEqual(list(t)[-1], "2026-12-03")

    def test_ungueltiges_faellt_weg_und_gar_nichts_ist_ein_fehler(self):
        t = unicredit.parse_tage(b"03.12.2026;156.13;187.3;160 31.02.2026;1;1;160 04.12.2026;-1;;160 x;y 05.12.2026;nan;;")
        self.assertEqual(t, {"2026-12-03": 156.13})
        with self.assertRaises(onvista.DatenFehler):
            unicredit.parse_tage(b"<html>Fehler</html>")

    def test_minutenreihe(self):
        p = unicredit.parse_intraday((DATEN / "unicredit_intraday.csv").read_bytes())
        self.assertEqual(len(p), 642)
        self.assertEqual(p[0], (datetime(2026, 12, 4, 8, 30, tzinfo=BERLIN), 156.12))
        self.assertEqual(p[-1][0].hour, 21)
        self.assertEqual(unicredit.parse_intraday(b"2026-12-04T17:00:00;156.7;;160"), [])   # ohne Zone


class TestSchluss(unittest.TestCase):
    def punkte(self, zeit, datum="2026-12-04"):
        return unicredit.parse_intraday(intraday_bis(zeit, datum))

    def test_geldkurs_vor_1730_am_abend(self):
        self.assertEqual(unicredit.schluss_heute(self.punkte(ABEND), ABEND), {"2026-12-04": 156.76})

    def test_ohne_wert_ab_1730_ist_der_tag_nicht_abgeschlossen(self):
        zeit = datetime(2026, 12, 4, 17, 29, 30, tzinfo=BERLIN)
        punkte = self.punkte(zeit)
        self.assertEqual(unicredit.schluss_heute(punkte, ABEND), {})

    def test_werte_aus_der_zukunft_verraten_den_vortag_mit_heutigem_datum(self):
        # Ein Lauf um 18:40 bekommt Werte bis 21:59: Das ist der Vortag, nur mit heutigem Datum beschriftet.
        alles = unicredit.parse_intraday((DATEN / "unicredit_intraday.csv").read_bytes())
        self.assertEqual(unicredit.schluss_heute(alles, ABEND), {})
        self.assertEqual(unicredit.schluss_heute(alles, datetime(2026, 12, 4, 22, 30, tzinfo=BERLIN)),
                         {"2026-12-04": 156.76})

    def test_wochenende_und_vor_1730_nichts(self):
        samstag = datetime(2026, 12, 5, 18, 40, tzinfo=BERLIN)
        self.assertEqual(unicredit.schluss_heute(self.punkte(samstag, "2026-12-05"), samstag), {})
        mittag = datetime(2026, 12, 4, 12, 0, tzinfo=BERLIN)
        self.assertEqual(unicredit.schluss_heute(self.punkte(mittag), mittag), {})


class TestLade(unittest.TestCase):
    def test_abend_drei_anfragen_historie_bis_gestern_und_schluss_von_heute(self):
        r = Router()
        erg = lade(r)
        self.assertEqual(len(r.urls), 3)
        self.assertTrue(all(u.startswith("https://www.onemarkets.de/") for u in r.urls))
        self.assertEqual(erg["schluss"], {"2026-12-04": 156.76})
        self.assertEqual(list(erg["historie"])[-1], "2026-12-03")

    def test_tagsueber_und_am_wochenende_ohne_minutenreihe(self):
        for jetzt in (datetime(2026, 12, 4, 12, 0, tzinfo=BERLIN), datetime(2026, 12, 5, 18, 40, tzinfo=BERLIN)):
            r = Router()
            erg = lade(r, jetzt)
            self.assertEqual(len(r.urls), 2)
            self.assertEqual(erg["schluss"], {})
        # Samstag: der 04.12. wäre schon gestern, steht aber noch nicht in der Tagesreihe
        self.assertNotIn("2026-12-04", erg["historie"])

    def test_tage_ab_heute_zaehlen_nicht(self):
        tage = b"03.12.2026;156.13;187.3;160 04.12.2026;156.47;191.0;160"
        erg = lade(Router(tage=tage), datetime(2026, 12, 4, 12, 0, tzinfo=BERLIN))
        self.assertEqual(erg["historie"], {"2026-12-03": 156.13})

    def test_reihe_passt_nicht_zum_cap(self):
        with self.assertRaises(onvista.DatenFehler):
            lade(Router(), produkt={**PRODUKT, "cap": 50.0})

    def test_sperre_bricht_sofort_ab(self):
        r = Router(fehler={"productpage": 429})
        with self.assertRaises(onvista.GesperrtFehler):
            lade(r)
        self.assertEqual(len(r.urls), 1)


class TestQuellenwahl(unittest.TestCase):
    """quellen.lade_zertifikat: UniCredit-Zertifikate erst bei onvista, bei Ablehnung beim Emittenten."""

    META = {"produkt": {**PRODUKT, "basis_isin": "DE0007164600", "basis_art": "STOCK"}}

    def router(self, fehler=None):
        from tracker import test_quellen
        onvista_router, uc_router = test_quellen.Router(fehler=fehler), Router(fehler=fehler)

        def oeffnen(req, timeout=None):
            ziel = uc_router if req.full_url.startswith(unicredit.HOST) else onvista_router
            return ziel(req, timeout)
        oeffnen.urls = lambda: onvista_router.urls + uc_router.urls
        return oeffnen

    def lade(self, oeffnen, jetzt=ABEND):
        from tracker import quellen
        s = quellen.Sitzung(datetime(2026, 8, 12).date(), jetzt, oeffnen=oeffnen, schlafen=lambda s: None)
        return quellen.lade_zertifikat(s, UC, self.META, datetime(2026, 11, 1).date())

    def test_emittent_aus_meta(self):
        from tracker import quellen
        self.assertTrue(quellen.bei_unicredit(self.META))
        self.assertTrue(quellen.bei_unicredit({"produkt": {"emittent": "UniCredit Bank GmbH"}}))
        self.assertFalse(quellen.bei_unicredit({"produkt": {"emittent": "J.P. Morgan"}}))
        self.assertFalse(quellen.bei_unicredit({}))

    def test_onvista_liefert_dann_fragt_niemand_unicredit(self):
        r = self.router()
        z = self.lade(r)
        self.assertEqual(z["quelle"], "onvista.de")
        self.assertFalse(any(u.startswith(unicredit.HOST) for u in r.urls()))

    def test_onvista_sperrt_dann_kurse_von_unicredit(self):
        r = self.router(fehler={"/derivatives/": 429})
        z = self.lade(r)
        self.assertEqual(z["quelle"], "unicredit")
        self.assertEqual(z["schluss"], {"2026-12-04": 156.76})
        self.assertEqual(min(z["historie"]), "2026-11-02")                 # ab start (01.11. war ein Sonntag)
        self.assertEqual(z["produkt"]["cap"], 160.0)
        self.assertIn("429", z["hinweis"])
        self.assertIn("UniCredit", z["hinweis"])

    def test_beide_lehnen_ab_ein_fehler_mit_beiden_gruenden(self):
        r = self.router(fehler={"/derivatives/": 429, "productpage": 503})
        with self.assertRaises(onvista.AbrufFehler) as k:
            self.lade(r)
        self.assertIn("onvista", str(k.exception))
        self.assertIn("UniCredit", str(k.exception))


if __name__ == "__main__":
    unittest.main()
