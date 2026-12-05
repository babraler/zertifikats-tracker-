"""Tests für jpmorgan.py: Hinweis-Cookie, Kennung und Brief aus der Produktseite, Tages- und Minutenreihe.

Testdaten vom 05.12.2026 (www.jpmorgan-zertifikate.de, DE000JE3NTM6): jpmorgan_produkt.html ist ein Auszug der
Produktseite nach bestätigtem Hinweis, jpmorgan_jahr.json die Jahresreihe (chartPeriod=OneYear),
jpmorgan_intraday.json die Minutenwerte vom 04.12.2026 (chartPeriod=Intraday, nur das Zertifikat).
"""
import io
import json
import unittest
import urllib.error
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from tracker import jpmorgan, onvista

DATEN = Path(__file__).parent / "testdaten"
JPM = "DE000JE3NTM6"
KENNUNG = "1,DE000JE3NTM6,1,814"
BERLIN = ZoneInfo("Europe/Berlin")
ABEND = datetime(2026, 12, 4, 18, 40, tzinfo=BERLIN)
PRODUKT = {"isin": JPM, "emittent": "J.P. Morgan", "cap": 142.5, "bezug": 1.0}


def lade_json(name):
    return json.loads((DATEN / name).read_text(encoding="utf-8"))


def intraday_bis(zeit):
    """Minutenreihe bis einschließlich zeit (so sähe sie zu dieser Zeit aus)."""
    d = lade_json("jpmorgan_intraday.json")
    grenze = zeit.timestamp() * 1000
    d["instruments"][0]["data"] = [p for p in d["instruments"][0]["data"] if p[0] <= grenze]
    return json.dumps(d).encode("utf-8")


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
    """Produktseite (nur mit Hinweis-Cookie), Jahres- und Minutenreihe. fehler: {Adressteil: HTTP-Code}."""

    def __init__(self, intraday=None, fehler=None, seite=None, jahr=None):
        self.urls, self.cookies, self.agenten, self.fehler = [], [], [], fehler or {}
        self.intraday = intraday if intraday is not None else intraday_bis(ABEND)
        self.seite, self.jahr = seite, jahr

    def __call__(self, req, timeout=None):
        url = req.full_url
        self.urls.append(url)
        self.cookies.append(req.get_header("Cookie"))
        self.agenten.append(req.get_header("User-agent"))
        for teil, code in self.fehler.items():
            if teil in url:
                raise urllib.error.HTTPError(url, code, "x", {}, io.BytesIO(b""))
        if url.startswith(jpmorgan.SEITE_URL):
            if not (req.get_header("Cookie") or "").startswith("DisclaimedOn="):
                return FakeAntwort(b"<html><body>Disclaimer <a onclick=\"acceptDisclaimer();\">Einverstanden</a>")
            return FakeAntwort(self.seite or (DATEN / "jpmorgan_produkt.html").read_bytes())
        if url.startswith(jpmorgan.CHART_URL) and url.endswith("chartPeriod=Intraday"):
            return FakeAntwort(self.intraday)
        if url.startswith(jpmorgan.CHART_URL) and url.endswith("chartPeriod=OneYear"):
            return FakeAntwort(self.jahr or (DATEN / "jpmorgan_jahr.json").read_bytes())
        raise AssertionError("unerwartete Adresse " + url)


def lade(router, jetzt=ABEND, produkt=PRODUKT):
    return jpmorgan.lade(JPM, jetzt, produkt, oeffnen=router, schlafen=lambda s: None)


class TestSeite(unittest.TestCase):
    def test_kennung_und_brief(self):
        info = jpmorgan.parse_seite((DATEN / "jpmorgan_produkt.html").read_text(encoding="utf-8"), JPM)
        self.assertEqual(info["kennung"], KENNUNG)
        self.assertEqual(info["brief"], {"z_brief": 139.93, "datum": date(2026, 12, 4)})

    def test_ohne_bestaetigten_hinweis_oder_fremde_isin(self):
        with self.assertRaises(onvista.DatenFehler) as f:
            jpmorgan.parse_seite("<html>Disclaimer acceptDisclaimer();</html>", JPM)
        self.assertIn("Hinweis", str(f.exception))
        seite = (DATEN / "jpmorgan_produkt.html").read_text(encoding="utf-8")
        with self.assertRaises(onvista.DatenFehler):
            jpmorgan.parse_seite(seite, "DE000JE3NTM7")
        fremd = seite.replace(f"'{KENNUNG}'", "'1,DE000JE3NTM6,1,814&x=1'")
        with self.assertRaises(onvista.DatenFehler):
            jpmorgan.parse_seite(fremd, JPM)

    def test_brief_fehlt_oder_unlesbar(self):
        seite = (DATEN / "jpmorgan_produkt.html").read_text(encoding="utf-8")
        for kaputt in (seite.replace('data-field="ask"', 'data-field="x"'), seite.replace("139,930", "-"),
                       seite.replace("04.12.2026", "31.02.2026")):
            self.assertIsNone(jpmorgan.parse_seite(kaputt, JPM)["brief"])

    def test_deutsche_zahlen(self):
        self.assertEqual(jpmorgan._deutsch("1.234,560 "), 1234.56)
        self.assertIsNone(jpmorgan._deutsch("0,000"))
        self.assertIsNone(jpmorgan._deutsch("abc"))

    def test_hinweis_cookie_wie_die_seite(self):
        kopf = jpmorgan.hinweis_kopf(ABEND)
        self.assertEqual(kopf, {"Cookie": f"DisclaimedOn={int(ABEND.timestamp() * 1000) + 86_400_000}"})


