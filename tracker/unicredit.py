"""Kurse von UniCredit-Zertifikaten direkt beim Emittenten (www.onemarkets.de), Ersatz, wenn onvista sperrt.

Seit 04.12.2026 lehnt onvista Zertifikate mit HTTP 429 ab (05.12.2026 auch von einem fremden Anschluss schon die
erste Anfrage). Der Nutzer hat am 05.12.2026 entschieden, die Kurse dann beim Emittenten zu holen.
Geprüft am 05.12.2026: kein robots.txt (die Adresse leitet auf die Startseite), keine Anmeldung, kein Schlüssel.
Abruf wie bei onvista: ehrlicher User-Agent, bei 403/429 sofort Abbruch (onvista.hole_bytes).

Die Produktseite nennt die Adressen der Kursreihe (data-chart-src, data-chart-intraday-src). Ohne die
Parameter dort (Basiswert, interne Kennung, Cap, Börse, Handelszeit) antwortet der Dienst mit 404.
- Tagesreihe: "TT.MM.JJJJ;Zertifikat;Basiswert;Cap", durch Leerzeichen getrennt. Der Zertifikatswert ist der
  Geldkurs zum Handelsschluss (22:00), gleich dem onvista-Wert "historie" (±0,01 vom 30.10. bis 30.11.2026).
  Der Basiswert dort ist nicht der Xetra-Schluss und wird nicht übernommen.
- Minutenreihe (intraday=true): "Zeit mit Zone;Zertifikat;Basiswert;Cap" des letzten Handelstags. Achtung:
  Der Dienst beschriftet sie mit seinem heutigen Datum (am Samstag, 05.12.2026, die Werte vom 04.12. als 05.12.)
  und übergeht start/end. Den echten Tag nennt die Produktseite ("Zeitpunkt der zuletzt erfolgten
  Aktualisierung: 04.12.2026 - 22:14:43", dazu Geld 156,47 und Brief 156,66, gleich dem letzten Wert der
  Minutenreihe). Siehe datiere_minuten: So zählt die Reihe auch in der Nacht und am Wochenende danach.
"""
import html
import re
from datetime import datetime, timedelta
from urllib.parse import parse_qs, urlsplit
from zoneinfo import ZoneInfo

from tracker import onvista, vontobel
from tracker.onvista import DatenFehler

# Quelle der Adressen: Produktseite (Weiterleitung von /un3tqh), geprüft am 05.12.2026.
HOST = "https://www.onemarkets.de"
SEITE_URL = f"{HOST}/de/productpage.html"
CSV_PFAD = "/bin/onemarkets-relaunch/multi-chartdata.csv"
MAX_SEITE_BYTES = 3_000_000   # Produktseite ca. 250 KB
MAX_CSV_BYTES = 2_000_000     # Tagesreihe seit Ausgabe ca. 6 KB, Minutenreihe ca. 27 KB
BERLIN = ZoneInfo("Europe/Berlin")
ZUKUNFT = timedelta(minutes=5)   # Minuten nach jetzt (plus Toleranz) verraten eine falsch beschriftete Reihe
# Ein Discount-Zertifikat zahlt höchstens Cap × Bezug. Werte weit darüber gehören zu einer anderen Reihe.
MAX_ZU_CAP = 1.5
CHART_ATTR = re.compile(r'data-chart-(intraday-)?src="([^"]{1,1000})"')
# Kurskasten der Produktseite (data-ls-name = ISIN) und Stand darunter, geprüft am 05.12.2026
GELD = re.compile(r'<span class="bid">\s*([0-9.,]{1,20})\s*</span>')
BRIEF = re.compile(r'<span class="ask">\s*([0-9.,]{1,20})\s*</span>')
STAND = re.compile(r"Zeitpunkt der zuletzt erfolgten Aktualisierung:\s*(\d{2}\.\d{2}\.\d{4})\s*-\s*(\d{2}:\d{2}:\d{2})")
KASTEN_ZEICHEN = 5000           # Kurskasten ca. 2.700 Zeichen
GLEICH = 0.005                  # Kurse auf den Cent gleich


