"""Einstieg: python lauf.py [--neu-bauen] [--isin ISIN]

Je Zertifikat aus config.json: Kurse (Emittent Vontobel, sonst onvista) → Basiswert (Vontobel oder onvista)
→ DAX (Vontobel, sonst onvista)
→ heutige Zeile → Nachrichten. Quellenwahl, Sperren je Quelle und Marktdaten-Zwischenspeicher: tracker/quellen.py.
Lücken (tracker/luecken.py): Fehlt an einem Handelstag seit dem Start Geldkurs, Basiswert oder DAX, ruft jeder Lauf
ab, auch wenn heute schon erledigt ist (höchstens stündlich), und füllt die Lücke aus allen Quellen, zuletzt aus
Yahoo (DAX, Basiswert) und den Nachträgen in daten/<ISIN>/nachtrag.csv (tracker/nachtrag.py).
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
from datetime import date, datetime, time as uhrzeit, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from tracker import daten as daten_modul
from tracker import (excel, kalender, konfig, luecken, nachrichten, nachtrag, onvista, quellen, seite, speicher,
                     tagesbericht, vontobel, yahoo)
from tracker.konfig import ConfigFehler

WURZEL = Path(__file__).resolve().parent
BERLIN = ZoneInfo("Europe/Berlin")
NEWS_PAUSE_S = 1.5
ZERT_PAUSE_S = 3.0   # Abstand zwischen zwei Zertifikaten, schont die Quellen
EXIT_OK, EXIT_ABRUF, EXIT_CONFIG = 0, 1, 2
# Xetra-Schluss 17:35 Berlin (Quelle: SPEC, Nachrichtenfenster). Vorher ist der Kurs von heute noch kein Schlusskurs.
# GitHub startet geplante Läufe teils Stunden zu spät (Nov./Dez. 2026: nachts oder am nächsten Vormittag).
XETRA_SCHLUSS = uhrzeit(17, 35)
# Nachholen: Ist der letzte Handelstag nach einem Lauf vor Schluss noch unvollständig (Brief, 17:30-Kurs), darf ein
# späterer Lauf vor Schluss es erneut versuchen, frühestens nach dieser Pause (Läufe kommen oft gebündelt).
NACHHOLEN_PAUSE = timedelta(hours=1)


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


def _snapshot_werte(zert, markt, tag, zeile):
    """Letzte Werte der Quellen für die Zeile des Handelstags tag, wenn sie von diesem Tag sind.

    zeile: deren bisheriger Stand (oder None). Nach Handelsschluss bleiben die letzten Kurse bis zum nächsten
    Handelsbeginn stehen; ein Lauf in der Nacht oder am Wochenende holt sie so noch nach.
    """
    werte = {}
    if zert and zert["quelle"] == quellen.QUELLE_ONVISTA and zert["snapshot"]["datum_berlin"] == tag:
        werte.update({k: zert["snapshot"][k] for k in ("z_geld", "z_brief", "delta", "theta_tag", "iv")})
    preis = zert.get("preis") if zert and zert["quelle"] == quellen.QUELLE_VONTOBEL else None   # None: Vontobel leer
    if preis and preis["zeit"].astimezone(BERLIN).date() == tag and zeile and zeile.get("z_geld") is not None:
        # Geldkurs ist der Schlusskurs 17:30 vom Emittenten. Der Briefkurs ist der letzte Briefkurs des Tages: Vontobel
        # stellt bis 17:30 (05.12.2026: letzter Preis 04.12. 17:29:59, Geld 146,73 wie der Schlusskurs, Brief 146,79).
        werte["z_brief"] = preis["z_brief"]
    brief = zert.get("brief") if zert else None
    if brief and brief["datum"] == tag and zeile and zeile.get("z_geld") is not None:
        werte["z_brief"] = brief["z_brief"]   # J.P. Morgan, UniCredit: letzter Briefkurs laut Produktseite
    for feld in ("basis", "dax"):
        snap = markt[feld].get("snapshot") if markt.get(feld) else None   # nur onvista; Vontobel kommt als Reihe
        # Nach Xetra-Schluss ist "last" ein Nachbörsenwert (prePostTrading): dann zählt der Schlusskurs der Historie.
        if snap and not snap["prepost"] and snap["datum_berlin"] == tag:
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
    handelstag = _handelstag(markt, zert, heute, jetzt)
    tag = abgeschlossener_handelstag(handelstag, heute, jetzt)
    if tag is not None:
        rows = _tag_abschliessen(rows, zert, markt, tag, start)
    hinweis = _hinweis(handelstag, tag, heute, jetzt)
    if zert and zert.get("hinweis"):
        hinweis = " ".join(t for t in (zert["hinweis"], hinweis) if t)
    abruf_neu = None if probleme else {"datum": heute.isoformat(), "handelstag": handelstag.isoformat() if handelstag
                                       else None, "zeit": jetzt.isoformat(timespec="seconds")}
    return rows, _meta_neu(meta, zert, produkt, rows, abruf_neu), hinweis, probleme


def abgeschlossener_handelstag(handelstag, heute, jetzt):
    """Letzter Handelstag, dessen Xetra-Schluss vorbei ist: heute ab 17:35, sonst der letzte Handelstag vor heute
    (Lauf in der Nacht, am Wochenende, an einem Feiertag). None, solange heute noch gehandelt wird oder unklar ist."""
    if handelstag is None or (handelstag == heute and vor_schluss(jetzt)):
        return None
    return handelstag


def _tag_abschliessen(rows, zert, markt, tag, start):
    """Werte des abgeschlossenen Handelstags tag eintragen: Geldkurs 17:30 aus der Minutenreihe von UniCredit oder
    J.P. Morgan (ersetzt den Abendkurs der Tagesreihe), Briefkurs und bei onvista die Kennzahlen (nur Leeres).

    GitHub startet die Abendläufe oft erst nachts oder am nächsten Morgen. Die Quellen zeigen die letzten Kurse des
    Handelstags bis zum nächsten Handelsbeginn; solange holt jeder Lauf sie noch nach.
    """
    d = tag.isoformat()
    if zert and zert["quelle"] in quellen.ERSATZ_QUELLEN:
        rows = speicher.uebernehme_emittent(rows, {k: v for k, v in zert["schluss"].items() if k == d},
                                            ab=start.isoformat())
    werte, z = _snapshot_werte(zert, markt, tag, rows.get(d)), rows.get(d)
    if werte.get("z_geld") is not None and z and z["z_quelle"] == "historie":
        # onvista in der Nacht: Die Historie kennt den Tag schon (Geldkurs zum Handelsschluss). Der Snapshot zeigt
        # denselben letzten Kurs, dazu Brief und Kennzahlen; er gilt, damit Geld und Brief vom selben Zeitpunkt sind.
        rows = {**rows, d: {**z, "z_geld": None, "z_quelle": None}}
    return speicher.fuelle_snapshot(rows, d, werte)


def _hinweis(handelstag, tag, heute, jetzt):
    if handelstag is None:
        return "Handelstag nicht erkennbar, der nächste Lauf versucht es erneut."
    if tag is None:
        # Ein Kurs von jetzt wäre ein Zwischenkurs und würde den Abendlauf sperren (Zeile gälte als vollständig).
        return "Vor Xetra-Schluss: nur Schlusskurse der Vortage gespeichert, die Kurse von heute folgen am Abend."
    if tag == heute:
        return ""
    if vor_schluss(jetzt) and heute.weekday() < 5:
        return (f"Vor Xetra-Schluss: Kurse bis zum letzten Handelstag ({tag.isoformat()}) gespeichert, "
                "die Kurse von heute folgen am Abend.")
    return f"Heute ({heute.isoformat()}) kein Handelstag, letzter Handelstag {tag.isoformat()}."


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


def _zertifikat_tage(zert):
    """Tage, an denen das Zertifikat selbst zuletzt Kurse hatte (Zeugen für den Handelstag).

    Vontobel: Tag des letzten Preises (wenn Vontobel einen liefert) und letzter Tag der Kursreihe. J.P. Morgan,
    UniCredit: Tag des 17:30-Kurses aus der Minutenreihe und Stand des Briefkurses auf der Produktseite. onvista: Tag
    des Snapshots.
    """
    if not zert:
        return []
    if zert["quelle"] == quellen.QUELLE_VONTOBEL:
        tage = [zert["preis"]["zeit"].astimezone(BERLIN).date()] if zert.get("preis") else []
        return tage + ([date.fromisoformat(max(zert["kurse"]))] if zert.get("kurse") else [])
    if zert["quelle"] == quellen.QUELLE_ONVISTA:
        return [zert["snapshot"]["datum_berlin"]]
    brief = zert.get("brief")
    return [date.fromisoformat(d) for d in zert.get("schluss") or {}] + ([brief["datum"]] if brief else [])


def _handelstag(markt, zert, heute, jetzt):
    """Letzter Handelstag laut den Quellen: heute oder der letzte Tag mit Kursen davor; None, wenn unklar.

    Zeugen sind die letzten Tage mit Kursen: DAX, Basiswert (bei Vontobel-Zertifikaten aus deren Kursreihe) und das
    Zertifikat selbst beim Emittenten (_zertifikat_tage). Es zählen nur Xetra-Handelstage (kalender.py): Vontobel
    stellt am 24.12. und 31.12. Preise, Xetra ruht.
    - Zeigt ein Zeuge heute, ist heute Handelstag.
    - Sonst gilt der neueste Zeuge vor heute, wenn heute kein Handelstag ist (Wochenende, Feiertag) oder der
      Xetra-Schluss noch bevorsteht (Nacht, Morgen): Die Quellen zeigen bis zum nächsten Handelsbeginn den letzten
      Handelstag. Der neueste, weil einzelne Quellen hinterherhinken (06.12.2026: Vontobel lieferte nur Reihen aus
      seinem Zwischenspeicher, nachts noch ohne den Vortag) oder ausfallen (DAX fehlte: Vontobel leer, onvista 429).
    - Nach Xetra-Schluss an einem Handelstag ohne Kurs von heute: None, der nächste Lauf versucht es erneut. Ein
      früherer Tag würde die übrigen Läufe des Abends sperren (schon_erledigt), obwohl nur die Quellen
      hinterherhinken; ein ruhiger Kurs behält zudem seinen alten Zeitstempel.
    """
    dax = markt.get("dax")
    dax_tag = date.fromisoformat(dax["tag"]) if dax and dax.get("tag") else None
    basis_tag = _letzter_tag(markt.get("basis"))
    if basis_tag is None and zert and zert["quelle"] == quellen.QUELLE_VONTOBEL and zert.get("basis"):
        basis_tag = date.fromisoformat(max(zert["basis"]))
    zeugen = {t for t in (dax_tag, basis_tag, *_zertifikat_tage(zert))
              if t and t <= heute and kalender.ist_handelstag(t)}
    if heute in zeugen:
        return heute
    if kalender.ist_handelstag(heute) and not vor_schluss(jetzt):
        return None
    return max(zeugen, default=None)


def schon_erledigt(rows, meta, jetzt):
    heute = jetzt.date()
    if speicher.ist_vollstaendig(rows.get(heute.isoformat())):
        return True
    a, zeit = meta.get("abruf", {}), _zeit_letzter_abruf(meta)
    if a.get("datum") != heute.isoformat() or zeit is None:
        return False
    if vor_schluss(zeit) and not vor_schluss(jetzt) and heute.weekday() < 5:
        return False                       # Der erste Lauf ab 17:35 ruft wieder ab (am Wochenende kein Handel).
    tag = a.get("handelstag")
    vortag = tag not in (None, heute.isoformat())
    # Ist der letzte Handelstag vor heute noch unvollständig (Brief, 17:30-Kurs) oder unklar, versucht es ein späterer
    # Lauf erneut, solange die Quellen den Tag noch zeigen (bis zum nächsten Handelsbeginn), frühestens nach
    # NACHHOLEN_PAUSE.
    offen = tag is None or (vortag and not speicher.ist_vollstaendig(rows.get(tag)))
    nachholen = offen and jetzt - zeit >= NACHHOLEN_PAUSE
    if vor_schluss(zeit):
        # Vor Schluss genügt sonst ein Abruf: Verspätete Läufe kommen oft gebündelt, onvista sperrt sonst mit 429.
        return not nachholen
    # "Kein Handelstag" ist erst nach Xetra-Schluss sicher. Ein Lauf in der Nacht oder am Morgen sieht nur den
    # Vortag und darf den Abendlauf nicht sperren (sonst fehlen Brief, Delta, Theta, IV dieses Tages für immer).
    # Nach Schluss ruft an einem Handelstag jeder Lauf ab, bis die Zeile vollständig ist. Ist der Handelstag unklar
    # (kein Kurs von heute, _handelstag), erst wieder nach NACHHOLEN_PAUSE.
    return tag != heute.isoformat() and not nachholen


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

    "fehler" heißt: mindestens ein Teil fehlte oder ein Handelstag hat nach Fristende noch eine Lücke. Was ankam, ist
    trotzdem gespeichert. Ist heute schon erledigt (oder das Laufende erreicht), aber seit dem Start fehlt an einem
    Handelstag ein Kurs, ruft der Lauf trotzdem ab (höchstens einmal je luecken.LUECKEN_PAUSE) und füllt nur die
    Lücken.
    """
    ordner = _ordner(wurzel, z)
    rows, meta = speicher.lies_kurse(ordner / "kurse.csv"), speicher.lies_meta(ordner / "meta.json")
    grund, offen = _grund_erledigt(z, rows, meta, jetzt), luecken.finde(z, rows, jetzt)
    if grund and not (offen and luecken.versuch_faellig(speicher.lies_meta(ordner / "status.json"), jetzt)):
        zusatz = f" Lücken: {luecken.text(offen)}; nächster Versuch frühestens eine Stunde nach dem letzten." if offen else ""
        print(f"{z['isin']}: {grund}{zusatz}")
        return "erledigt"
    if grund:
        print(f"{z['isin']}: {grund} Es fehlen aber Kurse ({luecken.text(offen)}), hole sie nach.")
    ok, meldung = _abruf_speichern(z, ordner, rows, meta, jetzt, sitzung, schlafen, nur_luecken=bool(grund))
    speicher.schreibe_json(ordner / "status.json",
                           {"ok": ok, "meldung": meldung, "letzter_lauf": jetzt.isoformat(timespec="seconds")})
    return "abgerufen" if ok else "fehler"


