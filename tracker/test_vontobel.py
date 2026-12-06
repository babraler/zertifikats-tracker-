"""Tests für tracker/vontobel.py (echte Antworten vom 04.12.2026 als Testdaten, Netz gemockt)."""
import io
import json
import unittest
import urllib.error
from datetime import datetime, time
from pathlib import Path
from zoneinfo import ZoneInfo

from tracker import onvista, vontobel

BERLIN = ZoneInfo("Europe/Berlin")
DATEN = Path(__file__).parent / "testdaten"
ISIN = "DE000VY26180"
ABEND = datetime(2026, 12, 4, 18, 40, tzinfo=BERLIN)
MORGEN = datetime(2026, 12, 4, 10, 0, tzinfo=BERLIN)


def lade(name):
    return json.loads((DATEN / name).read_text(encoding="utf-8"))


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
    def __init__(self, preis=None, fehler=None):
        self.urls, self.fehler = [], fehler or {}
        self.preis = (DATEN / "vontobel_preis.json").read_bytes() if preis is None else preis

    def __call__(self, req, timeout=None):
        url = req.full_url
        self.urls.append(url)
        for teil, code in self.fehler.items():
            if teil in url:
                raise urllib.error.HTTPError(url, code, "x", {}, io.BytesIO(b""))
        if "/prices/" in url:
            return FakeAntwort(self.preis)
        if "/charts/underlyings/" in url:
            teil = "tage" if url.endswith(f"/detail/{vontobel.BEREICH_TAGE}?c=de-de") else "intraday"
            return FakeAntwort((DATEN / f"vontobel_dax_{teil}.json").read_bytes())
        if f"/detail/{vontobel.BEREICH_TAGE}" in url:
            return FakeAntwort((DATEN / "vontobel_tage.json").read_bytes())
        if f"/detail/{vontobel.BEREICH_INTRADAY}" in url:
            return FakeAntwort((DATEN / "vontobel_intraday.json").read_bytes())
        if "/de-de/produkte/" in url:
            return FakeAntwort((DATEN / "vontobel_produkt.html").read_bytes())
        raise AssertionError("unerwartete Adresse " + url)


def kw(router):
    return {"oeffnen": router, "schlafen": lambda s: None}


class TestAdressen(unittest.TestCase):
    def test_adressen(self):
        self.assertEqual(vontobel.preis_url(ISIN), "https://markets.vontobel.com/api/v1/prices/DE000VY26180/latest?c=de-de")
        self.assertEqual(vontobel.chart_url(ISIN, 4),
                         "https://markets.vontobel.com/api/v1/charts/products/DE000VY26180/detail/4?c=de-de")
        self.assertTrue(vontobel.seite_url(ISIN).endswith("/de-de/produkte/anlage/discount-zertifikate/DE000VY26180"))
        self.assertEqual(vontobel.basiswert_url(64, 1),
                         "https://markets.vontobel.com/api/v1/charts/underlyings/64/detail/1?c=de-de")

    def test_ungueltige_isin_wird_abgelehnt(self):
        for kaputt in ("../x", "DE000VY2618", "de000vy26180", "DE000VY26180?x=1", None):
            with self.assertRaises(ValueError):
                vontobel.preis_url(kaputt)


class TestPreis(unittest.TestCase):
    def test_echte_antwort(self):
        p = vontobel.parse_preis(lade("vontobel_preis.json"))
        self.assertEqual((p["z_geld"], p["z_brief"]), (146.75, 147.04))
        self.assertEqual(p["zeit"].astimezone(BERLIN).strftime("%d.%m.%Y %H:%M"), "04.12.2026 17:36")

    def test_kaputte_antworten(self):
        for d in ([], {"bid": "x", "latestTimestamp": "2026-12-04T16:36:00+00:00"}, {"bid": 1.0},
                  {"bid": 0, "latestTimestamp": "2026-12-04T16:36:00+00:00"}, {"bid": 1.0, "latestTimestamp": "gestern"}):
            with self.assertRaises(onvista.DatenFehler, msg=d):
                vontobel.parse_preis(d)

    def test_brief_darf_fehlen(self):
        p = vontobel.parse_preis({"bid": 10.5, "ask": 0, "latestTimestamp": "2026-12-04T16:36:00+00:00"})
        self.assertIsNone(p["z_brief"])

    def test_kein_vontobel_produkt_gibt_none(self):
        r = Router(preis=b"")      # Vontobel antwortet mit 204 und leerem Inhalt
        self.assertIsNone(vontobel.lade_preis("DE000UN3TQH3", **kw(r)))
        self.assertEqual(len(r.urls), 1)

    def test_sperre_wird_gemeldet(self):
        with self.assertRaises(onvista.GesperrtFehler):
            vontobel.lade_preis(ISIN, **kw(Router(fehler={"/prices/": 429})))


