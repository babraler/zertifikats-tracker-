"""Tests für lauf.py mit mehreren Quellen: Vontobel-Kurse, Sperren je Quelle, Teilergebnisse (Netz gemockt)."""
import io
import json
import urllib.error
import unittest
from datetime import date, datetime, time
from zoneinfo import ZoneInfo

import lauf
from tracker.test_lauf import BERLIN, CONFIG, DATEN, VONTOBEL_ISIN, Basis, Router

JPM = CONFIG["isin"]
VT = {"isin": VONTOBEL_ISIN, "start": "2026-11-10", "wochen": 10}
ABEND = datetime(2026, 12, 4, 18, 40, tzinfo=BERLIN)
SPAETER = datetime(2026, 12, 4, 19, 30, tzinfo=BERLIN)
JPM_SEITE = "jpmorgan-zertifikate.de"
BALKEN_1730 = int(datetime(2026, 12, 4, 17, 30, tzinfo=BERLIN).timestamp() * 1000)


class RouterHeute(Router):
    """Basiswert und DAX notieren am 04.12.2026 (Xetra-Schluss). schluss: Vontobel hat schon den Balken ab 17:30."""

    def __init__(self, schluss=True, **kw):
        super().__init__(**kw)
        self.schluss = schluss

    def antwort(self, url):
        b = super().antwort(url)
        if "/stocks/" in url or "/indices/" in url:
            d = json.loads(b)
            for q in d["quoteList"]["list"]:
                q["datetimeLast"], q["prePostTrading"] = "2026-12-04T16:35:00+00:00", False
            return json.dumps(d).encode("utf-8")
        if self.schluss and "/detail/1" in url and VONTOBEL_ISIN in url:
            d = json.loads(b)
            for s in d["payload"]["series"]:
                if s.get("isProduct"):
                    s["points"].append({"timestamp": BALKEN_1730, "bid": 146.8})
            return json.dumps(d).encode("utf-8")
        return b


class RouterDax(RouterHeute):
    """Wie RouterHeute, dazu der DAX bei Vontobel (Testdaten vom 05.12.2026, 00:30)."""

    def vontobel(self, url):
        if "/charts/underlyings/64/" in url:
            return (DATEN / f"vontobel_dax_{'tage' if '/detail/4?' in url else 'intraday'}.json").read_bytes()
        return super().vontobel(url)


class RouterSap(RouterDax):
    """Wie RouterDax, dazu SAP bei Vontobel (Suche nach der ISIN, Kennung 82; Testdaten vom 05.12.2026)."""

    def vontobel(self, url):
        if "/underlyings/search?Query=DE0007164600&" in url:
            return (DATEN / "vontobel_sap_suche.json").read_bytes()
        if "/charts/underlyings/82/" in url:
            return (DATEN / f"vontobel_sap_{'tage' if '/detail/4?' in url else 'intraday'}.json").read_bytes()
        return super().vontobel(url)


class RouterAbkuehlung(RouterHeute):
    """Schlimmster Fall: Nach einer 429 auf Zertifikate lehnt onvista auch Aktien und DAX ab (Sperre greift über).

    J.P. Morgan lehnt hier ebenfalls ab, damit das Zertifikat ohne Kurse bleibt.
    """

    def __init__(self, **kw):
        super().__init__(fehler={"/derivatives/": 429, JPM_SEITE: 429}, **kw)
        self.gesperrt = False

    def antwort(self, url):
        if self.gesperrt and "api.onvista.de" in url:
            self.fehler = {**self.fehler, "api.onvista.de": 429}
        try:
            return super().antwort(url)
        except Exception:
            self.gesperrt = self.gesperrt or "api.onvista.de" in url
            raise


class RouterOhnePreis(RouterHeute):
    """Wie RouterHeute, aber Vontobel liefert keinen Preis (leere Antwort wie bei einem fremden Produkt)."""

    def vontobel(self, url):
        return b"" if "/prices/" in url else super().vontobel(url)


class MitConfig(Basis):
    ZERTIFIKATE = [VT]

    def setUp(self):
        super().setUp()
        (self.w / "config.json").write_text(json.dumps({"zertifikate": self.ZERTIFIKATE}), encoding="utf-8")

    def zeilen(self, isin=VONTOBEL_ISIN):
        pfad = self.pfad("daten", isin, "kurse.csv")
        zeilen = pfad.read_text(encoding="utf-8").splitlines()
        kopf = zeilen[0].split(",")
        return {z.split(",")[0]: dict(zip(kopf, z.split(","))) for z in zeilen[1:]}

    def json(self, *teile):
        return json.loads(self.pfad(*teile).read_text(encoding="utf-8"))

    def status(self, isin):
        return self.json("ausgabe", "status.json")["je_zertifikat"][isin]


