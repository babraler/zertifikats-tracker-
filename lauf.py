"""Einstieg: python lauf.py [--neu-bauen] [--isin ISIN]

Je Zertifikat aus config.json: Kurse (Emittent Vontobel, sonst onvista) → Basiswert (Vontobel oder onvista)
→ DAX (Vontobel, sonst onvista)
→ heutige Zeile → Nachrichten. Quellenwahl, Sperren je Quelle und Marktdaten-Zwischenspeicher: tracker/quellen.py.
Danach entsteht die Ausgabe für alle Zertifikate aus den gespeicherten Daten.
--neu-bauen: ohne Netz, nur Auswertung und Ausgabe.  --isin: nur dieses Zertifikat abrufen.
Ein Fehler bei einem Zertifikat oder einer Quelle hält die anderen nicht auf; was ankam, wird gespeichert
(Exit 1, wenn etwas fehlte).
Alle Pfade liegen relativ zur Projektwurzel (läuft so auch auf dem GitHub-Runner).
"""
import argparse
import hashlib
import json
import sys
import time
from datetime import date, datetime, time as uhrzeit
from pathlib import Path
from zoneinfo import ZoneInfo

from tracker import daten as daten_modul
from tracker import excel, konfig, nachrichten, onvista, quellen, seite, speicher, tagesbericht, vontobel
from tracker.konfig import ConfigFehler

WURZEL = Path(__file__).resolve().parent
BERLIN = ZoneInfo("Europe/Berlin")
NEWS_PAUSE_S = 1.5
ZERT_PAUSE_S = 3.0   # Abstand zwischen zwei Zertifikaten, schont die Quellen
EXIT_OK, EXIT_ABRUF, EXIT_CONFIG = 0, 1, 2
# Xetra-Schluss 17:35 Berlin (Quelle: SPEC, Nachrichtenfenster). Vorher ist der Kurs von heute noch kein Schlusskurs.
# GitHub startet geplante Läufe teils Stunden zu spät (Nov./Dez. 2026: nachts oder am nächsten Vormittag).
XETRA_SCHLUSS = uhrzeit(17, 35)


def lade_config(pfad):
    return konfig.lade_config(pfad)


def vor_schluss(zeit):
    """True vor 17:35 Berlin. Dann zählt ein Lauf nicht als Tagesabruf (kein Snapshot, keine Sperre)."""
    return zeit.astimezone(BERLIN).time() < XETRA_SCHLUSS


def _zeit_letzter_abruf(meta):
    try:
        zeit = datetime.fromisoformat(meta["abruf"]["zeit"])
    except (KeyError, TypeError, ValueError):
        return None
    return zeit if zeit.tzinfo else None


PRODUKT_FELDER = ("isin", "wkn", "name", "emittent", "cap", "bezug", "faellig", "basis_name", "basis_isin", "basis_art")
KENNZAHLEN = ("max_ertrag_eur", "max_ertrag_pct", "discount_pct")


def _meta_neu(meta, zert, produkt, rows, abruf_neu):
    """meta.json nach dem Abruf. abruf_neu nur bei einem Lauf ohne Probleme (sonst versucht es der nächste Lauf)."""
    if zert is None:
        quelle, kennzahlen = meta.get("quelle", quellen.QUELLE_ONVISTA), meta.get("kennzahlen", {})
    else:
        quelle, kennzahlen = zert["quelle"], _kennzahlen(zert, rows)
    p = {k: produkt.get(k) for k in PRODUKT_FELDER}
    p["basis_art"] = p["basis_art"] if p["basis_art"] in onvista.PFADE else None   # unbekannt bleibt offen
    neu = {"produkt": p, "kennzahlen": kennzahlen}
    abruf_meta = abruf_neu or meta.get("abruf")
    if abruf_meta:
        neu["abruf"] = abruf_meta
    neu["quelle"] = quelle
    return neu