class TestTageskurse(unittest.TestCase):
    def test_nur_die_reihe_des_zertifikats_nach_utc_datum(self):
        t = vontobel.parse_tage(lade("vontobel_tage.json"), ISIN)
        self.assertEqual(t["2026-12-03"], 146.27)     # = previousClose 03.12. 17:29:55 Berlin
        self.assertEqual(t["2026-11-30"], 146.38)
        self.assertEqual(len(t), 30)
        self.assertNotIn(190.72, t.values())          # Reihe des Basiswerts (SAP) bleibt draußen
        self.assertEqual(list(t), sorted(t))

    def test_fremde_isin_ist_ein_datenfehler(self):
        with self.assertRaises(onvista.DatenFehler):
            vontobel.parse_tage(lade("vontobel_tage.json"), "DE000VY25L94")

    def test_ungueltige_punkte_fallen_weg(self):
        d = {"payload": {"series": [{"priceIdentifier": ISIN, "isProduct": True, "points": [
            {"timestamp": 1796256000000, "bid": 146.27}, {"timestamp": "x", "bid": 1.0},
            {"timestamp": 1796169600000, "bid": -1}, {"timestamp": 1796083200000}]}]}}
        self.assertEqual(vontobel.parse_tage(d, ISIN), {"2026-12-03": 146.27})

    def test_kaputter_aufbau(self):
        for d in ({}, {"payload": None}, {"payload": {"series": "x"}}, []):
            with self.assertRaises(onvista.DatenFehler, msg=d):
                vontobel.parse_tage(d, ISIN)


class TestBasiswert(unittest.TestCase):
    def test_basiswert_zum_selben_zeitpunkt_wie_der_geldkurs(self):
        # 03.12.2026: Vontobel-Tageswert SAP 186,29 = Balken 17:25 (Xetra-Schluss laut onvista 186,02)
        self.assertEqual(vontobel.parse_basis_tage(lade("vontobel_tage.json"), ISIN)["2026-12-03"], 186.29)
        punkte = vontobel.parse_basis_intraday(lade("vontobel_intraday.json"), ISIN)
        self.assertEqual(vontobel.schlusskurse(punkte)["2026-12-03"], 186.29)

    def test_ohne_eindeutige_basiswertreihe_kein_basiswert(self):
        d = lade("vontobel_tage.json")
        andere = [s for s in d["payload"]["series"] if not s["isProduct"]][0]
        d["payload"]["series"].append(dict(andere, priceIdentifier="83"))
        self.assertEqual(vontobel.parse_basis_tage(d, ISIN), {})
        d["payload"]["series"] = [s for s in d["payload"]["series"] if s["isProduct"]]
        self.assertEqual(vontobel.parse_basis_tage(d, ISIN), {})
        self.assertEqual(vontobel.parse_tage(d, ISIN)["2026-12-03"], 146.27)

    def test_isproduct_muss_ein_wahrheitswert_sein(self):
        d = lade("vontobel_tage.json")
        for s in d["payload"]["series"]:
            if not s["isProduct"]:
                s["isProduct"] = "false"                 # Text statt Wahrheitswert: weder Zertifikat noch Basiswert
        self.assertEqual(vontobel.parse_basis_tage(d, ISIN), {})

    def test_basiswert_heute_auch_ohne_eigenen_balken_ab_1730(self):
        # Zertifikat hat den Balken ab 17:30, die Basiswertreihe endet vorher: Basiswert zählt trotzdem
        d = lade("vontobel_intraday.json")
        ab_1730 = datetime(2026, 12, 4, 17, 30, tzinfo=BERLIN).timestamp() * 1000
        for s in d["payload"]["series"]:
            if s["isProduct"]:
                s["points"].append({"timestamp": ab_1730, "bid": 146.8})
            else:
                s["points"] = [p for p in s["points"] if p["timestamp"] < ab_1730]
        r = Router()
        r.__class__ = type("R", (Router,), {"__call__": lambda self, req, timeout=None: FakeAntwort(
            json.dumps(d).encode()) if "/detail/1" in req.full_url else Router.__call__(self, req, timeout)})
        v = vontobel.lade(ISIN, ABEND, **kw(r))
        self.assertIn("2026-12-04", v["kurse"])
        self.assertIn("2026-12-04", v["basis"])

    def test_lade_liefert_den_basiswert_mit(self):
        d = vontobel.lade(ISIN, ABEND, **kw(Router()))
        self.assertEqual(d["basis"]["2026-12-03"], 186.29)
        self.assertLessEqual(max(d["basis"]), "2026-12-04")          # nie nach heute