def _nur_luecken(alt, neu, offen):
    """alt, nur an den Lücken (offen: {Datum: [Felder]}) mit den Werten aus neu gefüllt."""
    erg = {d: dict(z) for d, z in alt.items()}
    for d, felder in offen.items():
        n = neu.get(d) or {}
        for f in felder:
            if n.get(f) is not None:
                ziel = erg.setdefault(d, speicher._leer_zeile(d))
                ziel[f] = n[f]
                if f == "z_geld":
                    ziel["z_quelle"] = n.get("z_quelle")
    return erg


def _ersatz_reihen_z(z, meta, sitzung, start):
    """Zertifikatskurse {Datum: Geldkurs} der Quellen, die der normale Abruf nicht gefragt hat.

    Vontobel-Zertifikate: onvista-Historie. UniCredit, J.P. Morgan: die Tagesreihe beim Emittenten, wenn onvista
    lieferte, sonst onvista. Fehler (Sperre, Netz) werden nur gemeldet.
    """
    isin, quelle, ersatz = z["isin"], meta.get("quelle"), quellen.ersatzquelle(meta)
    versuche = []
    if quelle != quellen.QUELLE_ONVISTA:
        versuche.append(("onvista", lambda: sitzung.hole(quellen.ONVISTA_ZERTIFIKATE, onvista.lade_zertifikat, isin,
                                                         start, sitzung.heute)[1]))
    if ersatz and quelle not in quellen.ERSATZ_QUELLEN:
        modul, _ = quellen.ERSATZ[ersatz]
        versuche.append((quellen.NAMEN[ersatz], lambda: sitzung.hole(ersatz, modul.lade, isin, sitzung.jetzt,
                                                                     meta.get("produkt"))["historie"]))
    for name, holen in versuche:
        try:
            yield name, holen()
        except onvista.AbrufFehler as e:
            print(f"{isin}: Ersatzquelle {name} für Lücken lieferte nicht ({e}).")