class TestVontobel(MitConfig):
    def test_kurse_und_basiswert_vom_emittenten_ohne_onvista_zertifikate_und_aktien(self):
        r = Router()
        self.assertEqual(self.lauf(r, jetzt=ABEND), 0, self.out)
        self.assertFalse(any(t in u for u in r.urls for t in ("/derivatives/", "/DERIVATIVE/", "/stocks/", "/STOCK/")))
        self.assertTrue(any("/indices/" in u for u in r.urls))       # DAX weiter von onvista
        z = self.zeilen()
        self.assertEqual((z["2026-12-03"]["z_geld"], z["2026-12-03"]["z_quelle"]), ("146.27", "emittent"))
        # Basiswert von Vontobel zum selben Zeitpunkt (onvista-Schlusskurs am 09.11.: 211,65)
        self.assertEqual((z["2026-11-09"]["basis"], z["2026-12-03"]["basis"]), ("211.63", "186.29"))
        meta = self.json("daten", VONTOBEL_ISIN, "meta.json")
        self.assertEqual(meta["quelle"], "vontobel")
        self.assertEqual((meta["produkt"]["emittent"], meta["produkt"]["cap"]), ("Vontobel", 150.0))
        self.assertAlmostEqual(meta["kennzahlen"]["max_ertrag_eur"], 150.0 - 146.27, places=6)
        self.assertAlmostEqual(meta["kennzahlen"]["discount_pct"], (1 - 146.27 / 186.29) * 100, places=6)
        self.assertTrue(self.status(VONTOBEL_ISIN)["ok"])

    def test_abend_mit_schlusskurs_ist_vollstaendig_und_spaeterer_lauf_fragt_nicht(self):
        self.assertEqual(self.lauf(RouterHeute(), jetzt=ABEND), 0, self.out)
        heute = self.zeilen()["2026-12-04"]
        self.assertEqual((heute["z_quelle"], heute["z_brief"]), ("emittent", "147.04"))
        self.assertTrue(heute["z_geld"] and heute["basis"] and heute["dax"])
        r2 = RouterHeute()
        self.lauf(r2, jetzt=SPAETER)
        self.assertEqual(r2.urls, [])

    def test_ohne_schlusskurs_von_heute_versucht_es_der_naechste_lauf(self):
        self.lauf(RouterHeute(schluss=False), jetzt=ABEND)
        heute = self.zeilen()["2026-12-04"]
        self.assertEqual((heute["z_geld"], heute["z_brief"], heute["z_quelle"]), ("", "", ""))   # kein halber Kurs
        r2 = RouterHeute()
        self.lauf(r2, jetzt=SPAETER)
        self.assertTrue(r2.urls)
        self.assertEqual(self.zeilen()["2026-12-04"]["z_quelle"], "emittent")

    def test_vor_schluss_kein_kurs_von_heute(self):
        self.lauf(RouterHeute(), jetzt=datetime(2026, 12, 4, 10, 0, tzinfo=BERLIN))
        self.assertEqual(self.zeilen().get("2026-12-04", {}).get("z_geld", ""), "")

    def test_leerer_preis_bei_bekanntem_produkt_kurse_aus_der_reihe_ohne_onvista(self):
        # 06.12.2026 01:46: Der Preis kam kurz leer; der Lauf hielt VY25MH8 für fremd und fragte onvista (429)
        self.lauf(RouterHeute(), jetzt=datetime(2026, 12, 4, 10, 0, tzinfo=BERLIN))   # meta.json: Vontobel
        r = RouterOhnePreis()
        self.assertEqual(self.lauf(r, jetzt=ABEND), 0, self.out)
        self.assertEqual(sum("/prices/" in u for u in r.urls), 3)
        self.assertFalse(any("/derivatives/" in u or "/DERIVATIVE/" in u for u in r.urls))
        z = self.zeilen()
        self.assertEqual((z["2026-12-03"]["z_geld"], z["2026-12-04"]["z_quelle"]), ("146.27", "emittent"))
        self.assertTrue(z["2026-12-04"]["z_geld"])
        self.assertEqual(z["2026-12-04"]["z_brief"], "")                # den gibt es nur mit dem Preis
        self.assertIn("keinen Preis", self.status(VONTOBEL_ISIN)["meldung"])

    def test_gespeicherte_stammdaten_ersparen_die_produktseite(self):
        self.lauf(Router(), jetzt=ABEND)
        r2 = Router()
        self.lauf(r2, jetzt=datetime(2026, 12, 5, 18, 40, tzinfo=BERLIN))
        self.assertTrue(r2.urls)
        self.assertFalse(any("/produkte/" in u for u in r2.urls))


class TestMehrereQuellen(MitConfig):
    ZERTIFIKATE = [CONFIG, VT]

    def test_basiswert_und_dax_nur_einmal_je_lauf(self):
        r = Router()
        self.assertEqual(self.lauf(r, jetzt=ABEND), 0, self.out)
        self.assertEqual(sum("/stocks/" in u for u in r.urls), 1)      # beide auf SAP
        self.assertEqual(sum("/indices/" in u for u in r.urls), 1)

    def test_onvista_sperrt_zertifikate_vontobel_laeuft_weiter(self):
        r = Router(fehler={"/derivatives/": 429})
        self.assertEqual(self.lauf(r, jetzt=ABEND), 1)
        self.assertEqual(sum("/derivatives/" in u for u in r.urls), 1)
        self.assertFalse(self.status(JPM)["ok"])
        self.assertIn("429", self.status(JPM)["meldung"])
        self.assertTrue(self.status(VONTOBEL_ISIN)["ok"])
        self.assertEqual(self.zeilen()["2026-12-03"]["z_quelle"], "emittent")

    def test_gesperrtes_zertifikat_mit_stammdaten_bekommt_trotzdem_basiswert_und_dax(self):
        self.lauf(Router(), jetzt=datetime(2026, 12, 3, 18, 40, tzinfo=BERLIN))
        meta_vorher = self.json("daten", JPM, "meta.json")
        r2 = RouterHeute(fehler={"/derivatives/": 429, JPM_SEITE: 429})        # auch der Emittent lehnt ab
        self.assertEqual(self.lauf(r2, jetzt=ABEND), 1)
        self.assertEqual(self.zeilen(JPM)["2026-12-04"]["basis"], "212.75")   # Xetra-Schluss aus dem Snapshot
        meta = self.json("daten", JPM, "meta.json")
        self.assertEqual(meta["abruf"], meta_vorher["abruf"])                  # Abruf gilt nicht als erledigt
        self.assertEqual(meta["kennzahlen"], meta_vorher["kennzahlen"])


    def test_basiswert_und_dax_kommen_vor_den_zertifikaten(self):
        self.lauf(Router(), jetzt=datetime(2026, 12, 3, 18, 40, tzinfo=BERLIN))   # Stammdaten liegen vor
        r = RouterAbkuehlung()
        self.lauf(r, jetzt=ABEND)
        erste_sperre = next(i for i, u in enumerate(r.urls) if "/derivatives/" in u)
        self.assertLess(max(i for i, u in enumerate(r.urls) if "/stocks/" in u or "/indices/" in u), erste_sperre)
        self.assertEqual(self.zeilen(JPM)["2026-12-04"]["basis"], "212.75")          # onvista (Aktien)
        self.assertEqual(self.zeilen()["2026-12-04"]["dax"], self.zeilen(JPM)["2026-12-04"]["dax"])
        self.assertTrue(self.status(VONTOBEL_ISIN)["ok"])


