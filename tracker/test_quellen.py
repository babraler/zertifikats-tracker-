"""Tests für tracker/quellen.py: Quellenwahl, Sperren je Quelle, Marktdaten einmal je Lauf (Netz gemockt)."""
import io
import unittest
import urllib.error
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from tracker import onvista, quellen, vontobel

DATEN = Path(__file__).parent / "testdaten"
VT = "DE000VY26180"          # Vontobel (Testdaten vom 04.12.2026)
JPM = "DE000JE3NTM6"         # J.P. Morgan (onvista-Testdaten vom 09.11.2026)
SAP = "DE0007164600"
START, HEUTE = date(2026, 8, 12), date(2026, 12, 4)
JETZT = datetime(2026, 12, 4, 18, 40, tzinfo=ZoneInfo("Europe/Berlin"))
META_VT = {"produkt": {"isin": VT, "emittent": "Vontobel", "cap": 150.0, "bezug": 1.0, "basis_isin": SAP,
                       "basis_art": "STOCK"}}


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
    """Vontobel kennt nur VT (sonst 204 leer), onvista liefert die Testdaten. fehler: {Adressteil: HTTP-Code}."""

    ONVISTA = [("/derivatives/", "zertifikat_snapshot.json"), ("/stocks/", "aktie_snapshot.json"),
               ("/indices/", "dax_snapshot.json"), ("/DERIVATIVE/", "hist_zertifikat.json"),
               ("/STOCK/", "hist_aktie.json"), ("/INDEX/", "hist_dax.json")]

    def __init__(self, fehler=None, seite=None, dax=False, aktie=False):
        self.urls, self.fehler, self.seite, self.dax, self.aktie = [], fehler or {}, seite, dax, aktie

    def antwort(self, url):
        for teil, code in self.fehler.items():
            if teil in url:
                raise urllib.error.HTTPError(url, code, "x", {}, io.BytesIO(b""))
        if url.startswith(vontobel.BASIS_URL) or url.startswith(vontobel.SEITE_URL):
            return self.vontobel(url)
        for teil, datei in self.ONVISTA:
            if teil in url:
                return (DATEN / datei).read_bytes()
        raise AssertionError("unerwartete Adresse " + url)

    def vontobel(self, url):
        if self.dax and "/charts/underlyings/64/" in url:
            teil = "tage" if f"/detail/{vontobel.BEREICH_TAGE}?" in url else "intraday"
            return (DATEN / f"vontobel_dax_{teil}.json").read_bytes()
        if self.aktie and f"/underlyings/search?Query={SAP}&" in url:
            return (DATEN / "vontobel_sap_suche.json").read_bytes()
        if self.aktie and "/charts/underlyings/82/" in url:
            teil = "tage" if f"/detail/{vontobel.BEREICH_TAGE}?" in url else "intraday"
            return (DATEN / f"vontobel_sap_{teil}.json").read_bytes()
        if VT not in url:
            return b""
        if "/prices/" in url:
            return (DATEN / "vontobel_preis.json").read_bytes()
        if f"/detail/{vontobel.BEREICH_TAGE}" in url:
            return (DATEN / "vontobel_tage.json").read_bytes()
        if f"/detail/{vontobel.BEREICH_INTRADAY}" in url:
            return (DATEN / "vontobel_intraday.json").read_bytes()
        return self.seite if self.seite is not None else (DATEN / "vontobel_produkt.html").read_bytes()

    def __call__(self, req, timeout=None):
        self.urls.append(req.full_url)
        return FakeAntwort(self.antwort(req.full_url))

    def anzahl(self, teil):
        return sum(teil in u for u in self.urls)


class RouterOhnePreis(Router):
    """Vontobel liefert gerade keinen Preis (leere Antwort wie bei einem fremden Produkt), auch nicht für VT."""

    def vontobel(self, url):
        return b"" if "/prices/" in url else super().vontobel(url)


def sitzung(router):
    return quellen.Sitzung(START, JETZT, oeffnen=router, schlafen=lambda s: None)