def ersatz_fuellen(z, rows, meta, jetzt, sitzung):
    """Lücken (luecken.finde) aus Quellen füllen, die der normale Abruf nicht gefragt hat; nur leere Felder.

    DAX und Basiswert: Yahoo (Xetra-Schluss, Tage vor heute), wenn die Reihe zu den gespeicherten Werten passt.
    Geldkurs: _ersatz_reihen_z, erst wenn die Lücke überfällig ist. Rückgabe rows.
    """
    offen = luecken.finde(z, rows, jetzt)
    if not offen:
        return rows
    p, isin = (meta or {}).get("produkt") or {}, z["isin"]
    tage = {f: sorted(d for d, felder in offen.items() if f in felder) for f in luecken.FELDER}
    heute = jetzt.astimezone(BERLIN).date().isoformat()
    for feld, wert_isin in (("dax", onvista.DAX_ISIN), ("basis", p.get("basis_isin"))):
        tage[feld] = [d for d in tage[feld] if d < heute]          # Yahoo kennt nur abgeschlossene Vortage
        if not tage[feld] or not wert_isin:
            continue
        try:
            reihe = sitzung.yahoo(wert_isin)
        except onvista.AbrufFehler as e:
            print(f"{isin}: Ersatzquelle Yahoo ({feld}) lieferte nicht ({e}).")
            continue
        bekannt = {d: r[feld] for d, r in rows.items() if r.get(feld) is not None}
        neu = {d: reihe[d] for d in tage[feld] if d in reihe}
        if not yahoo.passt_zur_reihe(reihe, bekannt):
            print(f"{isin}: Yahoo-Reihe ({feld}) passt nicht zu den gespeicherten Werten, nicht übernommen.")
        elif feld == "basis" and p.get("cap") and neu and not quellen._basis_plausibel(neu, p):
            print(f"{isin}: Yahoo-Basiswert passt nicht zum Cap, nicht übernommen.")
        else:
            rows = speicher.fuelle_historie(rows, {feld: neu})
    # Geldkurs erst nach Fristende: Bis zum nächsten Handelsbeginn zeigt der Emittent den Tag noch (17:30-Kurs).
    tage["z_geld"] = [d for d in tage["z_geld"] if luecken.ueberfaellig(date.fromisoformat(d), jetzt)]
    if tage["z_geld"]:
        start = onvista.historie_start(daten_modul.lauf_start(z), sitzung.heute)
        for name, reihe in _ersatz_reihen_z(z, meta or {}, sitzung, start):
            neu = {d: reihe[d] for d in tage["z_geld"] if d in reihe}
            rows = speicher.fuelle_historie(rows, {"z": neu})
            tage["z_geld"] = [d for d in tage["z_geld"] if rows.get(d, {}).get("z_geld") is None]
            if not tage["z_geld"]:
                break
    return rows