def _snapshot_werte(zert, markt, handelstag, zeile):
    """Werte von jetzt für die Zeile des Handelstags. zeile: deren bisheriger Stand (oder None)."""
    werte = {}
    if zert and zert["quelle"] == quellen.QUELLE_ONVISTA and zert["snapshot"]["datum_berlin"] == handelstag:
        werte.update({k: zert["snapshot"][k] for k in ("z_geld", "z_brief", "delta", "theta_tag", "iv")})
    vontobel_heute = zert and zert["quelle"] == quellen.QUELLE_VONTOBEL and \
        zert["preis"]["zeit"].astimezone(BERLIN).date() == handelstag
    if vontobel_heute and zeile and zeile.get("z_geld") is not None:
        # Geldkurs ist der Schlusskurs 17:30 vom Emittenten. Der Briefkurs ist der letzte (Zeit des Abrufs),
        # wie früher beim onvista-Snapshot; Vontobel liefert keinen Briefkurs von 17:30.
        werte["z_brief"] = zert["preis"]["z_brief"]
    brief = zert.get("brief") if zert else None
    if brief and brief["datum"] == handelstag and zeile and zeile.get("z_geld") is not None:
        werte["z_brief"] = brief["z_brief"]       # J.P. Morgan: letzter Briefkurs laut Produktseite, wie bei Vontobel
    for feld in ("basis", "dax"):
        snap = markt[feld].get("snapshot") if markt.get(feld) else None   # nur onvista; Vontobel kommt als Reihe
        # Nach Xetra-Schluss ist "last" ein Nachbörsenwert (prePostTrading): dann zählt der Schlusskurs der Historie.
        if snap and not snap["prepost"] and snap["datum_berlin"] == handelstag:
            werte[feld] = snap["last"]
    return werte


def _kurse_eintragen(rows, zert, markt, start, jetzt):
    heute, ab = jetzt.date().isoformat(), start.isoformat()

    def bis(reihe):
        # Vor Xetra-Schluss wäre ein Wert von heute noch kein Schlusskurs; Tage nach heute gibt es nicht.
        return {d: k for d, k in (reihe or {}).items() if d < heute or (d == heute and not vor_schluss(jetzt))}
    if zert and zert["quelle"] == quellen.QUELLE_VONTOBEL:
        rows = speicher.uebernehme_emittent(rows, bis(zert["kurse"]), ab=ab, basis=bis(zert.get("basis")))
    elif zert:
        rows = speicher.fuelle_historie(rows, {"z": zert["historie"]})
    # DAX und Basiswert von Vontobel (Wert vor 17:30) ersetzen wie die Emittentenkurse: eine einheitliche Reihe
    for feld in ("dax", "basis"):
        w = markt.get(feld)
        if w and w["quelle"] == quellen.QUELLE_VONTOBEL:
            rows = speicher.uebernehme_emittent(rows, {}, ab=ab, **{feld: bis(w["kurse"])})
    return speicher.fuelle_historie(rows, {k: w["historie"] for k, w in markt.items() if w and "historie" in w})


def _kennzahlen(zert, rows):
    if zert["quelle"] != quellen.QUELLE_ONVISTA:   # Emittent: selbst rechnen, wie onvista
        # Maximalertrag zum letzten Zertifikatskurs; Discount zum letzten Tag, an dem auch der Basiswert da ist
        mit_kurs = [rows[d] for d in sorted(rows, reverse=True) if rows[d]["z_geld"] is not None]
        k = vontobel.kennzahlen(zert["produkt"], mit_kurs[0] if mit_kurs else {})
        mit_basis = next((z for z in mit_kurs if z["basis"] is not None), {})
        return {**k, "discount_pct": vontobel.kennzahlen(zert["produkt"], mit_basis)["discount_pct"]}
    return {k: zert["snapshot"][k] for k in KENNZAHLEN}


def _teil(probleme, abruf, *args):
    """Ein Teil des Abrufs. Abruffehler landen in probleme, die übrigen Teile laufen weiter."""
    try:
        return abruf(*args)
    except onvista.AbrufFehler as e:
        probleme.append(str(e))
        return None