class TestDax(unittest.TestCase):
    """DAX bei Vontobel (Testdaten vom 05.12.2026, 00:30): Tageswert = Balken 17:25 wie bei den Zertifikaten."""

    def test_nach_schluss_kommt_heute_aus_den_balken(self):
        d = vontobel.lade_dax(ABEND, **kw(Router()))
        self.assertEqual((d["kurse"]["2026-12-03"], d["kurse"]["2026-12-04"]), (25826.61, 25919.73))
        self.assertEqual(d["tag"], "2026-12-04")

    def test_vor_schluss_kein_wert_von_heute_aber_handelstag_erkennbar(self):
        r = Router()
        d = vontobel.lade_dax(MORGEN, **kw(r))
        self.assertNotIn("2026-12-04", d["kurse"])
        self.assertEqual(d["tag"], "2026-12-04")
        self.assertEqual(len(r.urls), 1)                            # ohne 5-Minuten-Balken

    def test_am_wochenende_ist_der_freitag_der_letzte_tag(self):
        d = vontobel.lade_dax(datetime(2026, 12, 5, 0, 30, tzinfo=BERLIN), **kw(Router()))
        self.assertEqual((max(d["kurse"]), d["tag"]), ("2026-12-04", "2026-12-04"))
        self.assertGreater(len(d["kurse"]), 200)                    # ein Jahr Tageswerte

    def test_falsche_reihe_oder_unplausible_werte_sind_fehler(self):
        tage = lade("vontobel_dax_tage.json")
        tage["payload"]["series"][0]["priceIdentifier"] = "82"
        with self.assertRaises(onvista.DatenFehler):
            vontobel._reihe(tage, vontobel.DAX_KENNUNG)
        tage = lade("vontobel_dax_tage.json")
        tage["payload"]["series"][0]["points"][1]["close"] = 189.17   # Aktienkurs statt Index (03.12.)
        r = Router()
        r.__class__ = type("R", (Router,), {"__call__": lambda self, req, timeout=None: FakeAntwort(
            json.dumps(tage).encode())})
        with self.assertRaises(onvista.DatenFehler):
            vontobel.lade_dax(MORGEN, **kw(r))

    def test_kennung_als_zahl_wird_erkannt(self):
        tage = lade("vontobel_dax_tage.json")
        tage["payload"]["series"][0]["priceIdentifier"] = 64
        self.assertEqual(vontobel._reihe(tage, vontobel.DAX_KENNUNG)["priceIdentifier"], 64)

    def test_punkte_ohne_liste_sind_ein_datenfehler(self):
        self.assertEqual(vontobel._gueltig({"points": 5}, "close"), [])
        self.assertEqual(vontobel._gueltig({"points": True}, "close"), [])
        tage = lade("vontobel_dax_tage.json")
        tage["payload"]["series"][0]["points"] = 5
        r = Router()
        r.__class__ = type("R", (Router,), {"__call__": lambda self, req, timeout=None: FakeAntwort(
            json.dumps(tage).encode())})
        with self.assertRaises(onvista.DatenFehler):
            vontobel.lade_dax(MORGEN, **kw(r))