class TestDaxVontobel(MitConfig):
    def test_alles_von_vontobel_ohne_eine_anfrage_bei_onvista(self):
        r = RouterDax()
        self.assertEqual(self.lauf(r, jetzt=ABEND), 0, self.out)
        self.assertFalse(any("api.onvista.de" in u for u in r.urls))
        z = self.zeilen()
        self.assertEqual((z["2026-12-04"]["z_geld"], z["2026-12-04"]["z_brief"]), ("146.72", "147.04"))      # Balken 17:25; 17:30 zeigt nur den Abschluss
        self.assertEqual((z["2026-12-04"]["basis"], z["2026-12-04"]["dax"]), ("190.72", "25919.73"))
        self.assertEqual(z["2026-12-03"]["dax"], "25826.61")             # Balken 17:25 (Xetra-Schluss 25.812,68)
        self.assertTrue(self.status(VONTOBEL_ISIN)["ok"])
        r2 = RouterDax()
        self.lauf(r2, jetzt=SPAETER)
        self.assertEqual(r2.urls, [])                                    # Tag vollständig

    def test_dax_von_vontobel_ersetzt_den_alten_onvista_wert(self):
        self.lauf(Router(), jetzt=datetime(2026, 12, 3, 18, 40, tzinfo=BERLIN))   # DAX noch von onvista
        self.assertEqual(self.zeilen()["2026-11-09"]["dax"], "26267.19")
        self.lauf(RouterDax(), jetzt=ABEND)
        self.assertEqual(self.zeilen()["2026-11-09"]["dax"], "26265.26")

    def test_am_samstag_ist_der_freitag_der_letzte_handelstag(self):
        samstag = datetime(2026, 12, 5, 19, 0, tzinfo=BERLIN)
        self.assertEqual(self.lauf(RouterDax(), jetzt=samstag), 0, self.out)
        self.assertEqual(self.json("daten", VONTOBEL_ISIN, "meta.json")["abruf"]["handelstag"], "2026-12-04")
        self.assertIn("kein Handelstag", self.status(VONTOBEL_ISIN)["meldung"])
        self.assertNotIn("2026-12-05", self.zeilen())
        r2 = RouterDax()
        self.lauf(r2, jetzt=datetime(2026, 12, 5, 20, 0, tzinfo=BERLIN))
        self.assertEqual(r2.urls, [])

    def test_vontobel_dax_gesperrt_dax_von_onvista(self):
        r = RouterDax(fehler={"/charts/underlyings/": 429})
        self.assertEqual(self.lauf(r, jetzt=ABEND), 0, self.out)        # Zertifikat kam vorher, DAX von onvista
        self.assertEqual(self.zeilen()["2026-12-04"]["z_geld"], "146.72")
        self.assertTrue(self.zeilen()["2026-12-04"]["dax"])
        self.assertEqual(sum("/charts/underlyings/" in u for u in r.urls), 1)


class TestHandelstag(unittest.TestCase):
    """Zeigt ein Zeuge heute, ist heute Handelstag. Sonst der neueste Zeuge, nach Schluss an einem Handelstag aber
    keiner (unklar)."""

    HEUTE, GESTERN = date(2026, 12, 4), date(2026, 12, 3)
    NACHT, ABEND = time(1, 51), time(18, 40)

    def markt(self, dax=None, basis=None):
        return {"dax": {"tag": dax.isoformat()} if dax else None,
                "basis": {"snapshot": {"datum_berlin": basis}} if basis else None}

    def zert(self, tag):
        return {"quelle": "vontobel", "preis": {"zeit": datetime.combine(tag, datetime.min.time(), BERLIN)}}

    def ht(self, markt, zert, heute, zeit):
        return lauf._handelstag(markt, zert, heute, datetime.combine(heute, zeit, BERLIN))

    def test_heute(self):
        h, g = self.HEUTE, self.GESTERN
        for zeit in (self.NACHT, self.ABEND):
            self.assertEqual(self.ht(self.markt(dax=h), None, h, zeit), h)
            self.assertEqual(self.ht(self.markt(), self.zert(h), h, zeit), h)        # ohne DAX genügt der Preis
            self.assertEqual(self.ht(self.markt(basis=h), None, h, zeit), h)         # oder der Basiswert
            self.assertEqual(self.ht(self.markt(dax=g), self.zert(h), h, zeit), h)   # DAX hinkt hinterher
            self.assertIsNone(self.ht(self.markt(), None, h, zeit))

    def test_nach_schluss_ohne_kurs_von_heute_unklar(self):
        # Ein früherer Tag würde die übrigen Abendläufe sperren, obwohl nur die Quellen hinterherhinken
        h, g = self.HEUTE, self.GESTERN
        self.assertIsNone(self.ht(self.markt(dax=g, basis=g), self.zert(g), h, self.ABEND))
        self.assertIsNone(self.ht(self.markt(dax=g), None, h, self.ABEND))

    def test_vor_schluss_der_neueste_zeuge(self):
        # Dienstag 01:51 nach einem Montag: alle Quellen zeigen noch den Montag
        h, g = self.HEUTE, self.GESTERN
        self.assertEqual(self.ht(self.markt(dax=g, basis=g), None, h, self.NACHT), g)
        self.assertEqual(self.ht(self.markt(dax=g), None, h, self.NACHT), g)
        # DAX und Basiswert aus einem veralteten Zwischenspeicher: der Preis des Zertifikats zeigt den Montag
        vorgestern = date(2026, 12, 2)
        self.assertEqual(self.ht(self.markt(dax=vorgestern, basis=vorgestern), self.zert(g), h, self.NACHT), g)

    def test_vontobel_zertifikat_bringt_den_basiswert_als_zeugen_mit(self):
        h, g = self.HEUTE, self.GESTERN
        zert = {"quelle": "vontobel", "preis": {"zeit": datetime(2026, 12, 2, 17, 29, tzinfo=BERLIN)},
                "basis": {"2026-12-02": 189.13, "2026-12-03": 186.29}}
        self.assertEqual(self.ht(self.markt(), zert, h, self.NACHT), g)

    def test_emittenten_zeugen(self):
        # J.P. Morgan und UniCredit: Tag des 17:30-Kurses und Stand des Briefkurses; onvista: Snapshot
        samstag, f = date(2026, 12, 5), self.HEUTE
        for zert in ({"quelle": "unicredit", "schluss": {"2026-12-04": 156.76}, "brief": None},
                     {"quelle": "jpmorgan", "schluss": {}, "brief": {"z_brief": 139.95, "datum": f}},
                     {"quelle": "onvista.de", "snapshot": {"datum_berlin": f}}):
            self.assertEqual(self.ht(self.markt(), zert, samstag, self.NACHT), f, zert["quelle"])
        self.assertIsNone(self.ht(self.markt(), {"quelle": "jpmorgan", "schluss": {}, "brief": None}, samstag,
                                  self.NACHT))

    def test_wochenende(self):
        samstag, sonntag = date(2026, 12, 5), date(2026, 12, 6)
        self.assertEqual(self.ht(self.markt(dax=self.HEUTE), self.zert(self.HEUTE), samstag, self.ABEND), self.HEUTE)
        self.assertEqual(self.ht(self.markt(dax=self.HEUTE), None, sonntag, self.NACHT), self.HEUTE)
        self.assertEqual(self.ht(self.markt(), self.zert(self.HEUTE), sonntag, self.NACHT), self.HEUTE)  # ohne DAX
        self.assertEqual(self.ht(self.markt(dax=self.GESTERN), self.zert(self.HEUTE), samstag, self.NACHT),
                         self.HEUTE)                                                  # neuester Zeuge
        self.assertIsNone(self.ht(self.markt(dax=samstag), None, samstag, self.ABEND))  # nie heute am Wochenende
        self.assertIsNone(self.ht(self.markt(), self.zert(samstag), samstag, self.ABEND))

    def test_feiertage_nach_kalender(self):
        # 24.12.2026 (Donnerstag): Vontobel stellt Preise, Xetra ruht; der 23.12. bleibt der letzte Handelstag
        heiligabend, vortag = date(2026, 12, 24), date(2026, 12, 23)
        for zeit in (self.NACHT, self.ABEND):
            self.assertEqual(self.ht(self.markt(dax=vortag), self.zert(heiligabend), heiligabend, zeit), vortag)
        self.assertIsNone(self.ht(self.markt(), self.zert(heiligabend), date(2026, 12, 25), self.NACHT))
        self.assertEqual(self.ht(self.markt(dax=vortag), self.zert(heiligabend), date(2026, 12, 28), self.NACHT),
                         vortag)