def abruf(config, rows, meta, jetzt, sitzung):
    """Netzabruf eines Zertifikats. Was ankommt, wird übernommen, auch wenn ein anderer Teil fehlschlägt.

    Rückgabe (rows, meta, hinweis, probleme); meta ist None, wenn gar nichts ankam.
    """
    heute, probleme = jetzt.date(), []
    start = onvista.historie_start(daten_modul.lauf_start(config), heute)
    zert = _teil(probleme, quellen.lade_zertifikat, sitzung, config["isin"], meta, start)
    produkt = zert["produkt"] if zert else meta.get("produkt")
    if zert is None and not (produkt and produkt.get("basis_isin")):
        return rows, None, "", probleme          # nichts zu speichern: der DAX allein wäre keine Zeile wert
    markt = _markt(sitzung, zert, produkt, start, probleme)
    if zert is None and markt["basis"] is None:
        return rows, None, "", probleme
    rows = _kurse_eintragen(rows, zert, markt, start, jetzt)
    handelstag, hinweis = _handelstag(markt, zert, heute), ""
    if vor_schluss(jetzt):
        # Verspäteter oder früher Lauf: nur Schlusskurse der Vortage. Ein Snapshot jetzt wäre ein Zwischenkurs
        # und würde den Abendlauf sperren, weil die Zeile dann als vollständig gilt.
        hinweis = "Vor Xetra-Schluss: nur Schlusskurse der Vortage gespeichert, die Kurse von heute folgen am Abend."
    elif handelstag == heute:
        if zert and zert["quelle"] in quellen.ERSATZ_QUELLEN:
            # Geldkurs 17:30 vom Emittenten. Erst hier, weil die Minutenreihe von UniCredit das Datum des Dienstes
            # trägt (am Wochenende oder Feiertag den Vortag): Sie zählt nur, wenn heute Handelstag ist.
            rows = speicher.uebernehme_emittent(rows, zert["schluss"], ab=heute.isoformat())
        werte = _snapshot_werte(zert, markt, handelstag, rows.get(heute.isoformat()))
        rows = speicher.fuelle_snapshot(rows, heute.isoformat(), werte)
    elif handelstag is None:
        hinweis = "Handelstag nicht erkennbar, der nächste Lauf versucht es erneut."
    else:
        hinweis = f"Heute ({heute.isoformat()}) kein Handelstag, letzter Handelstag {handelstag}."
    if zert and zert.get("hinweis"):
        hinweis = " ".join(t for t in (zert["hinweis"], hinweis) if t)
    abruf_neu = None if probleme else {"datum": heute.isoformat(), "handelstag": handelstag.isoformat() if handelstag
                                       else None, "zeit": jetzt.isoformat(timespec="seconds")}
    return rows, _meta_neu(meta, zert, produkt, rows, abruf_neu), hinweis, probleme


def _basis_vom_emittenten(zert):
    return bool(zert and zert["quelle"] == quellen.QUELLE_VONTOBEL and zert.get("basis"))


def _markt(sitzung, zert, produkt, start, probleme):
    """DAX und Basiswert (je Vontobel, sonst onvista); den Basiswert nur, wenn das Zertifikat ihn nicht mitbringt."""
    dax = _teil(probleme, quellen.lade_dax, sitzung, start)
    basis = None
    if not _basis_vom_emittenten(zert) and produkt and produkt.get("basis_isin"):
        basis = _teil(probleme, quellen.lade_wert, sitzung, produkt.get("basis_art"), produkt["basis_isin"], start,
                      produkt)
    return {"basis": basis, "dax": dax}


def _letzter_tag(wert):
    """Letzter Tag mit Kursen: onvista aus dem Snapshot, Vontobel aus der Reihe ("tag")."""
    if not wert:
        return None
    if "snapshot" in wert:
        return wert["snapshot"]["datum_berlin"]
    return date.fromisoformat(wert["tag"]) if wert.get("tag") else None