class RouterAktie:
    """Vontobel-Suche und Kursreihen von SAP (Kennung 82, Testdaten vom 05.12.2026). suche: Inhalt der Suche."""

    def __init__(self, suche=None, fehler=None):
        self.urls, self.fehler = [], fehler or {}
        self.suche = lade("vontobel_sap_suche.json") if suche is None else suche

    def __call__(self, req, timeout=None):
        url = req.full_url
        self.urls.append(url)
        for teil, code in self.fehler.items():
            if teil in url:
                raise urllib.error.HTTPError(url, code, "x", {}, io.BytesIO(b""))
        if "/underlyings/search?" in url:
            return FakeAntwort(self.suche if isinstance(self.suche, bytes) else json.dumps(self.suche).encode())
        if "/charts/underlyings/82/" in url:
            teil = "tage" if url.endswith(f"/detail/{vontobel.BEREICH_TAGE}?c=de-de") else "intraday"
            return FakeAntwort((DATEN / f"vontobel_sap_{teil}.json").read_bytes())
        raise AssertionError("unerwartete Adresse " + url)


class TestAktie(unittest.TestCase):
    """Aktie als Basiswert: Kennung über die Suche nach der ISIN, Werte wie beim DAX (Balken vor 17:30)."""

    def test_suche_nach_isin(self):
        self.assertEqual(vontobel.suche_url("DE0007164600"),
                         "https://markets.vontobel.com/api/v1/underlyings/search?Query=DE0007164600&c=de-de")
        with self.assertRaises(ValueError):
            vontobel.suche_url("DE0007164600&x=1")
        self.assertEqual(vontobel.parse_suche(lade("vontobel_sap_suche.json")), 82)

    def test_kein_oder_kein_eindeutiger_treffer(self):
        eins = lade("vontobel_sap_suche.json")["payload"]["items"][0]
        for items in ([], [eins, {**eins, "key": 83}], [{**eins, "key": True}], [{**eins, "key": "82"}],
                      [{**eins, "key": 0}]):
            with self.assertRaises(onvista.DatenFehler):
                vontobel.parse_suche({"payload": {"items": items}})
        for kaputt in ({}, {"payload": None}, {"payload": {"items": 5}}, []):
            with self.assertRaises(onvista.DatenFehler):
                vontobel.parse_suche(kaputt)

    def test_abend_schluss_von_heute_aus_den_balken(self):
        r = RouterAktie()
        d = vontobel.lade_aktie("DE0007164600", ABEND, **kw(r))
        self.assertEqual((d["kurse"]["2026-12-03"], d["kurse"]["2026-12-04"]), (186.29, 190.72))
        self.assertEqual(d["tag"], "2026-12-04")
        self.assertEqual(len(r.urls), 3)
        self.assertTrue(all(u.startswith("https://markets.vontobel.com/api/v1/") for u in r.urls))

    def test_vor_schluss_ohne_balken(self):
        r = RouterAktie()
        d = vontobel.lade_aktie("DE0007164600", MORGEN, **kw(r))
        self.assertNotIn("2026-12-04", d["kurse"])
        self.assertEqual(len(r.urls), 2)

    def test_unbekannt_oder_gesperrt(self):
        with self.assertRaises(onvista.DatenFehler):
            vontobel.lade_aktie("DE0007164600", ABEND, **kw(RouterAktie(suche=b"")))     # 204: kein Treffer
        with self.assertRaises(onvista.DatenFehler):
            vontobel.lade_aktie("DE0007164600", ABEND, **kw(RouterAktie(suche=b"<html>")))
        r = RouterAktie(fehler={"/underlyings/search": 429})
        with self.assertRaises(onvista.GesperrtFehler):
            vontobel.lade_aktie("DE0007164600", ABEND, **kw(r))
        self.assertEqual(len(r.urls), 1)


class TestSchlusskurse(unittest.TestCase):
    def test_letzter_geldkurs_vor_1730(self):
        punkte = vontobel.parse_intraday(lade("vontobel_intraday.json"), ISIN)
        s = vontobel.schlusskurse(punkte)
        self.assertEqual(s, {"2026-12-03": 146.27})    # 04.12.: noch kein Punkt ab 17:30, also kein Schluss

    def test_balken_1725_zaehlt_nicht_1730(self):
        # 30.11.2026 (echte Werte): Tageskurs 146,38 = Balken 17:25; Balken 17:30 zeigt schon 146,37
        def p(h, m, k):
            return (datetime(2026, 11, 30, h, m, tzinfo=BERLIN), k)
        punkte = [p(17, 20, 146.42), p(17, 25, 146.38), p(17, 30, 146.37), p(17, 35, 146.46)]
        self.assertEqual(vontobel.schlusskurse(punkte), {"2026-11-30": 146.38})

    def test_fehlender_balken_1730(self):
        # 02.12.2026: es gibt keinen Balken 17:30, wohl aber 17:35
        punkte = [(datetime(2026, 12, 2, 17, 25, tzinfo=BERLIN), 146.48),
                  (datetime(2026, 12, 2, 17, 35, tzinfo=BERLIN), 146.48)]
        self.assertEqual(vontobel.schlusskurse(punkte), {"2026-12-02": 146.48})

    def test_schluss_ist_eine_benannte_konstante(self):
        self.assertEqual(vontobel.SCHLUSS, time(17, 30))


