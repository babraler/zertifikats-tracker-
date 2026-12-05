"""Tests für lauf.py mit mehreren Quellen: Vontobel-Kurse, Sperren je Quelle, Teilergebnisse (Netz gemockt)."""
import json
import unittest
from datetime import date, datetime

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
    """Der DAX entscheidet; ein früherer Tag braucht zwei Zeugen."""

    HEUTE, GESTERN = date(2026, 12, 4), date(2026, 12, 3)

    def markt(self, dax=None, basis=None):
        return {"dax": {"tag": dax.isoformat()} if dax else None,
                "basis": {"snapshot": {"datum_berlin": basis}} if basis else None}

    def zert(self, tag):
        return {"quelle": "vontobel", "preis": {"zeit": datetime.combine(tag, datetime.min.time(), BERLIN)}}

    def test_regeln(self):
        h, g = self.HEUTE, self.GESTERN
        self.assertEqual(lauf._handelstag(self.markt(dax=h), None, h), h)
        self.assertIsNone(lauf._handelstag(self.markt(dax=g), self.zert(h), h))      # 24.12.: Preis ja, DAX nein
        self.assertEqual(lauf._handelstag(self.markt(), self.zert(h), h), h)         # ohne DAX genügt der Preis
        self.assertEqual(lauf._handelstag(self.markt(basis=h), None, h), h)          # oder der Basiswert
        self.assertEqual(lauf._handelstag(self.markt(dax=g, basis=g), None, h), g)   # zwei Zeugen: gestern
        self.assertIsNone(lauf._handelstag(self.markt(dax=g), None, h))              # ein Zeuge reicht nicht
        self.assertIsNone(lauf._handelstag(self.markt(), None, h))

    def test_ruhiger_preis_sperrt_keinen_handelstag(self):
        # DAX von heute verspätet, Zertifikat ruhig (Zeitstempel von gestern): kein "kein Handelstag", sonst
        # wäre heute für die übrigen Läufe gesperrt und Brief, Delta, Theta, IV fehlten für immer.
        h, g = self.HEUTE, self.GESTERN
        self.assertIsNone(lauf._handelstag(self.markt(dax=g), self.zert(g), h))

    def test_wochenende(self):
        samstag, sonntag = date(2026, 12, 5), date(2026, 12, 6)
        self.assertEqual(lauf._handelstag(self.markt(dax=self.HEUTE), self.zert(self.HEUTE), samstag), self.HEUTE)
        self.assertEqual(lauf._handelstag(self.markt(dax=self.HEUTE), None, sonntag), self.HEUTE)
        self.assertIsNone(lauf._handelstag(self.markt(dax=samstag), None, samstag))  # nie heute am Wochenende
        self.assertIsNone(lauf._handelstag(self.markt(), self.zert(samstag), samstag))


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
        self.assertEqual(lauf._handelstag(markt, None, date(2026, 12, 4)), date(2026, 12, 4))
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


class TestJPMorgan(MitConfig):
    """J.P.-Morgan-Zertifikat, wenn onvista Zertifikate und Aktien ablehnt (Lage am 04./05.12.2026)."""

    ZERTIFIKATE = [CONFIG]

    def setUp(self):
        super().setUp()
        ordner = self.pfad("daten", JPM)
        ordner.mkdir(parents=True)
        meta = {"produkt": {"isin": JPM, "wkn": "JE3NTM", "name": "DISCOUNT CERTIFICATE AUF SAP SE",
                            "emittent": "J.P. Morgan", "cap": 142.5, "bezug": 1.0, "faellig": "2027-03-19",
                            "basis_name": "SAP", "basis_isin": "DE0007164600", "basis_art": "STOCK"},
                "quelle": "onvista.de"}
        (ordner / "meta.json").write_text(json.dumps(meta), encoding="utf-8")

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
    """Wie RouterSap, dazu die UniCredit-Seiten (Testdaten vom 05.12.2026, Minutenreihe bis 18:40)."""

    def __init__(self, **kw):
        from tracker.test_unicredit import Router as UcRouter
        super().__init__(**kw)
        self.uc = UcRouter(fehler=self.fehler)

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

    def test_am_samstag_kein_kurs_fuer_samstag_und_keiner_aus_der_falsch_beschrifteten_minutenreihe(self):
        r = RouterUniCredit(fehler={"/derivatives/": 429})
        self.assertEqual(self.lauf(r, jetzt=datetime(2026, 12, 5, 19, 0, tzinfo=BERLIN)), 0, self.out)
        z = self.zeilen(UC)
        self.assertNotIn("2026-12-05", z)
        self.assertEqual(z.get("2026-12-04", {}).get("z_geld", ""), "")   # kommt mit der Tagesreihe nach
        self.assertFalse(any("intraday=true" in u for u in r.urls))

    def test_beide_lehnen_ab_status_rot_mit_beiden_gruenden(self):
        r = RouterUniCredit(fehler={"/derivatives/": 429, "onemarkets.de": 429})
        self.assertEqual(self.lauf(r, jetzt=ABEND), 1)
        st = self.status(UC)
        self.assertFalse(st["ok"])
        self.assertIn("onvista (Zertifikate)", st["meldung"])
        self.assertIn("UniCredit", st["meldung"])


if __name__ == "__main__":
    import unittest
    unittest.main()