class TestSitzung(unittest.TestCase):
    def test_sperre_gilt_nur_fuer_die_eine_quelle(self):
        r = Router(fehler={"/derivatives/": 429})
        s = sitzung(r)
        for _ in range(2):
            with self.assertRaises(onvista.GesperrtFehler) as f:
                s.hole(quellen.ONVISTA_ZERTIFIKATE, onvista.lade_zertifikat, JPM, START, HEUTE)
        self.assertEqual(r.anzahl("/derivatives/"), 1)          # die zweite Anfrage unterbleibt
        self.assertIn("onvista (Zertifikate)", str(f.exception))
        self.assertIn("429", str(f.exception))
        s.hole(quellen.ONVISTA_AKTIEN, onvista.lade_wert, "STOCK", SAP, START, HEUTE)   # andere Quelle läuft weiter
        self.assertEqual(r.anzahl("/stocks/"), 1)

    def test_andere_fehler_sperren_nicht(self):
        r = Router(fehler={"/derivatives/": 404})
        s = sitzung(r)
        for _ in range(2):
            with self.assertRaises(onvista.AbrufFehler):
                s.hole(quellen.ONVISTA_ZERTIFIKATE, onvista.lade_zertifikat, JPM, START, HEUTE)
        self.assertEqual(r.anzahl("/derivatives/"), 2)
        self.assertEqual(s.sperren, {})

    def test_marktdaten_nur_einmal_je_lauf_und_ab_datum(self):
        r = Router()
        s = sitzung(r)
        snap, alle = s.markt("STOCK", SAP, "2000-01-01")
        _, ab = s.markt("STOCK", SAP, "2026-11-01")
        self.assertEqual((r.anzahl("/stocks/"), r.anzahl("/STOCK/")), (1, 1))
        self.assertEqual(min(ab), "2026-11-02")
        self.assertEqual({d: k for d, k in alle.items() if d >= "2026-11-01"}, ab)
        self.assertIsNotNone(snap["notation"])

    def test_fehler_der_marktdaten_gilt_fuer_den_lauf(self):
        r = Router(fehler={"/stocks/": 500})
        s = sitzung(r)
        for _ in range(2):
            with self.assertRaises(onvista.AbrufFehler):
                s.markt("STOCK", SAP, "2026-11-01")
        self.assertEqual(r.anzahl("/stocks/"), onvista.WIEDERHOLUNGEN + 1)   # nur der erste Versuch fragt an

    def test_aktien_gesperrt_indizes_laufen_weiter(self):
        # 04.12.2026: onvista lehnt Aktien mit 429 ab, Indizes liefert es (Sperren gelten je Kategorie)
        r = Router(fehler={"/stocks/": 429})
        s = sitzung(r)
        with self.assertRaises(onvista.GesperrtFehler) as f:
            s.markt("STOCK", SAP, "2026-11-01")
        self.assertIn("onvista (Aktien)", str(f.exception))
        with self.assertRaises(onvista.GesperrtFehler):
            s.markt("STOCK", "DE0005200000", "2026-11-01")          # anderer Basiswert: keine Anfrage mehr
        self.assertEqual(r.anzahl("/stocks/"), 1)
        snap, _ = s.markt("INDEX", onvista.DAX_ISIN, "2026-11-01")
        self.assertIsNotNone(snap["last"])
        self.assertEqual(set(s.sperren), {quellen.ONVISTA_AKTIEN})

    def test_lade_wert(self):
        r = Router()
        s = sitzung(r)
        w = quellen.lade_wert(s, None, SAP, date(2026, 11, 1))      # unbekannte Art gilt als Aktie
        quellen.lade_wert(s, "STOCK", SAP, date(2026, 11, 1))
        dax = quellen.lade_wert(s, "INDEX", onvista.DAX_ISIN, date(2026, 11, 1))
        self.assertEqual(set(w), {"quelle", "snapshot", "historie"})   # Vontobel kennt SAP hier nicht (204)
        self.assertEqual(w["quelle"], "onvista.de")
        self.assertEqual(min(dax["historie"]), "2026-11-02")
        self.assertEqual((r.anzahl("/underlyings/search"), len(r.urls)), (1, 5))   # Index: Vontobel wird nicht gefragt