class TestLade(unittest.TestCase):
    def test_abend_holt_intraday_fuer_den_schluss_von_heute(self):
        r = Router()
        d = vontobel.lade(ISIN, ABEND, **kw(r))
        self.assertEqual(d["preis"]["z_brief"], 147.04)
        self.assertEqual(d["kurse"]["2026-12-03"], 146.27)
        self.assertTrue(any(f"/detail/{vontobel.BEREICH_INTRADAY}" in u for u in r.urls))
        self.assertEqual(len(r.urls), 3)

    def test_vor_1730_kein_intraday(self):
        r = Router()
        d = vontobel.lade(ISIN, MORGEN, **kw(r))
        self.assertEqual(len(r.urls), 2)
        self.assertIn("2026-12-03", d["kurse"])

    def test_tageskurs_geht_vor_intraday(self):
        d = vontobel.lade(ISIN, ABEND, **kw(Router()))
        self.assertEqual(d["kurse"]["2026-12-03"], 146.27)
        self.assertEqual(list(d["kurse"]), sorted(d["kurse"]))

    def test_kein_vontobel_produkt(self):
        r = Router(preis=b"")
        self.assertIsNone(vontobel.lade("DE000UN3TQH3", ABEND, **kw(r)))
        self.assertEqual(len(r.urls), 1)

    def test_nur_vontobel_adressen_und_ehrlicher_agent(self):
        gesehen = []

        def oeffnen(req, timeout=None):
            gesehen.append(req.get_header("User-agent"))
            return Router()(req, timeout)

        vontobel.lade(ISIN, ABEND, oeffnen=oeffnen, schlafen=lambda s: None)
        self.assertEqual(set(gesehen), {onvista.USER_AGENT})


    def test_entscheidend_ist_die_uhrzeit_nicht_der_letzte_preis(self):
        # Preis seit 16:50 unverändert, Lauf um 18:40: der Schluss von heute wird trotzdem gesucht
        preis = json.dumps({"bid": 146.5, "ask": 146.8, "latestTimestamp": "2026-12-04T15:50:00+00:00"}).encode()
        r = Router(preis=preis)
        vontobel.lade(ISIN, ABEND, **kw(r))
        self.assertTrue(any(f"/detail/{vontobel.BEREICH_INTRADAY}" in u for u in r.urls))

    def test_tagespunkt_von_heute_und_kuenftige_zaehlen_nicht(self):
        # Inhalt eines Tagespunkts von heute ist ungeprüft (laufender Kurs?); Tage nach heute gibt es nicht
        d = vontobel.lade(ISIN, datetime(2026, 12, 3, 10, 0, tzinfo=BERLIN), **kw(Router()))
        self.assertNotIn("2026-12-03", d["kurse"])
        self.assertIn("2026-12-02", d["kurse"])
        d = vontobel.lade(ISIN, datetime(2026, 11, 30, 18, 40, tzinfo=BERLIN), **kw(Router()))
        self.assertLessEqual(max(d["kurse"]), "2026-11-30")


# Leere Antworten wie am 06.12.2026 ab 00:00 (isSuccess true, keine Kurse)
LEER_PRODUKT = json.dumps({"payload": {"time": {"from": 1, "to": 2}, "series": [], "lines": [], "performances": {}},
                           "isSuccess": True, "errorCode": "00000"}).encode()
LEER_BASISWERT = json.dumps({"payload": {"series": [{"priceIdentifier": "64", "priceType": 32, "isProduct": False,
                                                     "points": []}]}, "isSuccess": True, "errorCode": "00000"}).encode()
PREIS_SCHLUSS = json.dumps({"latestTimestamp": "2026-12-04T16:29:59+00:00", "latest": 146.73, "bid": 146.73,
                            "ask": 146.79}).encode()
SONNTAG = datetime(2026, 12, 6, 0, 50, tzinfo=BERLIN)


