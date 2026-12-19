"""Lücken in den gespeicherten Kursen finden (seit 19.12.2026).

Dieselbe Regel wie das Home-Bildschirm-Widget „Zertifikate Kursstand“: Jeder Xetra-Handelstag vom Start eines
Zertifikats bis zum letzten abgeschlossenen Handelstag (höchstens bis zum Laufende) braucht Geldkurs (z_geld),
Basiswert (basis) und DAX (dax). Fehlt einer davon, ist das eine Lücke. Überfällig ist sie ab Handelsbeginn (9:00)
des nächsten Handelstags: Bis dahin zeigen die Quellen den Tag noch (das Widget zeigt „offen“), danach Rot.
Briefkurs, Delta, Theta und IV zählen nicht (Nutzer am 06.12.2026: „Das Wichtigste sind die normalen Kurse“).

Der Lauf (lauf.py) ruft ab, solange eine Lücke offen ist (höchstens einmal je LUECKEN_PAUSE), und füllt sie aus
allen Quellen, die er kennt, zuletzt aus Yahoo (DAX, Basiswert) und aus daten/<ISIN>/nachtrag.csv.

  python -m tracker.luecken        listet alle Lücken; Exit 1, wenn eine überfällig ist (für die geplante Prüfung)
"""
import json
import sys
from datetime import date, datetime, time, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from tracker import daten as daten_modul
from tracker import kalender, konfig, speicher

BERLIN = ZoneInfo("Europe/Berlin")
FELDER = ("z_geld", "basis", "dax")
NAMEN = {"z_geld": "Geldkurs", "basis": "Basiswert", "dax": "DAX"}
XETRA_SCHLUSS = time(17, 35)
HANDELSBEGINN = time(9, 0)
LUECKEN_PAUSE = timedelta(hours=1)   # so oft fragt ein Lauf die Quellen wegen einer Lücke höchstens
EXIT_OK, EXIT_UEBERFAELLIG, EXIT_CONFIG = 0, 1, 2


def _berlin(jetzt):
    return jetzt.astimezone(BERLIN) if jetzt.tzinfo else jetzt.replace(tzinfo=BERLIN)


def naechster_handelstag(tag):
    tag += timedelta(days=1)
    while not kalender.ist_handelstag(tag):
        tag += timedelta(days=1)
    return tag


def vorheriger_handelstag(tag):
    tag -= timedelta(days=1)
    while not kalender.ist_handelstag(tag):
        tag -= timedelta(days=1)
    return tag


def abgeschlossen_bis(jetzt):
    """Letzter Handelstag, dessen Xetra-Schluss (17:35) vorbei ist."""
    jetzt = _berlin(jetzt)
    heute = jetzt.date()
    if kalender.ist_handelstag(heute) and jetzt.time() >= XETRA_SCHLUSS:
        return heute
    return vorheriger_handelstag(heute)


def ueberfaellig(tag, jetzt):
    """True ab 9:00 des nächsten Handelstags nach tag (dann zeigt das Widget den Tag rot)."""
    frist = datetime.combine(naechster_handelstag(tag), HANDELSBEGINN, tzinfo=BERLIN)
    return _berlin(jetzt) >= frist


def finde(z, rows, jetzt):
    """{Datum (ISO): [fehlende Felder]} aller Handelstage von start bis zum letzten abgeschlossenen Handelstag."""
    start, bis = daten_modul.lauf_start(z), min(daten_modul.lauf_ende(z), abgeschlossen_bis(jetzt))
    erg, tag = {}, start
    while tag <= bis:
        if kalender.ist_handelstag(tag):
            zeile = rows.get(tag.isoformat()) or {}
            fehlt = [f for f in FELDER if zeile.get(f) is None]
            if fehlt:
                erg[tag.isoformat()] = fehlt
        tag += timedelta(days=1)
    return erg


def nur_ueberfaellige(luecken, jetzt):
    return {d: f for d, f in luecken.items() if ueberfaellig(date.fromisoformat(d), jetzt)}


def text(luecken):
    """Kurz für Status und Log: '17.12. DAX; 18.12. Geldkurs, Basiswert'."""
    return "; ".join(f"{date.fromisoformat(d):%d.%m.} {', '.join(NAMEN[f] for f in felder)}"
                     for d, felder in sorted(luecken.items()))


def versuch_faellig(status, jetzt, pause=LUECKEN_PAUSE):
    """True, wenn seit dem letzten Abrufversuch (status.json "letzter_lauf") mindestens pause vergangen ist."""
    try:
        zuletzt = datetime.fromisoformat(status["letzter_lauf"])
    except (KeyError, TypeError, ValueError):
        return True
    if zuletzt.tzinfo is None:
        return True
    return _berlin(jetzt) - zuletzt >= pause


def bericht(wurzel, jetzt):
    """[(ISIN, alle Lücken, überfällige Lücken)] für alle Zertifikate aus config.json."""
    cfg = konfig.lade_config(Path(wurzel) / "config.json")
    erg = []
    for z in cfg["zertifikate"]:
        rows = speicher.lies_kurse(Path(wurzel) / "daten" / z["isin"] / "kurse.csv")
        alle = finde(z, rows, jetzt)
        erg.append((z["isin"], alle, nur_ueberfaellige(alle, jetzt)))
    return erg


def main(argv=None, *, jetzt=None, wurzel=Path(__file__).resolve().parent.parent):
    args = sys.argv[1:] if argv is None else argv
    jetzt = jetzt or datetime.now(BERLIN)
    try:
        b = bericht(wurzel, jetzt)
    except konfig.ConfigFehler as e:
        print(f"Fehler: {e}")
        return EXIT_CONFIG
    if "--json" in args:
        print(json.dumps([{"isin": i, "luecken": a, "ueberfaellig": u} for i, a, u in b], ensure_ascii=False,
                         indent=1))
    else:
        for isin, alle, ueber in b:
            if not alle:
                print(f"{isin}: alle Kurse da.")
                continue
            offen = {d: f for d, f in alle.items() if d not in ueber}
            if ueber:
                print(f"{isin}: FEHLT (überfällig): {text(ueber)}")
            if offen:
                print(f"{isin}: offen (Quellen zeigen den Tag noch): {text(offen)}")
    return EXIT_UEBERFAELLIG if any(u for _, _, u in b) else EXIT_OK


if __name__ == "__main__":
    for strom in (sys.stdout, sys.stderr):
        strom.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