def _handelstag(markt, zert, heute):
    """Der DAX entscheidet: Notiert er heute, ist heute Handelstag (er wird nur an Handelstagen berechnet).

    Ohne DAX genügt ein anderer Zeuge von heute (Basiswert, Vontobel-Preis). Samstag und Sonntag ruht Xetra
    immer, dann gilt der letzte DAX-Tag. Ein früherer Tag an einem Werktag (Feiertag) nur, wenn DAX und
    Basiswert denselben Tag zeigen. Der Vontobel-Preis zählt dafür nicht: sein Zeitstempel bleibt bei
    ruhigem Kurs stehen und würde sonst einen Handelstag als Feiertag sperren. Sonst None, der nächste Lauf versucht
    es erneut. Am 24.12. und 31.12. stellt Vontobel Preise, Xetra ruht: Das ergibt None statt eines falschen
    Handelstags.
    """
    dax = markt.get("dax")
    dax_tag = date.fromisoformat(dax["tag"]) if dax and dax.get("tag") else None
    basis_tag = _letzter_tag(markt.get("basis"))
    vontobel = zert and zert["quelle"] == quellen.QUELLE_VONTOBEL
    preis_tag = zert["preis"]["zeit"].astimezone(BERLIN).date() if vontobel else None
    if heute.weekday() >= 5:
        return dax_tag if dax_tag and dax_tag < heute else None
    if dax_tag == heute or (dax_tag is None and heute in (basis_tag, preis_tag)):
        return heute
    return dax_tag if dax_tag and dax_tag == basis_tag else None


def schon_erledigt(rows, meta, jetzt):
    heute = jetzt.date()
    if speicher.ist_vollstaendig(rows.get(heute.isoformat())):
        return True
    a, zeit = meta.get("abruf", {}), _zeit_letzter_abruf(meta)
    if a.get("datum") != heute.isoformat() or zeit is None:
        return False
    if vor_schluss(zeit):
        # Vor Schluss genügt ein Abruf (nur Historie): verspätete Läufe kommen oft gebündelt, onvista sperrt
        # sonst mit 429. Der erste Lauf ab 17:35 ruft wieder ab.
        return vor_schluss(jetzt)
    # "Kein Handelstag" ist erst nach Xetra-Schluss sicher. Ein Lauf in der Nacht oder am Morgen sieht nur den
    # Vortag und darf den Abendlauf nicht sperren (sonst fehlen Brief, Delta, Theta, IV dieses Tages für immer).
    return a.get("handelstag") not in (None, heute.isoformat())


def hole_nachrichten(config, meta, rows, pfad, heute, fetch, schlafen):
    """Fehlende Schlagzeilen speichern. Fehler hier brechen den Lauf nie ab."""
    try:
        name = meta.get("produkt", {}).get("basis_name") or "Basiswert"
        vorhanden = speicher.lies_nachrichten(pfad)
        neu = nachrichten.sammle(sorted(rows), vorhanden, heute, fetch, name, config["basis_suchbegriff"],
                                 pause=lambda: schlafen(NEWS_PAUSE_S))
        for d, liste in neu.items():
            speicher.haenge_nachrichten_an(pfad, d, liste)
    except Exception as e:  # bewusst breit: Nachrichten sind Beiwerk
        print(f"Hinweis: Nachrichten übersprungen ({type(e).__name__}).")


def _ordner(wurzel, z):
    return wurzel / "daten" / z["isin"]


def _lies_status(ordner):
    s = speicher.lies_meta(ordner / "status.json")
    return bool(s.get("ok", True)), str(s.get("meldung") or "")


def _grund_erledigt(z, rows, meta, jetzt):
    """Text, warum heute kein Abruf nötig ist; None, wenn abgerufen werden soll."""
    if jetzt.date() > daten_modul.lauf_ende(z):
        return f"Laufende erreicht ({daten_modul.lauf_ende(z)}). Keine Abrufe mehr."
    return "heute schon abgerufen." if schon_erledigt(rows, meta, jetzt) else None


def verarbeite(z, wurzel, jetzt, sitzung, schlafen):
    """Ein Zertifikat abrufen und speichern. Rückgabe "erledigt", "abgerufen" oder "fehler".

    "fehler" heißt: mindestens ein Teil fehlte. Was ankam, ist trotzdem gespeichert.
    """
    ordner = _ordner(wurzel, z)
    rows, meta = speicher.lies_kurse(ordner / "kurse.csv"), speicher.lies_meta(ordner / "meta.json")
    grund = _grund_erledigt(z, rows, meta, jetzt)
    if grund:
        print(f"{z['isin']}: {grund}")
        return "erledigt"
    ok, meldung = _abruf_speichern(z, ordner, rows, meta, jetzt, sitzung, schlafen)
    speicher.schreibe_json(ordner / "status.json",
                           {"ok": ok, "meldung": meldung, "letzter_lauf": jetzt.isoformat(timespec="seconds")})
    return "abgerufen" if ok else "fehler"