class RouterLeer(Router):
    """Wie Router, aber Kursreihen kommen leer: leer {Teil der Adresse: Zahl leerer Antworten, None = immer}."""

    def __init__(self, leer, **kw):
        super().__init__(**kw)
        self.leer, self.pausen = dict(leer), []

    def __call__(self, req, timeout=None):
        for teil, rest in self.leer.items():
            if teil in req.full_url and "/charts/" in req.full_url and rest != 0:
                self.urls.append(req.full_url)
                self.leer[teil] = None if rest is None else rest - 1
                return FakeAntwort(LEER_BASISWERT if "/underlyings/" in req.full_url else LEER_PRODUKT)
        return super().__call__(req, timeout)

    def kw(self):
        return {"oeffnen": self, "schlafen": self.pausen.append}


class TestLeereReihen(unittest.TestCase):
    """Vontobel antwortet zeitweise mit leeren Kursreihen: erneut fragen, sonst der letzte Preis als Schlusskurs."""

    TAGE, INTRADAY = f"/detail/{vontobel.BEREICH_TAGE}?", f"/detail/{vontobel.BEREICH_INTRADAY}?"

    def test_leer_erkennen(self):
        self.assertTrue(vontobel._leer(json.loads(LEER_PRODUKT)))
        self.assertTrue(vontobel._leer(json.loads(LEER_BASISWERT)))
        self.assertFalse(vontobel._leer(lade("vontobel_tage.json")))
        self.assertFalse(vontobel._leer(lade("vontobel_dax_tage.json")))
        for kaputt in ({}, [], {"payload": None}, {"payload": {"series": None}}):
            self.assertFalse(vontobel._leer(kaputt))        # falscher Aufbau meldet die Auswertung

    def test_einmal_leer_dann_voll(self):
        r = RouterLeer({self.TAGE: 1})
        d = vontobel.lade(ISIN, MORGEN, **r.kw())
        self.assertEqual(d["kurse"]["2026-12-03"], 146.27)
        self.assertNotIn("hinweis", d)
        self.assertEqual(sum(self.TAGE in u for u in r.urls), 2)
        self.assertEqual(r.pausen, [vontobel.LEER_PAUSE_S])

    def test_immer_leer_geldkurs_aus_dem_letzten_preis(self):
        # Sonntag 00:50: Tagesreihe leer, der letzte Preis zeigt den Schlusskurs vom Freitag (17:29:59)
        r = RouterLeer({self.TAGE: None, self.INTRADAY: None}, preis=PREIS_SCHLUSS)
        d = vontobel.lade(ISIN, SONNTAG, **r.kw())
        self.assertEqual(d["kurse"], {"2026-12-04": 146.73})
        self.assertEqual(d["basis"], {})
        self.assertEqual((d["preis"]["z_geld"], d["preis"]["z_brief"]), (146.73, 146.79))
        self.assertEqual(d["hinweis"], "Vontobel liefert gerade keine Kursreihe; Geldkurs vom 04.12.2026 aus dem "
                                       "letzten Preis.")
        self.assertEqual(sum(self.TAGE in u for u in r.urls), vontobel.LEER_VERSUCHE)
        self.assertEqual(r.pausen, [5.0, 10.0])
        self.assertFalse(any(self.INTRADAY in u for u in r.urls))       # Minutenreihe erst ab 17:30

    def test_leere_minutenreihe_am_abend_ist_kein_fehler(self):
        r = RouterLeer({self.INTRADAY: None})
        d = vontobel.lade(ISIN, ABEND, **r.kw())
        self.assertEqual(d["kurse"]["2026-12-03"], 146.27)
        self.assertNotIn("2026-12-04", d["kurse"])          # Testpreis 17:36: kein Schlusskurs
        self.assertNotIn("hinweis", d)

    def test_dax_leer_ist_ein_fehler_mit_klarer_meldung(self):
        r = RouterLeer({"/charts/underlyings/": None})
        with self.assertRaisesRegex(onvista.DatenFehler, "keine DAX-Kurse .leere Kursreihe"):
            vontobel.lade_dax(ABEND, **r.kw())
        self.assertEqual(len(r.urls), vontobel.LEER_VERSUCHE)

    def test_dax_mit_leerer_minutenreihe_kommt_aus_der_tagesreihe(self):
        r = RouterLeer({f"/charts/underlyings/{vontobel.DAX_KENNUNG}/detail/{vontobel.BEREICH_INTRADAY}": None})
        d = vontobel.lade_dax(ABEND, **r.kw())
        self.assertEqual(d["kurse"]["2026-12-03"], 25826.61)
        self.assertNotIn("2026-12-04", d["kurse"])