class TestTeilergebnisse(MitConfig):
    def test_sperre_beim_dax_speichert_kurse_und_basiswert(self):
        self.assertEqual(self.lauf(Router(fehler={"/indices/": 429}), jetzt=ABEND), 1)
        z = self.zeilen()["2026-12-03"]
        self.assertEqual((z["z_geld"], z["basis"], z["dax"]), ("146.27", "186.29", ""))
        st = self.status(VONTOBEL_ISIN)
        self.assertFalse(st["ok"])
        self.assertIn("onvista (Indizes)", st["meldung"])
        self.assertNotIn("abruf", self.json("daten", VONTOBEL_ISIN, "meta.json"))
        r2 = Router()
        self.assertEqual(self.lauf(r2, jetzt=SPAETER), 0, self.out)
        self.assertTrue(any("/indices/" in u for u in r2.urls))

    def test_aktien_gesperrt_vontobel_zertifikat_ist_vollstaendig(self):
        # Stand 04.12.2026 abends: onvista lehnt Zertifikate und Aktien ab, Indizes liefert es
        r = RouterHeute(fehler={"/derivatives/": 429, "/stocks/": 429})
        self.assertEqual(self.lauf(r, jetzt=ABEND), 0, self.out)
        heute = self.zeilen()["2026-12-04"]
        self.assertTrue(all(heute[k] for k in ("z_geld", "z_brief", "basis", "dax")), heute)
        self.assertEqual(sum("/stocks/" in u for u in r.urls), 0)

    def test_vontobel_gesperrt_basiswert_kommt_von_onvista(self):
        self.lauf(Router(), jetzt=datetime(2026, 12, 3, 18, 40, tzinfo=BERLIN))   # Stammdaten liegen vor
        r = RouterHeute(fehler={"markets.vontobel.com": 429})
        self.assertEqual(self.lauf(r, jetzt=ABEND), 1)
        self.assertEqual(self.zeilen()["2026-12-04"]["basis"], "212.75")
        self.assertIn("Vontobel", self.status(VONTOBEL_ISIN)["meldung"])



class TestBasiswertVontobel(MitConfig):
    """SAP für Zertifikate anderer Emittenten von Vontobel (Wert vor 17:30), onvista (Aktien) nur als Ersatz."""

    ZERTIFIKATE = [CONFIG, VT]

    def test_basiswert_von_vontobel_ersetzt_onvista_und_braucht_keine_aktienanfrage(self):
        self.lauf(Router(), jetzt=datetime(2026, 12, 3, 18, 40, tzinfo=BERLIN))   # Stammdaten, Basiswert von onvista
        self.assertEqual(self.zeilen(JPM)["2026-11-03"]["basis"], "206.65")       # onvista-Schluss
        r = RouterSap(fehler={"/derivatives/": 429, "/stocks/": 429, JPM_SEITE: 429})
        self.lauf(r, jetzt=ABEND)
        z = self.zeilen(JPM)
        self.assertEqual((z["2026-12-03"]["basis"], z["2026-12-04"]["basis"]), ("186.29", "190.72"))
        self.assertEqual(z["2026-12-04"]["basis"], self.zeilen()["2026-12-04"]["basis"])   # wie beim Vontobel-Zertifikat
        self.assertEqual(z["2026-11-03"]["basis"], "206.23")                    # Vontobel ersetzt ihn
        self.assertEqual(z["2026-12-04"]["dax"], "25919.73")
        self.assertEqual(sum("/stocks/" in u for u in r.urls), 0)
        self.assertEqual(sum("/underlyings/search" in u for u in r.urls), 1)

    def test_vontobel_kennt_den_basiswert_nicht_dann_onvista(self):
        r = RouterDax()                                    # Suche liefert nichts (204)
        self.assertEqual(self.lauf(r, jetzt=ABEND), 0, self.out)
        self.assertEqual(self.zeilen(JPM)["2026-12-04"]["basis"], "212.75")   # Xetra-Schluss aus dem Snapshot
        self.assertEqual(sum("/stocks/" in u for u in r.urls), 1)

    def test_handelstag_aus_dem_vontobel_basiswert(self):
        markt = {"dax": None, "basis": {"quelle": "vontobel", "kurse": {}, "tag": "2026-12-04"}}
        self.assertEqual(lauf._handelstag(markt, None, date(2026, 12, 4), ABEND), date(2026, 12, 4))
        self.assertIsNone(lauf._letzter_tag({"quelle": "vontobel", "kurse": {}, "tag": None}))


class RouterJPMorgan(RouterSap):
    """Wie RouterSap, dazu die J.P.-Morgan-Seiten (Testdaten vom 05.12.2026, Minutenreihe bis 18:40)."""

    def __init__(self, **kw):
        from tracker.test_jpmorgan import Router as JpmRouter
        super().__init__(**kw)
        self.jpm = JpmRouter(fehler=self.fehler)

    def __call__(self, req, timeout=None):
        if req.full_url.startswith("https://www.jpmorgan-zertifikate.de/"):
            self.urls.append(req.full_url)
            return self.jpm(req, timeout)
        return super().__call__(req, timeout)


