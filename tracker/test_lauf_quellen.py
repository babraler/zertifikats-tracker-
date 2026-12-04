"""Tests für lauf.py mit mehreren Quellen: Vontobel-Kurse, Sperren je Quelle, Teilergebnisse (Netz gemockt)."""
import json
from datetime import datetime

from tracker.test_lauf import BERLIN, CONFIG, VONTOBEL_ISIN, Basis, Router

JPM = CONFIG["isin"]
VT = {"isin": VONTOBEL_ISIN, "start": "2026-11-10", "wochen": 10}
ABEND = datetime(2026, 12, 4, 18, 40, tzinfo=BERLIN)
SPAETER = datetime(2026, 12, 4, 19, 30, tzinfo=BERLIN)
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
    def test_kurse_vom_emittenten_ohne_onvista_zertifikatsabruf(self):
        r = Router()
        self.assertEqual(self.lauf(r, jetzt=ABEND), 0, self.out)
        self.assertFalse(any("/derivatives/" in u or "/DERIVATIVE/" in u for u in r.urls))
        z = self.zeilen()
        self.assertEqual((z["2026-12-03"]["z_geld"], z["2026-12-03"]["z_quelle"]), ("146.27", "emittent"))
        self.assertEqual(z["2026-11-09"]["basis"], "211.65")          # Basiswert weiter von onvista
        meta = self.json("daten", VONTOBEL_ISIN, "meta.json")
        self.assertEqual(meta["quelle"], "vontobel")
        self.assertEqual((meta["produkt"]["emittent"], meta["produkt"]["cap"]), ("Vontobel", 150.0))
        self.assertAlmostEqual(meta["kennzahlen"]["max_ertrag_eur"], 150.0 - 146.27, places=6)
        # Basiswert endet in den Testdaten am 09.11.: Discount zum letzten Tag mit beiden Kursen
        z9 = z["2026-11-09"]
        self.assertAlmostEqual(meta["kennzahlen"]["discount_pct"],
                               (1 - float(z9["z_geld"]) / float(z9["basis"])) * 100, places=6)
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
        r2 = RouterHeute(fehler={"/derivatives/": 429})
        self.assertEqual(self.lauf(r2, jetzt=ABEND), 1)
        self.assertEqual(self.zeilen(JPM)["2026-12-04"]["basis"], "212.75")   # Xetra-Schluss aus dem Snapshot
        meta = self.json("daten", JPM, "meta.json")
        self.assertEqual(meta["abruf"], meta_vorher["abruf"])                  # Abruf gilt nicht als erledigt
        self.assertEqual(meta["kennzahlen"], meta_vorher["kennzahlen"])


class TestTeilergebnisse(MitConfig):
    def test_sperre_bei_basiswert_speichert_die_zertifikatskurse(self):
        self.assertEqual(self.lauf(Router(fehler={"/stocks/": 429}), jetzt=ABEND), 1)
        self.assertEqual(self.zeilen()["2026-12-03"]["z_geld"], "146.27")
        st = self.status(VONTOBEL_ISIN)
        self.assertFalse(st["ok"])
        self.assertIn("onvista (Basiswert/DAX)", st["meldung"])
        self.assertNotIn("abruf", self.json("daten", VONTOBEL_ISIN, "meta.json"))
        r2 = Router()
        self.assertEqual(self.lauf(r2, jetzt=SPAETER), 0, self.out)
        self.assertTrue(any("/stocks/" in u for u in r2.urls))


if __name__ == "__main__":
    import unittest
    unittest.main()