class RouterOhnePreis(Router):
    """Wie Router, aber der Preis kommt die ersten n Male leer (wie HTTP 204); n None: immer."""

    def __init__(self, n=None, **kw):
        super().__init__(**kw)
        self.n, self.pausen = n, []

    def __call__(self, req, timeout=None):
        if "/prices/" in req.full_url and self.n != 0:
            self.urls.append(req.full_url)
            self.n = None if self.n is None else self.n - 1
            return FakeAntwort(b"")
        return super().__call__(req, timeout)

    def kw(self):
        return {"oeffnen": self, "schlafen": self.pausen.append}


class TestLeererPreis(unittest.TestCase):
    """06.12.2026 01:46: Preis eines bekannten Vontobel-Produkts kurz leer. Leer heißt sonst: kein Vontobel-Produkt."""

    def preise(self, r):
        return sum("/prices/" in u for u in r.urls)

    def test_unbekanntes_produkt_fragt_nur_einmal(self):
        r = RouterOhnePreis()
        self.assertIsNone(vontobel.lade("DE000UN3TQH3", ABEND, **r.kw()))
        self.assertEqual((len(r.urls), r.pausen), (1, []))

    def test_bekanntes_produkt_fragt_erneut(self):
        r = RouterOhnePreis(n=1)
        d = vontobel.lade(ISIN, ABEND, bekannt=True, **r.kw())
        self.assertEqual((d["preis"]["z_brief"], d["kurse"]["2026-12-03"]), (147.04, 146.27))
        self.assertNotIn("hinweis", d)
        self.assertEqual((self.preise(r), r.pausen), (2, [5.0]))

    def test_bekanntes_produkt_ohne_preis_kurse_aus_der_reihe(self):
        r = RouterOhnePreis()
        d = vontobel.lade(ISIN, ABEND, bekannt=True, **r.kw())
        self.assertIsNone(d["preis"])
        self.assertEqual((d["kurse"]["2026-12-03"], d["basis"]["2026-12-03"]), (146.27, 186.29))
        self.assertEqual(d["hinweis"], "Vontobel liefert gerade keinen Preis; Geldkurse aus der Kursreihe, ohne Briefkurs.")
        self.assertEqual((self.preise(r), r.pausen), (3, [5.0, 10.0]))

    def test_weder_preis_noch_reihe_ist_ein_fehler(self):
        r = RouterLeer({f"/detail/{vontobel.BEREICH_TAGE}?": None}, preis=b"")
        with self.assertRaisesRegex(onvista.DatenFehler, "weder Preis noch Kursreihe"):
            vontobel.lade(ISIN, SONNTAG, bekannt=True, **r.kw())
        self.assertEqual(r.pausen, [5.0, 10.0, 5.0, 10.0])     # je drei Versuche für Preis und Tagesreihe


class TestPreisSchluss(unittest.TestCase):
    def preis(self, tag, h, m, geld=146.73):
        return {"z_geld": geld, "z_brief": 146.79, "zeit": datetime(2026, 12, tag, h, m, tzinfo=BERLIN)}

    def test_regeln(self):
        def jetzt(tag, h, m=0):
            return datetime(2026, 12, tag, h, m, tzinfo=BERLIN)
        freitag = self.preis(4, 17, 29)
        self.assertEqual(vontobel.preis_schluss(freitag, jetzt(6, 0, 50)), {"2026-12-04": 146.73})   # Wochenende
        self.assertEqual(vontobel.preis_schluss(freitag, jetzt(4, 17, 31)), {"2026-12-04": 146.73})  # nach 17:30
        self.assertEqual(vontobel.preis_schluss(freitag, jetzt(4, 17, 29)), {})        # Tag noch nicht vorbei
        self.assertEqual(vontobel.preis_schluss(self.preis(4, 17, 36), jetzt(5, 1, 0)), {})   # später Kurs
        self.assertEqual(vontobel.preis_schluss(self.preis(4, 16, 50), jetzt(4, 18, 40)), {"2026-12-04": 146.73})
        self.assertEqual(vontobel.preis_schluss(self.preis(7, 9, 5), jetzt(7, 3, 47)), {})     # aus der Zukunft
        self.assertEqual(vontobel.preis_schluss(self.preis(24, 13, 59), jetzt(26, 10)), {})   # Heiligabend: Xetra ruht
        self.assertEqual(vontobel.preis_schluss(self.preis(23, 17, 29), jetzt(24, 10)), {"2026-12-23": 146.73})