META_JPM = {"produkt": {"isin": JPM, "wkn": "JE3NTM", "name": "DISCOUNT CERTIFICATE AUF SAP SE",
                        "emittent": "J.P. Morgan", "cap": 142.5, "bezug": 1.0, "faellig": "2027-03-19",
                        "basis_name": "SAP", "basis_isin": "DE0007164600", "basis_art": "STOCK"},
            "quelle": "onvista.de"}


class TestJPMorgan(MitConfig):
    """J.P.-Morgan-Zertifikat, wenn onvista Zertifikate und Aktien ablehnt (Lage am 04./05.12.2026)."""

    ZERTIFIKATE = [CONFIG]

    def setUp(self):
        super().setUp()
        ordner = self.pfad("daten", JPM)
        ordner.mkdir(parents=True)
        (ordner / "meta.json").write_text(json.dumps(META_JPM), encoding="utf-8")

    def test_kurse_von_jpmorgan_tag_vollstaendig(self):
        r = RouterJPMorgan(fehler={"/derivatives/": 429, "/stocks/": 429})
        self.assertEqual(self.lauf(r, jetzt=ABEND), 0, self.out)
        z = self.zeilen(JPM)
        heute = z["2026-12-04"]
        self.assertEqual((heute["z_geld"], heute["z_brief"], heute["z_quelle"]), ("139.75", "139.93", "emittent"))
        self.assertEqual((heute["basis"], heute["dax"]), ("190.72", "25919.73"))
        self.assertEqual((z["2026-12-03"]["z_geld"], z["2026-12-03"]["z_quelle"]), ("139.53", "historie"))
        st = self.status(JPM)
        self.assertTrue(st["ok"])
        self.assertIn("Kurse von J.P. Morgan", st["meldung"])
        meta = self.json("daten", JPM, "meta.json")
        self.assertEqual((meta["quelle"], meta["abruf"]["handelstag"]), ("jpmorgan", "2026-12-04"))
        self.assertAlmostEqual(meta["kennzahlen"]["max_ertrag_eur"], 142.5 - 139.75, places=6)
        # Tag vollständig: ein späterer Lauf fragt niemanden mehr
        r2 = RouterJPMorgan(fehler={"/derivatives/": 429, "/stocks/": 429})
        self.assertEqual(self.lauf(r2, jetzt=SPAETER), 0, self.out)
        self.assertFalse(any("jpmorgan" in u or "onvista" in u for u in r2.urls), r2.urls)

    def test_brief_von_einem_anderen_tag_zaehlt_nicht(self):
        r = RouterJPMorgan(fehler={"/derivatives/": 429, "/stocks/": 429})
        r.jpm.seite = (DATEN / "jpmorgan_produkt.html").read_bytes().replace(b"04.12.2026", b"03.12.2026")
        self.lauf(r, jetzt=ABEND)
        heute = self.zeilen(JPM)["2026-12-04"]
        self.assertEqual((heute["z_geld"], heute["z_brief"]), ("139.75", ""))


UC = "DE000UN3TQH3"
META_UC = {"produkt": {"isin": UC, "wkn": "UN3TQH", "name": "DISCOUNT ZERTIFIKAT AUF SAP SE", "emittent": "UniCredit",
                       "cap": 160.0, "bezug": 1.0, "faellig": "2027-02-26", "basis_name": "SAP",
                       "basis_isin": "DE0007164600", "basis_art": "STOCK"}, "quelle": "onvista.de"}


class RouterUniCredit(RouterSap):
    """Wie RouterSap, dazu die UniCredit-Seiten (Testdaten vom 05.12.2026, Minutenreihe bis 18:40) und gettex
    (dateien: Name → gzip-Inhalt; unbekannte Dateien: 404)."""

    def __init__(self, dateien=None, **kw):
        from tracker.test_unicredit import Router as UcRouter
        super().__init__(**kw)
        self.uc = UcRouter(fehler=self.fehler)
        self.dateien = dateien or {}

    def __call__(self, req, timeout=None):
        url = req.full_url
        if "erdk.bayerische-boerse.de" not in url:
            return super().__call__(req, timeout)
        from tracker.test_gettex import BytesAntwort
        self.urls.append(url)
        for teil, code in self.fehler.items():
            if teil in url:
                raise urllib.error.HTTPError(url, code, "x", {}, io.BytesIO(b""))
        name = url.rsplit("/", 1)[-1]
        if name not in self.dateien:
            raise urllib.error.HTTPError(url, 404, "x", {}, io.BytesIO(b""))
        return BytesAntwort(self.dateien[name])

    def antwort(self, url):
        if url.startswith("https://www.onemarkets.de/"):
            return self.uc(type("Req", (), {"full_url": url})()).read()
        return super().antwort(url)