class TestReihen(unittest.TestCase):
    def test_jahresreihe_ist_geldkurs_zum_handelsschluss(self):
        t = jpmorgan.tageskurse(jpmorgan.parse_chart(lade_json("jpmorgan_jahr.json"), KENNUNG))
        self.assertEqual(len(t), 139)
        self.assertEqual((t["2026-11-18"], t["2026-12-03"], t["2026-12-04"]), (139.36, 139.53, 139.63))

    def test_fremde_reihe_oder_kaputter_aufbau(self):
        d = lade_json("jpmorgan_jahr.json")
        with self.assertRaises(onvista.DatenFehler):
            jpmorgan.parse_chart(d, "1,DE000JE3NTM7,1,814")
        for kaputt in ({}, {"instruments": 5}, {"instruments": [{"identifier": KENNUNG, "data": 5}]}, []):
            with self.assertRaises(onvista.DatenFehler):
                jpmorgan.parse_chart(kaputt, KENNUNG)

    def test_ungueltige_punkte_fallen_weg(self):
        d = {"instruments": [{"identifier": KENNUNG, "data": [
            [1796403540000, 139.75], [True, 1.0], [1796403540000, "1"], [1796403540000, -1], [1e20, 1.0], 5, [1]]}]}
        self.assertEqual(jpmorgan.parse_chart(d, KENNUNG), [(datetime(2026, 12, 4, 17, 59, tzinfo=BERLIN), 139.75)])

    def test_geldkurs_vor_1730(self):
        punkte = jpmorgan.parse_chart(json.loads(intraday_bis(ABEND)), KENNUNG)
        self.assertEqual(jpmorgan.schlusstage(punkte, ABEND), {"2026-12-04": 139.75})
        mittag = datetime(2026, 12, 4, 12, 0, tzinfo=BERLIN)
        self.assertEqual(jpmorgan.schlusstage(punkte, mittag), {})                 # Werte aus der Zukunft
        bis_mittag = jpmorgan.parse_chart(json.loads(intraday_bis(mittag)), KENNUNG)
        self.assertEqual(jpmorgan.schlusstage(bis_mittag, mittag), {})             # noch kein Wert ab 17:30
        samstag = datetime(2026, 12, 5, 12, 38, tzinfo=BERLIN)
        self.assertEqual(jpmorgan.schlusstage(punkte, samstag), {"2026-12-04": 139.75})