class TestProdukt(unittest.TestCase):
    def test_stammdaten_aus_der_produktseite(self):
        html = (DATEN / "vontobel_produkt.html").read_text(encoding="utf-8")
        p = vontobel.parse_produkt(html, ISIN)
        self.assertEqual(p, {
            "isin": ISIN, "wkn": "VY2618", "name": "Discount-Zertifikat auf SAP SE", "emittent": "Vontobel",
            "cap": 150.0, "bezug": 1.0, "faellig": "2027-03-19", "basis_name": "SAP SE", "basis_isin": "DE0007164600",
            "basis_art": "STOCK"})

    def test_lade_produkt(self):
        r = Router()
        self.assertEqual(vontobel.lade_produkt(ISIN, **kw(r))["cap"], 150.0)
        self.assertEqual(len(r.urls), 1)

    def test_falsche_isin_oder_kein_discount(self):
        html = (DATEN / "vontobel_produkt.html").read_text(encoding="utf-8")
        with self.assertRaises(onvista.DatenFehler):
            vontobel.parse_produkt(html, "DE000VY25L94")
        with self.assertRaises(onvista.DatenFehler):
            vontobel.parse_produkt(html.replace('"Discount-Zertifikat"', '"Bonus-Zertifikat"'), ISIN)

    def test_werte_vom_emittenten_werden_geprueft(self):
        html = (DATEN / "vontobel_produkt.html").read_text(encoding="utf-8")
        boese = (html.replace('"DE0007164600"', '"x/../../y?z"').replace('"VY2618"', '"VY 2618"')
                 .replace('"SAP SE"', '"SAP\\u0000' + "x" * 300 + '"'))
        p = vontobel.parse_produkt(boese, ISIN)
        self.assertIsNone(p["basis_isin"])
        self.assertIsNone(p["wkn"])
        self.assertLessEqual(len(p["basis_name"]), vontobel.MAX_TEXT)
        self.assertNotIn("\x00", p["name"])
        for ratio in ("-1", "0", "1e9", "true"):
            with self.assertRaises(onvista.DatenFehler, msg=ratio):
                vontobel.parse_produkt(html.replace('"ratio": 1', '"ratio": ' + ratio), ISIN)

    def test_seite_ohne_daten(self):
        for html in ("", "<html></html>", '<script id="__NEXT_DATA__" type="application/json">{kaputt</script>',
                     '<script id="__NEXT_DATA__" type="application/json">{"props":{}}</script>'):
            with self.assertRaises(onvista.DatenFehler, msg=html):
                vontobel.parse_produkt(html, ISIN)


class TestKennzahlen(unittest.TestCase):
    def test_wie_onvista_auf_den_geldkurs(self):
        # Vergleich mit gespeicherten onvista-Werten DE000VJ996M9 am 03.12.2026: 2,19 € und 2,8512 %
        k = vontobel.kennzahlen({"cap": 79.0, "bezug": 1.0}, {"z_geld": 76.81, "z_brief": 77.12, "basis": 81.48})
        self.assertAlmostEqual(k["max_ertrag_eur"], 2.19, places=6)
        self.assertAlmostEqual(k["max_ertrag_pct"], 2.851191, places=5)
        self.assertAlmostEqual(k["discount_pct"], (1 - 77.12 / 81.48) * 100, places=6)

    def test_fehlende_werte(self):
        self.assertEqual(vontobel.kennzahlen({"cap": None, "bezug": 1.0}, {"z_geld": 1.0}),
                         {"max_ertrag_eur": None, "max_ertrag_pct": None, "discount_pct": None})
        k = vontobel.kennzahlen({"cap": 10.0, "bezug": 1.0}, {"z_geld": 9.0, "z_brief": None, "basis": 12.0})
        self.assertAlmostEqual(k["discount_pct"], 25.0)


if __name__ == "__main__":
    unittest.main()