class TestUniCredit(MitConfig):
    ZERTIFIKATE = [{"isin": UC, "start": "2026-11-10", "wochen": 10}]

    def setUp(self):
        super().setUp()
        ordner = self.pfad("daten", UC)
        ordner.mkdir(parents=True)
        (ordner / "meta.json").write_text(json.dumps(META_UC), encoding="utf-8")

    def test_onvista_sperrt_kurse_kommen_von_unicredit(self):
        # Lage am 04./05.12.2026: onvista lehnt Zertifikate und Aktien ab
        r = RouterUniCredit(fehler={"/derivatives/": 429, "/stocks/": 429})
        self.assertEqual(self.lauf(r, jetzt=ABEND), 0, self.out)
        z = self.zeilen(UC)
        self.assertEqual((z["2026-12-04"]["z_geld"], z["2026-12-04"]["z_quelle"]), ("156.76", "emittent"))
        self.assertEqual((z["2026-12-03"]["z_geld"], z["2026-12-03"]["z_quelle"]), ("156.13", "historie"))
        self.assertEqual(z["2026-12-04"]["dax"], "25919.73")             # DAX von Vontobel wie bei allen
        self.assertEqual((z["2026-12-03"]["basis"], z["2026-12-04"]["basis"]), ("186.29", "190.72"))   # SAP ebenso
        self.assertEqual(sum("/stocks/" in u for u in r.urls), 0)
        st = self.status(UC)
        self.assertTrue(st["ok"])
        self.assertIn("Kurse von UniCredit", st["meldung"])
        meta = self.json("daten", UC, "meta.json")
        self.assertEqual(meta["quelle"], "unicredit")
        self.assertAlmostEqual(meta["kennzahlen"]["max_ertrag_eur"], 160.0 - 156.76, places=6)
        self.assertEqual(meta["abruf"]["handelstag"], "2026-12-04")

    def test_am_samstag_holt_der_lauf_den_freitag_nach(self):
        # Lage am 05.12.2026: Die Minutenreihe zeigt den 04.12., beschriftet mit "2026-12-05"; die Produktseite nennt
        # Brief und Stand vom 04.12. Ein Lauf am Samstag trägt Geldkurs 17:30 und Brief des Freitags nach.
        from tracker.test_unicredit import intraday_bis
        r = RouterUniCredit(fehler={"/derivatives/": 429, "/stocks/": 429})
        r.uc.intraday = intraday_bis(datetime(2026, 12, 4, 23, 59, tzinfo=BERLIN), "2026-12-05")
        self.assertEqual(self.lauf(r, jetzt=datetime(2026, 12, 5, 12, 29, tzinfo=BERLIN)), 0, self.out)
        z = self.zeilen(UC)
        self.assertNotIn("2026-12-05", z)
        freitag = z["2026-12-04"]
        self.assertEqual((freitag["z_geld"], freitag["z_brief"], freitag["z_quelle"]), ("156.76", "156.66", "emittent"))
        self.assertEqual((freitag["basis"], freitag["dax"]), ("190.72", "25919.73"))
        self.assertTrue(any("intraday=true" in u for u in r.urls))
        self.assertIn("kein Handelstag, letzter Handelstag 2026-12-04", self.status(UC)["meldung"])
        # Tag vollständig: Später am Samstag fragt niemand mehr, auch nicht nach 17:35
        r2 = RouterUniCredit(fehler={"/derivatives/": 429, "/stocks/": 429})
        self.lauf(r2, jetzt=datetime(2026, 12, 5, 19, 0, tzinfo=BERLIN))
        self.assertEqual(r2.urls, [])

    def test_falsch_beschriftete_minutenreihe_ohne_passenden_stand_zaehlt_nicht(self):
        from tracker.test_unicredit import intraday_bis
        r = RouterUniCredit(fehler={"/derivatives/": 429, "/stocks/": 429})
        r.uc.intraday = intraday_bis(datetime(2026, 12, 4, 23, 59, tzinfo=BERLIN), "2026-12-05")
        r.uc.seite = (DATEN / "unicredit_produkt.html").read_bytes().replace(b"156,47", b"156,40")
        self.lauf(r, jetzt=datetime(2026, 12, 5, 12, 29, tzinfo=BERLIN))
        z = self.zeilen(UC)
        self.assertNotIn("2026-12-05", z)
        self.assertNotEqual(z.get("2026-12-04", {}).get("z_quelle", ""), "emittent")

    def test_beide_lehnen_ab_status_rot_mit_beiden_gruenden(self):
        r = RouterUniCredit(fehler={"/derivatives/": 429, "onemarkets.de": 429})
        self.assertEqual(self.lauf(r, jetzt=ABEND), 1)
        st = self.status(UC)
        self.assertFalse(st["ok"])
        self.assertIn("onvista (Zertifikate)", st["meldung"])
        self.assertIn("UniCredit", st["meldung"])


GETTEX_1630 = "pretrade.20261204.16.30.mund.csv.gz"


class TestGettex(MitConfig):
    """Lage am 08.12.2026: onvista lehnt Zertifikate ab (429), onemarkets.de ebenfalls (403). Der Quote 17:30 kommt
    dann von gettex (verzögerte Vorhandelsdaten der Börse)."""
    ZERTIFIKATE = TestUniCredit.ZERTIFIKATE

    def setUp(self):
        super().setUp()
        ordner = self.pfad("daten", UC)
        ordner.mkdir(parents=True)
        (ordner / "meta.json").write_text(json.dumps(META_UC), encoding="utf-8")

    def dateien(self):
        from tracker.test_gettex import datei
        return {GETTEX_1630: datei("DE0007164600,16:29:59.9,EUR,190.86,700,190.92,700",
                                   "DE000UN3TQH3,16:29:40.5,EUR,156.74,15000,156.78,15000")}

    def test_onvista_und_unicredit_sperren_kurse_kommen_von_gettex(self):
        r = RouterUniCredit(dateien=self.dateien(), fehler={"/derivatives/": 429, "/stocks/": 429, "onemarkets.de": 403})
        self.assertEqual(self.lauf(r, jetzt=ABEND), 0, self.out)
        freitag = self.zeilen(UC)["2026-12-04"]
        self.assertEqual((freitag["z_geld"], freitag["z_brief"], freitag["z_quelle"]), ("156.74", "156.78", "emittent"))
        self.assertEqual((freitag["basis"], freitag["dax"]), ("190.72", "25919.73"))
        st = self.status(UC)
        self.assertTrue(st["ok"], st)
        self.assertIn("Kurse von gettex, weil onvista und UniCredit nicht lieferten", st["meldung"])
        meta = self.json("daten", UC, "meta.json")
        self.assertEqual((meta["quelle"], meta["abruf"]["handelstag"]), ("gettex", "2026-12-04"))
        self.assertEqual(sum("onemarkets.de" in u for u in r.urls), 1)      # nach der Sperre keine weitere Anfrage
        # Tag vollständig: Ein späterer Lauf fragt niemanden mehr
        r2 = RouterUniCredit(dateien=self.dateien(), fehler={"/derivatives/": 429, "onemarkets.de": 403})
        self.lauf(r2, jetzt=SPAETER)
        self.assertEqual(r2.urls, [])

    def test_unicredit_liefert_gettex_bleibt_unberuehrt(self):
        r = RouterUniCredit(dateien=self.dateien(), fehler={"/derivatives/": 429, "/stocks/": 429})
        self.assertEqual(self.lauf(r, jetzt=ABEND), 0, self.out)
        self.assertEqual(self.json("daten", UC, "meta.json")["quelle"], "unicredit")
        self.assertFalse(any("bayerische-boerse" in u for u in r.urls))

    def test_alle_drei_lehnen_ab_status_rot_mit_allen_gruenden(self):
        r = RouterUniCredit(fehler={"/derivatives/": 429, "onemarkets.de": 403, "bayerische-boerse": 429})
        self.assertEqual(self.lauf(r, jetzt=ABEND), 1)
        st = self.status(UC)
        self.assertFalse(st["ok"])
        for quelle in ("onvista (Zertifikate)", "UniCredit", "gettex"):
            self.assertIn(quelle, st["meldung"])