def _abruf_speichern(z, ordner, rows, meta, jetzt, sitzung, schlafen):
    """Netzabruf und Speichern eines Zertifikats. Rückgabe (ok, meldung)."""
    try:
        rows, meta, hinweis, probleme = abruf(z, rows, meta, jetzt, sitzung)
        if meta is not None:
            speicher.schreibe_kurse(ordner / "kurse.csv", rows)
            speicher.schreibe_meta(ordner / "meta.json", meta)
            fetch = lambda url: sitzung.hole(quellen.NACHRICHTEN, onvista.hole_bytes, url,  # noqa: E731
                                             max_bytes=nachrichten.MAX_RSS_BYTES)
            hole_nachrichten(z, meta, rows, ordner / "nachrichten.jsonl", jetzt.date(), fetch, schlafen)
    except Exception as e:  # bewusst breit: Das Dashboard darf nie "alles gut" zeigen, wenn der Lauf kaputt ist
        probleme, hinweis = [f"Unerwarteter Fehler beim Abruf ({type(e).__name__})."], ""
    if probleme:
        print(f"{z['isin']}: Probleme beim Abruf: {'; '.join(probleme)}")
    return not probleme, "; ".join(probleme) or hinweis


def _daten_je_zertifikat(z, wurzel, jetzt):
    ordner = _ordner(wurzel, z)
    rows, meta = speicher.lies_kurse(ordner / "kurse.csv"), speicher.lies_meta(ordner / "meta.json")
    ok, meldung = _lies_status(ordner)
    news = speicher.lies_nachrichten(ordner / "nachrichten.jsonl")
    d = daten_modul.baue_daten(z, meta, rows, news, jetzt, ok, meldung, _zeit_letzter_abruf(meta))
    speichere_tagesberichte(ordner, d, news)
    return d


def speichere_tagesberichte(ordner, d, news):
    """Zusammenfassung je Handelstag dauerhaft unter daten/<ISIN>/ ablegen. Fehler brechen den Lauf nie ab."""
    p = d["produkt"]
    try:
        neue = tagesbericht.berichte(d["tage"], news, p["basis_name"])
        if neue:
            titel = f"{p['name'] or 'Discount-Zertifikat'} ({p['isin']})"
            tagesbericht.speichere(ordner, neue, titel, p["basis_name"])
    except Exception as e:  # bewusst breit: Berichte sind Beiwerk, Kurse und Ausgabe gehen vor
        print(f"Hinweis: Tagesberichte für {p['isin']} übersprungen ({type(e).__name__}).")


def erzeuge_ausgabe(cfg, jetzt, wurzel):
    aus = wurzel / "ausgabe"
    g = daten_modul.baue_gesamt([_daten_je_zertifikat(z, wurzel, jetzt) for z in cfg["zertifikate"]])
    g["repo"], g["konfig"] = cfg.get("repo"), fingerabdruck(cfg)
    speicher.schreibe_json(aus / "daten.json", g)
    speicher.schreibe_json(aus / "status.json", g["status"])
    try:
        excel.schreibe_gesamt(g, aus / "kurse.xlsx")
    except Exception as e:  # bewusst breit: Excel ist Beiwerk, Dashboard und Status sollen trotzdem entstehen
        print(f"Hinweis: kurse.xlsx konnte nicht geschrieben werden ({type(e).__name__}); ist die Datei geöffnet?")
    seite_ok, seite_meldung = seite.rendere(g, wurzel / "tracker" / "vorlage.html", aus / "index.html")
    if not seite_ok:
        print("Hinweis:", seite_meldung)
    return g