def _ersatz_sicher(z, rows, meta, jetzt, sitzung):
    """ersatz_fuellen, aber ein Fehler dort kostet nie die Kurse, die der normale Abruf schon brachte."""
    try:
        return ersatz_fuellen(z, rows, meta, jetzt, sitzung)
    except Exception as e:  # bewusst breit: Ersatzquellen sind Zugabe, das Speichern geht vor
        print(f"{z['isin']}: Ersatzquellen für Lücken übersprungen ({type(e).__name__}).")
        return rows


def _gefuellt(vorher, nachher):
    """{Datum: [Felder]}, die vorher fehlten und nachher da sind."""
    erg = {}
    for d, felder in vorher.items():
        da = [f for f in felder if f not in nachher.get(d, [])]
        if da:
            erg[d] = da
    return erg


def _abruf_speichern(z, ordner, rows, meta, jetzt, sitzung, schlafen, nur_luecken=False):
    """Netzabruf und Speichern eines Zertifikats. Rückgabe (ok, meldung).

    nur_luecken: Heute ist schon erledigt; vom Abruf zählen nur Werte für die Lücken, meta.json bleibt.
    """
    vorher = luecken.finde(z, rows, jetzt)
    rows_neu = rows
    try:
        rows_neu, meta_neu, hinweis, probleme = abruf(z, rows, meta, jetzt, sitzung)
        if nur_luecken:
            rows_neu, meta_neu, hinweis = _nur_luecken(rows, rows_neu, vorher), None, ""
        rows_neu = _ersatz_sicher(z, rows_neu, meta_neu or meta, jetzt, sitzung)
        if meta_neu is not None or rows_neu != rows:
            speicher.schreibe_kurse(ordner / "kurse.csv", rows_neu)
        if meta_neu is not None:
            speicher.schreibe_meta(ordner / "meta.json", meta_neu)
            fetch = lambda url: sitzung.hole(quellen.NACHRICHTEN, onvista.hole_bytes, url,  # noqa: E731
                                             max_bytes=nachrichten.MAX_RSS_BYTES)
            hole_nachrichten(z, meta_neu, rows_neu, ordner / "nachrichten.jsonl", jetzt.date(), fetch, schlafen)
    except Exception as e:  # bewusst breit: Das Dashboard darf nie "alles gut" zeigen, wenn der Lauf kaputt ist
        probleme, hinweis = [f"Unerwarteter Fehler beim Abruf ({type(e).__name__})."], ""
        rows_neu = speicher.lies_kurse(ordner / "kurse.csv")   # was wirklich gespeichert ist
    nachher = luecken.finde(z, rows_neu, jetzt)
    # Als nachgeholte Lücke gemeldet wird nur, was schon überfällig war (nicht der erste Abruf eines Zertifikats).
    war_luecke = luecken.nur_ueberfaellige(vorher, jetzt) if rows else {}
    rest, gefuellt = luecken.nur_ueberfaellige(nachher, jetzt), _gefuellt(war_luecke, nachher)
    if gefuellt:
        hinweis = " ".join(t for t in (f"Lücken nachgeholt: {luecken.text(gefuellt)}.", hinweis) if t)
        print(f"{z['isin']}: Lücken nachgeholt: {luecken.text(gefuellt)}.")
    if nur_luecken and not rest:
        probleme = []          # Störungen anderer Teile zählen hier nicht, der Tag selbst war schon erledigt
    if rest:
        probleme = [f"Es fehlen Kurse: {luecken.text(rest)}. Jeder Lauf versucht es weiter (stündlich), die geplante "
                    "Prüfung sucht sie zusätzlich von Hand."] + probleme
    if probleme:
        print(f"{z['isin']}: Probleme beim Abruf: {'; '.join(probleme)}")
    return not probleme, "; ".join(probleme) or hinweis