FREITAG_UTC = int(datetime(2026, 12, 4, tzinfo=ZoneInfo("UTC")).timestamp() * 1000)


class RouterNacht(RouterDax):
    """Wie RouterDax, aber nach dem Freitag: Die Tagesreihe von Vontobel führt den 04.12. schon (so am 05.12.2026
    um 01:51: Geld 146,73, SAP 190,72). preis: anderer letzter Preis (dict) oder None für die Testdaten."""

    def __init__(self, preis=None, **kw):
        super().__init__(**kw)
        self.preis = preis

    def vontobel(self, url):
        if self.preis is not None and "/prices/" in url and VONTOBEL_ISIN in url:
            return json.dumps(self.preis).encode("utf-8")
        b = super().vontobel(url)
        if "/detail/4" in url and VONTOBEL_ISIN in url:
            d = json.loads(b)
            for s in d["payload"]["series"]:
                s["points"].insert(0, {"timestamp": FREITAG_UTC, **({"bid": 146.73} if s.get("isProduct")
                                                                     else {"close": 190.72})})
            return json.dumps(d).encode("utf-8")
        return b


class TestNachholen(MitConfig):
    """GitHub startet die Abendläufe oft erst nachts oder am nächsten Tag. Die Quellen zeigen die Kurse des letzten
    Handelstags bis zum nächsten Handelsbeginn; ein später Lauf trägt sie für diesen Tag nach."""

    def test_vontobel_lauf_in_der_nacht_zum_samstag(self):
        # Kein Abendlauf am Freitag; erster Lauf Samstag 01:51 (wie am 05.12.2026). Vontobel zeigt noch den letzten
        # Preis vom Freitag (Testdaten: 17:36, Brief 147,04).
        self.assertEqual(self.lauf(RouterNacht(), jetzt=datetime(2026, 12, 5, 1, 51, tzinfo=BERLIN)), 0, self.out)
        freitag = self.zeilen()["2026-12-04"]
        self.assertEqual((freitag["z_geld"], freitag["z_brief"], freitag["z_quelle"]), ("146.73", "147.04", "emittent"))
        self.assertEqual((freitag["basis"], freitag["dax"]), ("190.72", "25919.73"))
        self.assertNotIn("2026-12-05", self.zeilen())
        self.assertIn("kein Handelstag", self.status(VONTOBEL_ISIN)["meldung"])
        r2 = RouterNacht()
        self.lauf(r2, jetzt=datetime(2026, 12, 5, 12, 37, tzinfo=BERLIN))
        self.assertEqual(r2.urls, [])                                    # Freitag vollständig

    def test_vontobel_lauf_am_montag_frueh_holt_den_freitag_nach(self):
        montag = datetime(2026, 12, 7, 3, 47, tzinfo=BERLIN)
        self.assertEqual(self.lauf(RouterNacht(), jetzt=montag), 0, self.out)
        z = self.zeilen()
        self.assertEqual((z["2026-12-04"]["z_brief"], z["2026-12-04"]["z_quelle"]), ("147.04", "emittent"))
        self.assertEqual(z.get("2026-12-07", {}).get("z_geld", ""), "")   # vor Schluss nichts von heute
        self.assertIn("Kurse bis zum letzten Handelstag (2026-12-04) gespeichert", self.status(VONTOBEL_ISIN)["meldung"])

    def test_brief_eines_anderen_tags_zaehlt_nicht(self):
        # Der letzte Preis ist schon von Montag: Der Freitag bekommt keinen Brief davon
        r = RouterNacht(preis={"latestTimestamp": "2026-12-07T08:05:00+00:00", "bid": 147.1, "ask": 147.2})
        self.lauf(r, jetzt=datetime(2026, 12, 7, 3, 47, tzinfo=BERLIN))
        self.assertEqual(self.zeilen()["2026-12-04"]["z_brief"], "")

    def test_unvollstaendiger_freitag_wird_nach_einer_stunde_erneut_versucht(self):
        # Samstag 12:37: Der letzte Preis ist alt (Donnerstag), also kein Brief für Freitag. Ein Lauf kurz danach
        # wartet, einer nach über einer Stunde versucht es erneut und schließt den Freitag ab.
        alt = {"latestTimestamp": "2026-12-03T16:29:00+00:00", "bid": 146.27, "ask": 146.61}
        self.lauf(RouterNacht(preis=alt), jetzt=datetime(2026, 12, 5, 12, 37, tzinfo=BERLIN))
        self.assertEqual(self.zeilen()["2026-12-04"]["z_brief"], "")
        r2 = RouterNacht()
        self.lauf(r2, jetzt=datetime(2026, 12, 5, 13, 10, tzinfo=BERLIN))
        self.assertEqual(r2.urls, [])
        r3 = RouterNacht()
        self.lauf(r3, jetzt=datetime(2026, 12, 5, 13, 40, tzinfo=BERLIN))
        self.assertTrue(r3.urls)
        self.assertEqual(self.zeilen()["2026-12-04"]["z_brief"], "147.04")


class RouterSonntag(RouterSap):
    """Lage am 06.12.2026 um 00:50: Vontobel liefert leere Kursreihen (Zertifikate, DAX, SAP), aber noch den letzten
    Preis vom Freitag (17:29:59); onvista lehnt Zertifikate, Aktien und Indizes ab; J.P. Morgan und UniCredit zeigen
    den Freitag (UniCredit beschriftet seine Minutenreihe mit dem Sonntag)."""

    LEER = json.dumps({"payload": {"series": []}, "isSuccess": True, "errorCode": "00000"}).encode()
    PREIS = {"latestTimestamp": "2026-12-04T16:29:59+00:00", "latest": 146.73, "bid": 146.73, "ask": 146.79}

    def __init__(self, **kw):
        from tracker.test_jpmorgan import Router as JpmRouter
        from tracker.test_unicredit import Router as UcRouter
        from tracker.test_unicredit import intraday_bis
        super().__init__(fehler={"/derivatives/": 429, "/stocks/": 429, "/indices/": 429}, **kw)
        self.jpm = JpmRouter(fehler=self.fehler)
        self.uc = UcRouter(intraday=intraday_bis(datetime(2026, 12, 4, 23, 59, tzinfo=BERLIN), "2026-12-06"),
                           fehler=self.fehler)

    def vontobel(self, url):
        if "/charts/" in url:
            return self.LEER
        if "/prices/" in url and VONTOBEL_ISIN in url:
            return json.dumps(self.PREIS).encode("utf-8")
        return super().vontobel(url)

    def antwort(self, url):
        if url.startswith("https://www.onemarkets.de/"):
            return self.uc(type("Req", (), {"full_url": url})()).read()
        return super().antwort(url)

    def __call__(self, req, timeout=None):
        if req.full_url.startswith("https://www.jpmorgan-zertifikate.de/"):
            self.urls.append(req.full_url)
            return self.jpm(req, timeout)
        return super().__call__(req, timeout)