def fingerabdruck(cfg):
    """Ändert sich, sobald sich irgendetwas an config.json ändert (Zertifikate, Wochen, Schwellen, Repo)."""
    return hashlib.sha256(json.dumps(cfg, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()[:16]


def _ausgabe_passt(wurzel, cfg):
    return speicher.lies_meta(wurzel / "ausgabe" / "daten.json").get("konfig") == fingerabdruck(cfg)


def _markt_vorab(ziele, wurzel, jetzt, sitzung):
    """DAX und Basiswerte der offenen Zertifikate vor allen Zertifikatsabrufen holen (bleibt in der Sitzung).

    DAX und Basiswert kommen dabei zuerst von Vontobel; onvista wird nur gefragt, wenn Vontobel nicht liefert.

    Vorsicht: Am 04.12.2026 sah es zuerst so aus, als lehne onvista nach einer 429 auf Zertifikate auch Aktien
    und DAX ab. Belegt ist nur die Sperre je Kategorie; die Reihenfolge schadet nicht und schützt, falls eine
    Sperre doch übergreift. Fehler hier merkt sich die Sitzung, sie landen beim Zertifikat.
    """
    for z in ziele:
        ordner = _ordner(wurzel, z)
        rows, meta = speicher.lies_kurse(ordner / "kurse.csv"), speicher.lies_meta(ordner / "meta.json")
        p = meta.get("produkt") or {}
        if not p.get("basis_isin") or _grund_erledigt(z, rows, meta, jetzt):
            continue          # ohne Stammdaten entscheidet erst der Zertifikatsabruf, ob Marktdaten nötig sind
        _teil([], quellen.lade_dax, sitzung, sitzung.start)
        if not quellen.bei_vontobel(meta):     # Vontobel liefert den Basiswert selbst
            _teil([], quellen.lade_wert, sitzung, p.get("basis_art"), p["basis_isin"], sitzung.start, p)


def _abrufen(ziele, wurzel, jetzt, kw, schlafen):
    """Alle Ziele nacheinander, mit einer gemeinsamen Sitzung (Sperren je Quelle, Marktdaten einmal je Lauf)."""
    heute = jetzt.date()
    start = min(onvista.historie_start(daten_modul.lauf_start(z), heute) for z in ziele)
    sitzung, ergebnisse = quellen.Sitzung(start, jetzt, **kw), []
    _markt_vorab(ziele, wurzel, jetzt, sitzung)
    for z in ziele:
        if "abgerufen" in ergebnisse or "fehler" in ergebnisse:
            schlafen(ZERT_PAUSE_S)
        ergebnisse.append(verarbeite(z, wurzel, jetzt, sitzung, schlafen))
    return ergebnisse


def main(argv=None, *, jetzt=None, oeffnen=None, schlafen=time.sleep, wurzel=WURZEL):
    p = argparse.ArgumentParser(description="Täglicher Kursspeicher für Discount-Zertifikate")
    p.add_argument("--neu-bauen", action="store_true", help="ohne Netz nur Auswertung und Ausgabe neu bauen")
    p.add_argument("--isin", help="nur dieses Zertifikat abrufen (muss in config.json stehen)")
    args = p.parse_args(argv)
    try:
        cfg = lade_config(wurzel / "config.json")
        ziele = [z for z in cfg["zertifikate"] if args.isin in (None, z["isin"])]
        if not ziele:
            raise ConfigFehler(f"{args.isin} steht nicht in config.json.")
    except ConfigFehler as e:
        print(f"Fehler: {e}")
        return EXIT_CONFIG
    jetzt = jetzt or datetime.now(BERLIN)
    ergebnisse = [] if args.neu_bauen else _abrufen(ziele, wurzel, jetzt, {"oeffnen": oeffnen, "schlafen": schlafen},
                                                    schlafen)
    if args.neu_bauen:
        print("Neu bauen ohne Netz.")
    elif all(e == "erledigt" for e in ergebnisse) and _ausgabe_passt(wurzel, cfg):
        print("Heute schon abgerufen. Kein neuer Abruf.")
        return EXIT_OK
    try:
        erzeuge_ausgabe(cfg, jetzt, wurzel)
    except Exception as e:  # bewusst breit: siehe verarbeite
        meldung = f"Unerwarteter Fehler in der Auswertung ({type(e).__name__})."
        print(meldung)
        speicher.schreibe_json(wurzel / "ausgabe" / "status.json",
                               {"ok": False, "meldung": meldung, "letzter_lauf": jetzt.isoformat(timespec="seconds")})
        return EXIT_ABRUF
    print(f"Fertig: {len(cfg['zertifikate'])} Zertifikate, {ergebnisse.count('abgerufen')} abgerufen.")
    return EXIT_ABRUF if "fehler" in ergebnisse else EXIT_OK


if __name__ == "__main__":
    for strom in (sys.stdout, sys.stderr):
        strom.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