class TestBasiswertVontobel(unittest.TestCase):
    """Aktie als Basiswert zuerst von Vontobel (seit 04.12.2026 lehnt onvista Aktien am Abend ab)."""

    PRODUKT = {"cap": 160.0, "bezug": 1.0}

    def test_von_vontobel_einmal_je_lauf_ohne_onvista(self):
        r = Router(aktie=True)
        s = sitzung(r)
        w = quellen.lade_wert(s, "STOCK", SAP, date(2026, 11, 1), self.PRODUKT)
        quellen.lade_wert(s, None, SAP, START, self.PRODUKT)          # zweites Zertifikat auf SAP
        self.assertEqual((w["quelle"], w["kurse"]["2026-12-03"], w["kurse"]["2026-12-04"], w["tag"]),
                         ("vontobel", 186.29, 190.72, "2026-12-04"))
        self.assertEqual(min(w["kurse"]), "2026-11-03")     # ab start; den 02.11. hat Vontobel nicht (Lücke)
        self.assertEqual((len(r.urls), r.anzahl("api.onvista.de")), (3, 0))

    def test_passt_nicht_zum_cap_dann_onvista(self):
        r = Router(aktie=True)
        w = quellen.lade_wert(sitzung(r), "STOCK", SAP, date(2026, 11, 1), {"cap": 20.0})
        self.assertEqual(w["quelle"], "onvista.de")
        self.assertEqual(r.anzahl("/stocks/"), 1)

    def test_vontobel_gesperrt_dann_onvista(self):
        r = Router(aktie=True, fehler={"/underlyings/search": 429})
        s = sitzung(r)
        w = quellen.lade_wert(s, "STOCK", SAP, date(2026, 11, 1), self.PRODUKT)
        self.assertEqual(w["quelle"], "onvista.de")
        self.assertIn(quellen.VONTOBEL, s.sperren)

    def test_beide_lehnen_ab_ein_fehler_mit_beiden_gruenden(self):
        r = Router(aktie=True, fehler={"/underlyings/search": 429, "/stocks/": 429})
        s = sitzung(r)
        for _ in range(2):
            with self.assertRaises(onvista.GesperrtFehler) as f:
                quellen.lade_wert(s, "STOCK", SAP, date(2026, 11, 1), self.PRODUKT)
        self.assertIn("Vontobel", str(f.exception))
        self.assertIn("onvista (Aktien)", str(f.exception))
        self.assertEqual(len(r.urls), 2)                             # je Quelle eine Anfrage

    def test_index_als_basiswert_nur_bei_onvista(self):
        r = Router(aktie=True)
        w = quellen.lade_wert(sitzung(r), "INDEX", onvista.DAX_ISIN, date(2026, 11, 1), self.PRODUKT)
        self.assertEqual(w["quelle"], "onvista.de")
        self.assertEqual(r.anzahl("markets.vontobel.com"), 0)


class TestDax(unittest.TestCase):
    def test_dax_von_vontobel_einmal_je_lauf(self):
        r = Router(dax=True)
        s = sitzung(r)
        d = quellen.lade_dax(s, date(2026, 11, 1))
        quellen.lade_dax(s, START)
        self.assertEqual((d["quelle"], d["kurse"]["2026-12-04"], d["tag"]), ("vontobel", 25919.73, "2026-12-04"))
        self.assertEqual(min(d["kurse"]), "2026-11-02")
        self.assertEqual((r.anzahl("/underlyings/"), r.anzahl("api.onvista.de")), (2, 0))

    def test_ohne_vontobel_dax_kommt_er_von_onvista(self):
        r = Router()
        d = quellen.lade_dax(sitzung(r), date(2026, 11, 1))
        self.assertEqual((d["quelle"], min(d["historie"])), ("onvista.de", "2026-11-02"))
        self.assertEqual(d["tag"], d["snapshot"]["datum_berlin"].isoformat())

    def test_beide_quellen_gesperrt(self):
        r = Router(dax=True, fehler={"/underlyings/": 429, "/indices/": 429})
        s = sitzung(r)
        for _ in range(2):
            with self.assertRaises(onvista.GesperrtFehler) as f:
                quellen.lade_dax(s, START)
        self.assertIn("Vontobel", str(f.exception))
        self.assertIn("onvista (Indizes)", str(f.exception))
        self.assertEqual(len(r.urls), 2)                             # je Quelle eine Anfrage
        self.assertIn(quellen.VONTOBEL, s.sperren)                  # gleiche Adresse: Vontobel ruht für den Lauf