class TestOhneDax(MitConfig):
    """06.12.2026, 00:50: Ohne DAX erkannte der Lauf den Handelstag nicht und holte den Freitag nicht nach.
    Die Kurse der Emittenten zeigen den letzten Handelstag ebenso."""

    ZERTIFIKATE = [CONFIG, {"isin": UC, "start": "2026-11-10", "wochen": 10}, VT]
    SONNTAG = datetime(2026, 12, 6, 0, 50, tzinfo=BERLIN)

    def setUp(self):
        super().setUp()
        for isin, meta in ((JPM, META_JPM), (UC, META_UC)):
            ordner = self.pfad("daten", isin)
            ordner.mkdir(parents=True)
            (ordner / "meta.json").write_text(json.dumps(meta), encoding="utf-8")

    def test_freitag_wird_trotzdem_abgeschlossen(self):
        r = RouterSonntag()
        self.assertEqual(self.lauf(r, jetzt=self.SONNTAG), 1, self.out)        # DAX und SAP fehlen: rot
        for isin, geld, brief in ((UC, "156.76", "156.66"), (JPM, "139.75", "139.93"),
                                  (VONTOBEL_ISIN, "146.73", "146.79")):
            freitag = self.zeilen(isin)["2026-12-04"]
            self.assertEqual((freitag["z_geld"], freitag["z_brief"], freitag["z_quelle"]), (geld, brief, "emittent"),
                             isin)
            self.assertNotIn("2026-12-06", self.zeilen(isin))
        self.assertIn("DAX", self.status(UC)["meldung"])
        self.assertIn("leere Kursreihe", self.status(VONTOBEL_ISIN)["meldung"])

    def test_vorhandene_zeile_bekommt_brief_und_17_30_kurs(self):
        # Stand in main am 06.12.2026: Freitag mit Basiswert und DAX, aber ohne Brief bzw. nur mit dem Abendkurs
        kopf = "datum,z_geld,z_brief,z_quelle,basis,dax,delta,theta_tag,iv\n"
        for isin, zeile in ((UC, "2026-12-04,,,,190.72,25919.73,,,"),
                            (JPM, "2026-12-04,139.63,,historie,190.72,25919.73,,,"),
                            (VONTOBEL_ISIN, "2026-12-04,146.73,,emittent,190.72,25919.73,,,")):
            self.pfad("daten", isin).mkdir(parents=True, exist_ok=True)
            self.pfad("daten", isin, "kurse.csv").write_text(kopf + zeile + "\n", encoding="utf-8")
        self.lauf(RouterSonntag(), jetzt=self.SONNTAG)
        for isin in (UC, JPM, VONTOBEL_ISIN):
            freitag = self.zeilen(isin)["2026-12-04"]
            self.assertTrue(all(freitag[k] for k in ("z_geld", "z_brief", "basis", "dax")), (isin, freitag))
            self.assertEqual(freitag["z_quelle"], "emittent")
        self.assertEqual(self.zeilen(JPM)["2026-12-04"]["z_geld"], "139.75")     # 17:30 statt Abendkurs


class TestNachholenRegel(unittest.TestCase):
    """lauf.schon_erledigt mit gespeichertem letzten Abruf (Zeit und Handelstag)."""

    VOLL = {"datum": "2026-12-04", "z_geld": 146.72, "z_brief": 147.04, "z_quelle": "emittent", "basis": 190.72,
            "dax": 25919.73}
    OFFEN = {**VOLL, "z_brief": None}

    def erledigt(self, zeile, zuletzt, jetzt, handelstag="2026-12-04"):
        meta = {"abruf": {"datum": zuletzt.date().isoformat(), "handelstag": handelstag, "zeit": zuletzt.isoformat()}}
        return lauf.schon_erledigt({"2026-12-04": zeile}, meta, jetzt)

    def test_samstag(self):
        def t(h, m):
            return datetime(2026, 12, 5, h, m, tzinfo=BERLIN)
        self.assertTrue(self.erledigt(self.OFFEN, t(12, 37), t(13, 20)))     # Läufe kommen gebündelt: warten
        self.assertFalse(self.erledigt(self.OFFEN, t(12, 37), t(13, 40)))    # nach einer Stunde erneut
        self.assertTrue(self.erledigt(self.VOLL, t(12, 37), t(13, 40)))      # vollständig: nichts zu tun
        self.assertTrue(self.erledigt(self.VOLL, t(12, 37), t(19, 0)))       # am Wochenende auch nicht ab 17:35
        self.assertTrue(self.erledigt(self.OFFEN, t(19, 0), t(19, 30)))
        self.assertFalse(self.erledigt(self.OFFEN, t(19, 0), t(20, 5)))
        self.assertFalse(self.erledigt(self.OFFEN, t(12, 37), t(19, 0), handelstag=None))   # unklar: erneut

    def test_werktag(self):
        def m(h, mi):
            return datetime(2026, 12, 7, h, mi, tzinfo=BERLIN)
        self.assertFalse(self.erledigt(self.OFFEN, m(1, 47), m(4, 13)))      # Montag früh: Freitag noch offen
        self.assertTrue(self.erledigt(self.OFFEN, m(1, 47), m(2, 13)))
        self.assertTrue(self.erledigt(self.VOLL, m(1, 47), m(4, 13)))
        # Heute wird gehandelt: vor Schluss ein Abruf, ab 17:35 wieder (heute noch unvollständig)
        self.assertTrue(self.erledigt(self.OFFEN, m(10, 0), m(12, 0), handelstag="2026-12-07"))
        self.assertFalse(self.erledigt(self.VOLL, m(10, 0), m(17, 50), handelstag="2026-12-07"))
        self.assertFalse(self.erledigt(self.VOLL, m(18, 40), m(19, 30), handelstag="2026-12-07"))
        # Feiertag (Werktag ohne Handel): nach Schluss steht er fest
        self.assertTrue(self.erledigt(self.VOLL, m(18, 40), m(19, 30)))


if __name__ == "__main__":
    import unittest
    unittest.main()
