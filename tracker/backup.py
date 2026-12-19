"""Zweite Kopie der Kursdaten an einem anderen Ort (Branch kurse-backup und Release-ZIP, siehe taeglich.yml).

Zusammenführen ohne Verlust: Was in daten/ steht, geht vor; was nur noch im Backup steht, bleibt erhalten.
Es wird nie eine Datei, ein Tag oder ein Wert gelöscht.

  Sichern:          python -m tracker.backup sichern daten <backup>/daten
  Wiederherstellen: python -m tracker.backup wiederherstellen <backup>/daten daten

Beim Sichern meldet Exit 3, dass dem Backup Kurse bekannt sind (kurse.csv, nachtrag.csv), die in daten/ fehlen
(die Kopie hat sie behalten; mit "wiederherstellen" kommen sie zurück, das macht der Workflow vor jedem Lauf).
Fehlen in daten/ nur Schlagzeilen oder Tagesberichte, ist das nur eine Warnung: Je Tag speichert der Lauf höchstens
30 Schlagzeilen, und ein Lauf, dessen Push scheiterte (19.12.2026: Zeitüberschreitung), hatte schon andere gesichert.
"""
import json
import sys
from pathlib import Path

from tracker import speicher

EXIT_OK, EXIT_AUFRUF, EXIT_LUECKE = 0, 2, 3
KURSE, NACHRICHTEN, BERICHTE, NACHTRAG = "kurse.csv", "nachrichten.jsonl", "tagesberichte.json", "nachtrag.csv"
KURSDATEIEN = (KURSE, NACHTRAG)   # nur hier ist ein fehlender Eintrag ein verlorener Kurs (Exit 3)


def _dateien(ordner):
    ordner = Path(ordner)
    if not ordner.is_dir():
        return set()
    return {p.relative_to(ordner) for p in ordner.rglob("*") if p.is_file() and not p.name.startswith(".")}


def kurse_zusammen(haupt, reserve):
    """{datum: Zeile} aus beiden. Werte aus haupt gehen vor, Leeres füllt reserve. Rückgabe (rows, fehlend)."""
    rows, fehlend = {d: dict(z) for d, z in reserve.items()}, 0
    for d, z in haupt.items():
        ziel = rows.setdefault(d, dict(z))
        for c, v in z.items():
            if v is not None:
                ziel[c] = v
    for d, z in reserve.items():
        h = haupt.get(d)
        if h is None or any(v is not None and h.get(c) is None for c, v in z.items()):
            fehlend += 1
    return rows, fehlend


def _zeilen(pfad):
    if not pfad.exists():
        return []
    return [z for z in pfad.read_text(encoding="utf-8").splitlines() if z.strip()]


def zeilen_zusammen(haupt, reserve):
    """JSONL: alle Zeilen aus haupt, dahinter die, die nur reserve kennt. Rückgabe (zeilen, fehlend)."""
    bekannt = set(haupt)
    nur_reserve = [z for z in dict.fromkeys(reserve) if z not in bekannt]
    return haupt + nur_reserve, len(nur_reserve)


def _lies_objekt(pfad):
    obj = speicher.lies_meta(pfad)
    return obj if isinstance(obj, dict) else {}


def berichte_zusammen(haupt, reserve):
    """tagesberichte.json {datum: Bericht}: haupt geht vor, Tage nur aus reserve bleiben."""
    fehlend = sum(d not in haupt for d in reserve)
    return dict(sorted({**reserve, **haupt}.items())), fehlend


def _schreibe_text(pfad, text):
    return speicher._atomar_schreiben(pfad, text.encode("utf-8"))


def _eine_datei(rel, haupt, reserve, ziel):
    """Führt eine Datei zusammen und schreibt sie nach ziel. Rückgabe: Zahl der Einträge, die haupt fehlten."""
    h, r, z = haupt / rel, reserve / rel, ziel / rel
    if rel.name == KURSE:
        rows, fehlend = kurse_zusammen(speicher.lies_kurse(h), speicher.lies_kurse(r))
        speicher.schreibe_kurse(z, rows)
    elif rel.name in (NACHRICHTEN, NACHTRAG):   # Zeilen vereinigen (nachtrag.csv: gleiche Kopfzeile)
        zeilen, fehlend = zeilen_zusammen(_zeilen(h), _zeilen(r))
        _schreibe_text(z, "".join(x + "\n" for x in zeilen))
    elif rel.name == BERICHTE:
        obj, fehlend = berichte_zusammen(_lies_objekt(h), _lies_objekt(r))
        _schreibe_text(z, json.dumps(obj, ensure_ascii=False, indent=1) + "\n")   # Format wie tagesbericht.speichere
    else:   # meta.json, status.json, tagesberichte.md: lassen sich neu erzeugen, der neueste Stand genügt
        speicher._atomar_schreiben(z, (h if h.exists() else r).read_bytes())
        fehlend = 0
    return fehlend


def fuehre_zusammen(haupt, reserve, ziel):
    """Alle Dateien aus haupt und reserve zusammenführen und nach ziel schreiben (ziel ist haupt oder reserve).

    Rückgabe: Liste (Pfad, Zahl) der Dateien, in denen haupt etwas fehlte, das reserve noch hatte.
    """
    haupt, reserve, ziel = Path(haupt), Path(reserve), Path(ziel)
    luecken = []
    for rel in sorted(_dateien(haupt) | _dateien(reserve)):
        fehlend = _eine_datei(rel, haupt, reserve, ziel)
        if fehlend:
            luecken.append((rel.as_posix(), fehlend))
    return luecken


def main(argv=None):
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 3 or args[0] not in ("sichern", "wiederherstellen"):
        print(__doc__)
        return EXIT_AUFRUF
    art, quelle, ziel = args
    if not Path(quelle).is_dir():
        print(f"Fehler: Ordner {quelle} fehlt.")
        return EXIT_AUFRUF
    if art == "sichern":
        luecken = fuehre_zusammen(haupt=quelle, reserve=ziel, ziel=ziel)
        for rel, n in luecken:
            print(f"::warning::{quelle}/{rel}: {n} Einträge fehlen dort, das Backup hat sie behalten.")
        print(f"Backup aktuell: {len(_dateien(ziel))} Dateien in {ziel}.")
        return EXIT_LUECKE if any(Path(rel).name in KURSDATEIEN for rel, _ in luecken) else EXIT_OK
    luecken = fuehre_zusammen(haupt=ziel, reserve=quelle, ziel=ziel)
    for rel, n in luecken:
        print(f"{ziel}/{rel}: {n} Einträge aus dem Backup ergänzt.")
    print("Wiederhergestellt." if luecken else "Nichts zu ergänzen, daten/ ist vollständig.")
    return EXIT_OK


if __name__ == "__main__":
    for strom in (sys.stdout, sys.stderr):
        strom.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
