"""Nachträge: recherchierte Kurse für Lücken, die keine automatische Quelle füllen konnte (seit 19.12.2026).

Liegen je Zertifikat in daten/<ISIN>/nachtrag.csv (datum, feld, wert, quelle, eingetragen). Der Lauf schreibt diese
Datei nie selbst, er liest sie nur: Jeder Lauf füllt aus ihr leere Felder in kurse.csv (z_quelle "nachtrag" beim
Geldkurs). Geht kurse.csv einmal verloren oder wird beim Zusammenführen überschrieben, kommen die Werte so von
selbst zurück. Liefert eine Quelle den Tag später doch, ersetzt der Emittentenkurs den Nachtrag (einheitliche Reihe).

Eintragen nur über den Workflow „Kurse abrufen“ (Eingabe nachtraege), damit es nie mit einem Lauf kollidiert:
  python -m tracker.nachtrag eintragen "ISIN;DATUM;FELD;WERT;QUELLE | ISIN;DATUM;FELD;WERT;QUELLE"
FELD ist z_geld (Geldkurs des Zertifikats), basis (Basiswert, Xetra) oder dax. WERT mit Punkt oder Komma.
QUELLE: woher der Wert stammt (Seite, Uhrzeit), Pflicht. Geprüft wird: Zertifikat in config.json, Handelstag im
Laufzeitraum und abgeschlossen (heute erst ab 17:35), Wert plausibel zu den Nachbartagen (sonst abgelehnt, Exit 1).
"""
import csv
import io
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from tracker import daten as daten_modul
from tracker import kalender, konfig, luecken, speicher

BERLIN = ZoneInfo("Europe/Berlin")
DATEI = "nachtrag.csv"
SPALTEN = ("datum", "feld", "wert", "quelle", "eingetragen")
FELDER = ("z_geld", "basis", "dax")
QUELLE_NACHTRAG = "nachtrag"   # z_quelle in kurse.csv
# Höchste Abweichung vom nächsten gespeicherten Wert desselben Felds (innerhalb NACHBAR_TAGE Kalendertagen).
# Discount-Zertifikate schwanken wenig (Tagesrendite 0,25 % Std.-Abw.), SAP 1,8 %, DAX 0,9 % (daten.py).
MAX_ABWEICHUNG = {"z_geld": 0.10, "basis": 0.20, "dax": 0.10}
NACHBAR_TAGE = 14
DAX_BEREICH = (1_000.0, 100_000.0)
MAX_QUELLE = 300
EXIT_OK, EXIT_FEHLER, EXIT_AUFRUF = 0, 1, 2