class TestLade(unittest.TestCase):
    def test_abend_drei_anfragen_historie_bis_gestern_und_schluss_von_heute(self):
        r = Router()
        erg = lade(r)
        self.assertEqual(len(r.urls), 3)
        self.assertTrue(all(u.startswith("https://www.jpmorgan-zertifikate.de/") for u in r.urls))
        self.assertEqual(erg["schluss"], {"2026-12-04": 139.75})
        self.assertEqual((min(erg["historie"]), max(erg["historie"])), ("2026-05-26", "2026-12-03"))
        self.assertEqual(erg["brief"], {"z_brief": 139.93, "datum": date(2026, 12, 4)})

    def test_cookie_nur_fuer_die_produktseite_und_ehrlicher_agent(self):
        r = Router()
        lade(r)
        self.assertTrue(r.cookies[0].startswith("DisclaimedOn="))
        self.assertEqual(r.cookies[1:], [None, None])
        self.assertEqual(set(r.agenten), {onvista.USER_AGENT})

    def test_tagsueber_kein_schlusskurs(self):
        mittag = datetime(2026, 12, 4, 12, 0, tzinfo=BERLIN)
        r = Router(intraday=intraday_bis(mittag))
        self.assertEqual(lade(r, mittag)["schluss"], {})
        self.assertEqual(len(r.urls), 3)

    def test_samstag_holt_den_freitag_nach(self):
        # 05.12.2026 12:38: Die Minutenreihe zeigt noch den 04.12. (echte Zeitstempel), die Seite den Brief vom 04.12.
        r = Router(intraday=intraday_bis(datetime(2026, 12, 4, 23, 59, tzinfo=BERLIN)))
        erg = lade(r, datetime(2026, 12, 5, 12, 38, tzinfo=BERLIN))
        self.assertEqual(len(r.urls), 3)
        self.assertEqual(erg["schluss"], {"2026-12-04": 139.75})
        self.assertEqual(erg["brief"], {"z_brief": 139.93, "datum": date(2026, 12, 4)})
        self.assertEqual(max(erg["historie"]), "2026-12-04")          # Samstag: der Freitag ist schon Historie

    def test_reihe_passt_nicht_zum_cap(self):
        with self.assertRaises(onvista.DatenFehler):
            lade(Router(), produkt={**PRODUKT, "cap": 50.0})

    def test_leere_reihe_ist_ein_fehler(self):
        leer = json.dumps({"instruments": [{"identifier": KENNUNG, "data": []}]}).encode()
        with self.assertRaises(onvista.DatenFehler):
            lade(Router(jahr=leer))

    def test_sperre_bricht_sofort_ab(self):
        r = Router(fehler={"zertifikate-detail": 429})
        with self.assertRaises(onvista.GesperrtFehler):
            lade(r)
        self.assertEqual(len(r.urls), 1)


class TestQuellenwahl(unittest.TestCase):
    """quellen.lade_zertifikat: J.P.-Morgan-Zertifikate erst bei onvista, bei Ablehnung beim Emittenten."""

    META = {"produkt": {**PRODUKT, "basis_isin": "DE0007164600", "basis_art": "STOCK"}}

    def router(self, fehler=None):
        from tracker import test_quellen
        onvista_router, jpm_router = test_quellen.Router(fehler=fehler), Router(fehler=fehler)

        def oeffnen(req, timeout=None):
            ziel = jpm_router if req.full_url.startswith(jpmorgan.HOST) else onvista_router
            return ziel(req, timeout)
        oeffnen.urls = lambda: onvista_router.urls + jpm_router.urls
        return oeffnen

    def lade(self, oeffnen, jetzt=ABEND):
        from tracker import quellen
        s = quellen.Sitzung(datetime(2026, 8, 12).date(), jetzt, oeffnen=oeffnen, schlafen=lambda s: None)
        return quellen.lade_zertifikat(s, JPM, self.META, datetime(2026, 11, 1).date())

    def test_emittent_aus_meta(self):
        from tracker import quellen
        for e in ("J.P. Morgan", "JPMorgan Structured Products", "J. P. Morgan SE"):
            self.assertEqual(quellen.ersatzquelle({"produkt": {"emittent": e}}), quellen.JPMORGAN, e)
        self.assertEqual(quellen.ersatzquelle({"produkt": {"emittent": "UniCredit"}}), quellen.UNICREDIT)
        for meta in ({}, {"produkt": {"emittent": "Vontobel"}}, {"produkt": None}):
            self.assertIsNone(quellen.ersatzquelle(meta), meta)

    def test_onvista_liefert_dann_fragt_niemand_jpmorgan(self):
        r = self.router()
        z = self.lade(r)
        self.assertEqual(z["quelle"], "onvista.de")
        self.assertFalse(any(u.startswith(jpmorgan.HOST) for u in r.urls()))

    def test_onvista_sperrt_dann_kurse_von_jpmorgan(self):
        r = self.router(fehler={"/derivatives/": 429})
        z = self.lade(r)
        self.assertEqual(z["quelle"], "jpmorgan")
        self.assertEqual(z["schluss"], {"2026-12-04": 139.75})
        self.assertEqual(min(z["historie"]), "2026-11-02")                 # ab start
        self.assertEqual(z["brief"]["z_brief"], 139.93)
        self.assertIn("429", z["hinweis"])
        self.assertIn("J.P. Morgan", z["hinweis"])

    def test_beide_lehnen_ab_ein_fehler_mit_beiden_gruenden(self):
        r = self.router(fehler={"/derivatives/": 429, "zertifikate-detail": 503})
        with self.assertRaises(onvista.AbrufFehler) as k:
            self.lade(r)
        self.assertIn("onvista", str(k.exception))
        self.assertIn("J.P. Morgan", str(k.exception))


if __name__ == "__main__":
    unittest.main()
