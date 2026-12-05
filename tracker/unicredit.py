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
  und übergeht start/end. Deshalb zählt sie nur an Werktagen ab 17:30 und nur ohne Minuten aus der Zukunft.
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
SCHLUSS = vontobel.SCHLUSS    # 17:30 wie bei Vontobel: Geldkurs des letzten Werts davor
ZUKUNFT = timedelta(minutes=5)   # Minuten nach jetzt (plus Toleranz) verraten eine falsch beschriftete Reihe
# Ein Discount-Zertifikat zahlt höchstens Cap × Bezug. Werte weit darüber gehören zu einer anderen Reihe.
MAX_ZU_CAP = 1.5
CHART_ATTR = re.compile(r'data-chart-(intraday-)?src="([^"]{1,1000})"')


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


def schluss_heute(punkte, jetzt):
    """{heute: Geldkurs vor 17:30} aus der Minutenreihe, sonst leer.

    Nur an Werktagen ab 17:30, wenn es einen Wert ab 17:30 gibt (der Schluss ist erfasst) und keinen aus der
    Zukunft: Dann ist die Reihe wirklich von heute und nicht der Vortag mit heutigem Datum.
    """
    zeit = jetzt.astimezone(BERLIN)
    if zeit.weekday() >= 5 or zeit.time() < SCHLUSS or not punkte:
        return {}
    if any(p > zeit + ZUKUNFT for p, _ in punkte):
        return {}
    heute = zeit.date().isoformat()
    kurs = vontobel.schlusskurse(punkte).get(heute)
    return {heute: kurs} if kurs is not None else {}


def _pruefe(kurse, produkt):
    cap, bezug = (produkt or {}).get("cap"), (produkt or {}).get("bezug") or 1.0
    if cap and any(k > cap * bezug * MAX_ZU_CAP for k in kurse.values()):
        raise DatenFehler("UniCredit-Kursreihe passt nicht zum Cap des Zertifikats.")


def lade(isin, jetzt, produkt=None, **kw):
    """{"historie": {Datum: Geldkurs Handelsschluss} vor heute, "schluss": {heute: Geldkurs 17:30} oder leer}.

    Die Minutenreihe wird nur geholt, wenn sie zählen kann (Werktag ab 17:30).
    """
    seite = onvista.hole_bytes(seite_url(isin), max_bytes=MAX_SEITE_BYTES, **kw).decode("utf-8", errors="replace")
    tage_url, intraday_url = parse_seite(seite, isin)
    zeit = jetzt.astimezone(BERLIN)
    heute = zeit.date().isoformat()
    historie = {d: k for d, k in parse_tage(onvista.hole_bytes(tage_url, max_bytes=MAX_CSV_BYTES, **kw)).items()
                if d < heute}
    schluss = {}
    if zeit.weekday() < 5 and zeit.time() >= SCHLUSS:
        punkte = parse_intraday(onvista.hole_bytes(intraday_url, max_bytes=MAX_CSV_BYTES, **kw))
        schluss = schluss_heute(punkte, jetzt)
    _pruefe({**historie, **schluss}, produkt)
    return {"historie": historie, "schluss": schluss}


__all__ = ["seite_url", "parse_seite", "parse_tage", "parse_intraday", "schluss_heute", "lade"]