def nachtraege_anwenden(cfg, wurzel):
    """Leere Felder in kurse.csv aus daten/<ISIN>/nachtrag.csv füllen. Rückgabe: True, wenn sich etwas änderte."""
    geaendert = False
    for z in cfg["zertifikate"]:
        ordner = _ordner(wurzel, z)
        eintraege = nachtrag.lies(ordner / nachtrag.DATEI)
        if not eintraege:
            continue
        rows, n = nachtrag.anwenden(speicher.lies_kurse(ordner / "kurse.csv"), eintraege)
        if n:
            speicher.schreibe_kurse(ordner / "kurse.csv", rows)
            print(f"{z['isin']}: {n} Werte aus {nachtrag.DATEI} eingetragen.")
            geaendert = True
    return geaendert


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


def _luecken_melden(cfg, wurzel, jetzt):
    """Überfällige Lücken aller Zertifikate ins Log (GitHub zeigt ::warning:: in der Übersicht des Laufs)."""
    for z in cfg["zertifikate"]:
        rest = luecken.nur_ueberfaellige(
            luecken.finde(z, speicher.lies_kurse(_ordner(wurzel, z) / "kurse.csv"), jetzt), jetzt)
        if rest:
            print(f"::warning::{z['isin']}: Es fehlen Kurse: {luecken.text(rest)}")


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
    nachgetragen = nachtraege_anwenden(cfg, wurzel)
    ergebnisse = [] if args.neu_bauen else _abrufen(ziele, wurzel, jetzt, {"oeffnen": oeffnen, "schlafen": schlafen},
                                                    schlafen)
    _luecken_melden(cfg, wurzel, jetzt)
    if args.neu_bauen:
        print("Neu bauen ohne Netz.")
    elif all(e == "erledigt" for e in ergebnisse) and not nachgetragen and _ausgabe_passt(wurzel, cfg):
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