class TestQuellenwahl(unittest.TestCase):
    def test_emittent_aus_meta(self):
        self.assertTrue(quellen.bei_vontobel({"produkt": {"emittent": "Vontobel Financial Products"}}))
        self.assertFalse(quellen.bei_vontobel({"produkt": {"emittent": "UniCredit"}}))
        for meta in ({}, {"produkt": None}, {"produkt": {"emittent": None}}):
            self.assertIsNone(quellen.bei_vontobel(meta), meta)

    def test_vontobel_mit_stammdaten_aus_meta(self):
        r = Router()
        z = quellen.lade_zertifikat(sitzung(r), VT, META_VT, START)
        self.assertEqual(z["quelle"], "vontobel")
        self.assertEqual(z["kurse"]["2026-12-03"], 146.27)
        self.assertEqual(z["preis"]["z_brief"], 147.04)
        self.assertEqual(z["basis"]["2026-12-03"], 186.29)          # Basiswert zum selben Zeitpunkt
        self.assertIs(z["produkt"], META_VT["produkt"])
        self.assertTrue(all(u.startswith("https://markets.vontobel.com/api/") for u in r.urls))

    def test_basis_plausibel_grenzen(self):
        cap = {"cap": 200.0}
        self.assertTrue(quellen._basis_plausibel({"a": 40.0, "b": 1000.0}, cap))   # genau 0,2 und 5
        self.assertFalse(quellen._basis_plausibel({"a": 39.9}, cap))
        self.assertFalse(quellen._basis_plausibel({"a": 1000.1}, cap))
        self.assertFalse(quellen._basis_plausibel({"a": 190.0}, {}))               # ohne Cap keine Prüfung möglich
        self.assertFalse(quellen._basis_plausibel({"a": 190.0}, None))

    def test_unplausibler_basiswert_von_vontobel_wird_nicht_genommen(self):
        meta = {"produkt": dict(META_VT["produkt"], cap=20.0)}       # SAP 186 zu Cap 20: falsche Reihe
        z = quellen.lade_zertifikat(sitzung(Router()), VT, meta, START)
        self.assertEqual((z["basis"], z["kurse"]["2026-12-03"]), ({}, 146.27))

    def test_vontobel_ohne_meta_holt_die_produktseite(self):
        r = Router()
        z = quellen.lade_zertifikat(sitzung(r), VT, {}, START)
        self.assertEqual((z["produkt"]["cap"], z["produkt"]["emittent"]), (150.0, "Vontobel"))
        self.assertEqual(r.anzahl("/produkte/"), 1)
        self.assertEqual(r.anzahl("api.onvista.de"), 0)

    def test_alte_stammdaten_ohne_art_des_basiswerts_holen_sie_einmal_nach(self):
        alt = {"produkt": {k: v for k, v in META_VT["produkt"].items() if k != "basis_art"}}
        r = Router()
        z = quellen.lade_zertifikat(sitzung(r), VT, alt, START)
        self.assertEqual((z["produkt"]["basis_art"], z["produkt"]["cap"]), ("STOCK", 150.0))
        self.assertEqual(r.anzahl("/produkte/"), 1)
        z = quellen.lade_zertifikat(sitzung(Router(seite=b"kaputt")), VT, alt, START)
        self.assertEqual(z["quelle"], "vontobel")                # Kurse gehen nicht verloren
        self.assertNotIn("basis_art", z["produkt"])

    def test_unbrauchbare_produktseite_bei_unbekanntem_emittenten_versucht_onvista(self):
        z = quellen.lade_zertifikat(sitzung(Router(seite=b"<html></html>")), VT, {}, START)
        self.assertEqual(z["quelle"], "onvista.de")

    def test_stammdaten_mit_ungueltiger_basiswert_isin_gelten_nicht(self):
        boese = {"produkt": dict(META_VT["produkt"], basis_isin="x/../y")}
        r = Router()
        z = quellen.lade_zertifikat(sitzung(r), VT, boese, START)
        self.assertEqual(z["produkt"]["basis_isin"], SAP)          # neu von der Produktseite
        self.assertEqual(r.anzahl("/produkte/"), 1)

    def test_unbekannter_emittent_ohne_vontobel_produkt_geht_zu_onvista(self):
        r = Router()
        z = quellen.lade_zertifikat(sitzung(r), JPM, {}, START)
        self.assertEqual(z["quelle"], "onvista.de")
        self.assertEqual(z["produkt"]["emittent"], "J.P. Morgan")
        self.assertTrue(z["historie"])
        self.assertEqual((r.anzahl("/prices/"), r.anzahl("/derivatives/")), (1, 1))

    def test_bekannter_fremder_emittent_fragt_vontobel_nicht(self):
        r = Router()
        quellen.lade_zertifikat(sitzung(r), JPM, {"produkt": {"emittent": "J.P. Morgan"}}, START)
        self.assertEqual(r.anzahl("vontobel"), 0)

    def test_unbekannter_emittent_und_vontobel_gesperrt_versucht_onvista(self):
        r = Router(fehler={"/prices/": 429})
        s = sitzung(r)
        self.assertEqual(quellen.lade_zertifikat(s, JPM, {}, START)["quelle"], "onvista.de")
        self.assertIn(quellen.VONTOBEL, s.sperren)

    def test_vontobel_produkt_ohne_preis_bleibt_bei_vontobel(self):
        # 06.12.2026 01:46: Der leere Preis galt als "kein Vontobel-Produkt", der Lauf fragte onvista (429)
        r = RouterOhnePreis()
        z = quellen.lade_zertifikat(sitzung(r), VT, META_VT, START)
        self.assertEqual((z["quelle"], z["preis"], z["kurse"]["2026-12-03"]), ("vontobel", None, 146.27))
        self.assertIn("keinen Preis", z["hinweis"])
        self.assertEqual((r.anzahl("/prices/"), r.anzahl("api.onvista.de")), (3, 0))

    def test_vontobel_gesperrt_bei_vontobel_produkt_ist_ein_fehler_ohne_onvista(self):
        r = Router(fehler={"/prices/": 429})
        with self.assertRaises(onvista.GesperrtFehler):
            quellen.lade_zertifikat(sitzung(r), VT, META_VT, START)
        self.assertEqual(r.anzahl("api.onvista.de"), 0)


if __name__ == "__main__":
    unittest.main()