def lies(pfad):
    """nachtrag.csv → [{datum, feld, wert, quelle, eingetragen}]; ungültige Zeilen werden übersprungen."""
    pfad = Path(pfad)
    if not pfad.exists():
        return []
    erg = []
    with pfad.open(encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            wert = speicher._kurs(r.get("wert"))
            try:
                date.fromisoformat(r.get("datum") or "")
            except ValueError:
                continue
            if r.get("feld") in FELDER and wert is not None:
                erg.append({**{k: r.get(k) or "" for k in SPALTEN}, "wert": wert})
    return erg


def anwenden(rows, eintraege):
    """Leere Felder aus den Nachträgen füllen. Rückgabe (rows, Zahl gefüllter Felder). Vorhandenes bleibt."""
    neu, n = {d: dict(z) for d, z in rows.items()}, 0
    for e in eintraege:
        z = neu.setdefault(e["datum"], speicher._leer_zeile(e["datum"]))
        if z.get(e["feld"]) is None:
            z[e["feld"]] = e["wert"]
            if e["feld"] == "z_geld":
                z["z_quelle"] = QUELLE_NACHTRAG
            n += 1
    return neu, n


def _nachbar(rows, datum, feld):
    """Wert desselben Felds am nächstgelegenen Tag (höchstens NACHBAR_TAGE entfernt), sonst None."""
    tag, beste = date.fromisoformat(datum), None
    for d, z in rows.items():
        if d == datum or z.get(feld) is None:
            continue
        abstand = abs((date.fromisoformat(d) - tag).days)
        if abstand <= NACHBAR_TAGE and (beste is None or abstand < beste[0]):
            beste = (abstand, z[feld])
    return beste[1] if beste else None


def pruefe(z, meta, rows, datum, feld, wert, quelle, jetzt):
    """Fehlertext oder None."""
    try:
        tag = date.fromisoformat(datum)
    except ValueError:
        return f"Datum {datum!r} ist kein Datum (JJJJ-MM-TT)."
    if feld not in FELDER:
        return f"Feld {feld!r} unbekannt (erlaubt: {', '.join(FELDER)})."
    if wert is None:
        return "Wert fehlt oder ist nicht größer als 0."
    if not quelle:
        return "Quelle fehlt (woher stammt der Wert?)."
    if not kalender.ist_handelstag(tag):
        return f"{datum} ist kein Xetra-Handelstag."
    if not daten_modul.lauf_start(z) <= tag <= daten_modul.lauf_ende(z):
        return f"{datum} liegt außerhalb des Laufs ({z['start']} bis {daten_modul.lauf_ende(z)})."
    if tag > luecken.abgeschlossen_bis(jetzt):
        return f"{datum} ist noch nicht abgeschlossen (heute erst ab 17:35)."
    if feld == "dax" and not DAX_BEREICH[0] <= wert <= DAX_BEREICH[1]:
        return f"DAX {wert} unplausibel."
    p = meta.get("produkt") or {}
    if feld == "z_geld" and p.get("cap") and wert > p["cap"] * (p.get("bezug") or 1.0) * 1.5:
        return f"Geldkurs {wert} liegt weit über Cap × Bezug ({p['cap']})."
    nachbar = _nachbar(rows, datum, feld)
    if nachbar and abs(wert / nachbar - 1) > MAX_ABWEICHUNG[feld]:
        return (f"{feld} {wert} weicht {abs(wert / nachbar - 1):.0%} vom Nachbartag ab ({nachbar}), "
                f"erlaubt {MAX_ABWEICHUNG[feld]:.0%}.")
    return None


def _zahl(text):
    t = (text or "").strip().replace(" ", "")
    if "," in t:
        t = t.replace(".", "").replace(",", ".")    # deutsch: 25.167,87
    return speicher._kurs(t)


def zerlege(text):
    """'ISIN;DATUM;FELD;WERT;QUELLE | …' → [(isin, datum, feld, wert, quelle)] oder ValueError."""
    erg = []
    for teil in (t.strip() for t in (text or "").replace("\n", "|").split("|")):
        if not teil:
            continue
        stuecke = [s.strip() for s in teil.split(";", 4)]
        if len(stuecke) != 5:
            raise ValueError(f"Eintrag {teil[:80]!r}: erwartet ISIN;DATUM;FELD;WERT;QUELLE.")
        isin, datum, feld, wert, quelle = stuecke
        erg.append((isin.upper(), datum, feld.lower(), _zahl(wert),
                    "".join(c for c in quelle if c.isprintable())[:MAX_QUELLE]))
    if not erg:
        raise ValueError("Keine Einträge.")
    return erg


def _schreibe(pfad, eintraege):
    puffer = io.StringIO(newline="")
    w = csv.writer(puffer, lineterminator="\n")
    w.writerow(SPALTEN)
    for e in sorted(eintraege, key=lambda e: (e["datum"], e["feld"], e["eingetragen"])):
        w.writerow([e["datum"], e["feld"], repr(e["wert"]), e["quelle"], e["eingetragen"]])
    return speicher._atomar_schreiben(pfad, puffer.getvalue().encode("utf-8"))


def eintragen(text, wurzel, jetzt):
    """Prüft und speichert Nachträge, füllt kurse.csv. Rückgabe (Zahl gespeichert, [Fehlertexte])."""
    cfg = konfig.lade_config(Path(wurzel) / "config.json")
    zert = {z["isin"]: z for z in cfg["zertifikate"]}
    try:
        liste = zerlege(text)
    except ValueError as e:
        return 0, [str(e)]
    gespeichert, fehler = 0, []
    for isin, datum, feld, wert, quelle in liste:
        z = zert.get(isin)
        if z is None:
            fehler.append(f"{isin}: steht nicht in config.json.")
            continue
        ordner = Path(wurzel) / "daten" / isin
        rows, meta = speicher.lies_kurse(ordner / "kurse.csv"), speicher.lies_meta(ordner / "meta.json")
        grund = pruefe(z, meta, rows, datum, feld, wert, quelle, jetzt)
        if grund:
            fehler.append(f"{isin} {datum} {feld}: {grund}")
            continue
        vorhanden = lies(ordner / DATEI)
        e = {"datum": datum, "feld": feld, "wert": wert, "quelle": quelle,
             "eingetragen": jetzt.astimezone(BERLIN).isoformat(timespec="seconds")}
        _schreibe(ordner / DATEI, vorhanden + [e])
        rows_neu, n = anwenden(rows, [e])
        speicher.schreibe_kurse(ordner / "kurse.csv", rows_neu)
        stand = "in kurse.csv eingetragen" if n else "gespeichert (kurse.csv hatte den Wert schon)"
        print(f"{isin} {datum} {feld} = {wert}: {stand}. Quelle: {quelle}")
        gespeichert += 1
    return gespeichert, fehler


def main(argv=None, *, jetzt=None, wurzel=Path(__file__).resolve().parent.parent):
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 2 or args[0] != "eintragen":
        print(__doc__)
        return EXIT_AUFRUF
    try:
        n, fehler = eintragen(args[1], wurzel, jetzt or datetime.now(BERLIN))
    except konfig.ConfigFehler as e:
        print(f"Fehler: {e}")
        return EXIT_AUFRUF
    for f in fehler:
        print(f"::error::Nachtrag abgelehnt: {f}")
    print(f"{n} Nachträge gespeichert, {len(fehler)} abgelehnt.")
    return EXIT_FEHLER if fehler else EXIT_OK


if __name__ == "__main__":
    for strom in (sys.stdout, sys.stderr):
        strom.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