def _isin(isin):
    if not isinstance(isin, str) or not onvista.ISIN_MUSTER.fullmatch(isin):
        raise ValueError("Ungültige ISIN.")
    return isin


def seite_url(isin):
    return f"{SEITE_URL}/{_isin(isin)}"


def _chart_url(roh, isin, intraday):
    """Adresse aus der Seite prüfen: nur der bekannte Pfad auf diesem Host, für genau diese ISIN."""
    pfad = html.unescape(roh)
    teile = urlsplit(pfad)
    if teile.scheme or teile.netloc or teile.path != CSV_PFAD:
        return None
    q = parse_qs(teile.query)
    if q.get("isin") != [isin] or (q.get("intraday") == ["true"]) != intraday:
        return None
    return HOST + pfad


def parse_seite(text, isin):
    """(Adresse der Tagesreihe, Adresse der Minutenreihe) aus der Produktseite."""
    tage = intraday = None
    for m in CHART_ATTR.finditer(text or ""):
        url = _chart_url(m.group(2), isin, bool(m.group(1)))
        if m.group(1):
            intraday = intraday or url
        else:
            tage = tage or url
    if not tage or not intraday:
        raise DatenFehler("UniCredit-Produktseite nennt keine Kursreihe für dieses Zertifikat.")
    return tage, intraday


def _deutsch(text):
    """"1.234,56" → 1234.56; kein gültiger Kurs → None."""
    try:
        return onvista._kurs(float(text.replace(".", "").replace(",", ".")))
    except (AttributeError, ValueError):
        return None


def parse_kurs(text, isin):
    """{"z_geld", "z_brief", "zeit"}: letzter Geld- und Briefkurs laut Produktseite und ihr Stand (Berlin), sonst None.

    Nur aus dem Kurskasten dieser ISIN (data-ls-name); ohne Stand oder ohne Geldkurs: None.
    """
    text = text or ""
    kasten = text.find(f'data-ls-name="{_isin(isin)}"')
    stand = STAND.search(text)
    if kasten < 0 or stand is None:
        return None
    try:
        zeit = datetime.strptime(" ".join(stand.groups()), "%d.%m.%Y %H:%M:%S").replace(tzinfo=BERLIN)
    except ValueError:
        return None
    teil = text[kasten:kasten + KASTEN_ZEICHEN]
    geld, brief = GELD.search(teil), BRIEF.search(teil)
    z_geld = _deutsch(geld.group(1)) if geld else None
    if z_geld is None:
        return None
    return {"z_geld": z_geld, "z_brief": _deutsch(brief.group(1)) if brief else None, "zeit": zeit}


def _felder(inhalt):
    text = inhalt.decode("utf-8", errors="replace") if isinstance(inhalt, bytes) else str(inhalt or "")
    for zeile in text.split():
        teile = zeile.split(";")
        if len(teile) >= 2:
            yield teile


def _zahl(text):
    try:
        return onvista._kurs(float(text))
    except (TypeError, ValueError):
        return None


def parse_tage(inhalt):
    """Tagesreihe {ISO-Datum: Geldkurs zum Handelsschluss}. Ungültige Zeilen fallen weg; gar keine gültige: Fehler."""
    erg = {}
    for teile in _felder(inhalt):
        try:
            tag = datetime.strptime(teile[0], "%d.%m.%Y").date()
        except ValueError:
            continue
        kurs = _zahl(teile[1])
        if kurs is not None:
            erg[tag.isoformat()] = kurs
    if not erg:
        raise DatenFehler("UniCredit liefert keine Tageskurse für dieses Zertifikat.")
    return dict(sorted(erg.items()))


def parse_intraday(inhalt):
    """Minutenreihe [(Zeit Berlin, Geldkurs)] aufsteigend; nur Zeiten mit Zone."""
    erg = []
    for teile in _felder(inhalt):
        try:
            zeit = datetime.fromisoformat(teile[0])
        except ValueError:
            continue
        kurs = _zahl(teile[1])
        if zeit.tzinfo is not None and kurs is not None:
            erg.append((zeit.astimezone(BERLIN), kurs))
    return sorted(erg)


def datiere_minuten(punkte, kurs, jetzt):
    """Minutenreihe mit dem Datum ihres Handelstags, sonst leer.

    Der Dienst beschriftet die Reihe mit seinem heutigen Datum. Trägt sie den Tag des Seitenstands, stimmt sie.
    Trägt sie einen späteren Tag (Nacht, Wochenende), gehört sie zum Tag des Seitenstands, wenn ihr letzter Geldkurs
    gleich dem der Seite ist (04.12.2026: 156,47 um 21:59 und laut Seite um 22:14). Ohne Stand auf der Seite gilt
    die alte Regel: nur eine Reihe mit dem heutigen Datum an einem Werktag. Mehrere Tage oder Widersprüche: leer.
    """
    tage = {p.date() for p, _ in punkte}
    if len(tage) != 1:
        return []
    reihe, heute = tage.pop(), jetzt.astimezone(BERLIN).date()
    if kurs is None:
        return list(punkte) if reihe == heute and heute.weekday() < 5 else []
    echt = kurs["zeit"].date()
    if reihe == echt:
        return list(punkte)
    if echt < reihe and abs(punkte[-1][1] - kurs["z_geld"]) < GLEICH:
        return [(p.replace(year=echt.year, month=echt.month, day=echt.day), k) for p, k in punkte]
    return []


def schlusstage(punkte, jetzt):
    """{Tag: Geldkurs vor 17:30} je abgeschlossenem Tag der Minutenreihe (mit einem Wert ab 17:30), sonst leer.

    Ein Wert aus der Zukunft (mehr als 5 Minuten nach jetzt) verrät eine falsch datierte Reihe: dann leer.
    """
    zeit = jetzt.astimezone(BERLIN)
    if any(p > zeit + ZUKUNFT for p, _ in punkte):
        return {}
    return vontobel.schlusskurse(punkte)


def _pruefe(kurse, produkt):
    cap, bezug = (produkt or {}).get("cap"), (produkt or {}).get("bezug") or 1.0
    if cap and any(k > cap * bezug * MAX_ZU_CAP for k in kurse.values()):
        raise DatenFehler("UniCredit-Kursreihe passt nicht zum Cap des Zertifikats.")


def lade(isin, jetzt, produkt=None, **kw):
    """{"historie": {Datum: Geldkurs Handelsschluss} vor heute, "schluss": {Tag: Geldkurs 17:30} des letzten
    abgeschlossenen Handelstags laut Minutenreihe (oder leer), "brief": {"z_brief", "datum"} oder None}.

    "brief" ist der letzte Briefkurs laut Produktseite mit dem Tag ihres Stands. Die Minutenreihe wird immer geholt:
    Auch ein Lauf in der Nacht oder am Wochenende findet darin noch den 17:30-Kurs des letzten Handelstags.
    """
    seite = onvista.hole_bytes(seite_url(isin), max_bytes=MAX_SEITE_BYTES, **kw).decode("utf-8", errors="replace")
    tage_url, intraday_url = parse_seite(seite, isin)
    kurs = parse_kurs(seite, isin)
    heute = jetzt.astimezone(BERLIN).date().isoformat()
    historie = {d: k for d, k in parse_tage(onvista.hole_bytes(tage_url, max_bytes=MAX_CSV_BYTES, **kw)).items()
                if d < heute}
    punkte = parse_intraday(onvista.hole_bytes(intraday_url, max_bytes=MAX_CSV_BYTES, **kw))
    schluss = schlusstage(datiere_minuten(punkte, kurs, jetzt), jetzt)
    brief = {"z_brief": kurs["z_brief"], "datum": kurs["zeit"].date()} if kurs and kurs["z_brief"] else None
    _pruefe({**historie, **schluss, **({"brief": brief["z_brief"]} if brief else {})}, produkt)
    return {"historie": historie, "schluss": schluss, "brief": brief}


__all__ = ["seite_url", "parse_seite", "parse_kurs", "parse_tage", "parse_intraday", "datiere_minuten",
           "schlusstage", "lade"]
