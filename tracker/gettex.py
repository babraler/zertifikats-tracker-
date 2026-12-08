"""Geld- und Briefkurs 17:30 aus den verzögerten Vorhandelsdaten der Börse gettex (Bayerische Börse).

Dritte Quelle für UniCredit-Zertifikate: Sie springt ein, wenn onvista (429 seit 04.12.2026) und der Emittent
(www.onemarkets.de, 403 seit dem Abend des 08.12.2026) ablehnen. Entscheidung des Nutzers am 08.12.2026: Die Kurse
sollen eigenständig und zuverlässig ankommen; Sperren werden weiterhin nicht umgangen.

Handelsplätze in der EU müssen verzögerte Vor- und Nachhandelsdaten kostenlos veröffentlichen (MiFIR). gettex
stellt sie als Dateien zum Herunterladen bereit (www.gettex.de/handel/delayed-data/pretrade-data/, geprüft am
08.12.2026): je 15 Minuten eine Datei je Segment, höchstens 15 Minuten verzögert, mindestens 24 Stunden abrufbar.
Abruf wie bei den übrigen Quellen: ehrlicher User-Agent, bei 403/429 sofort Abbruch.

- Adresse: {HOST}/delayed-data/MUNC-MUND/pretrade/pretrade.JJJJMMTT.HH.MM.mund.csv.gz. HH.MM ist das Ende des
  Zeitraums in UTC; die Datei enthält die 15 Minuten davor (16.30: 16:15:00 bis 16:29:59 UTC). Zertifikate liegen im
  Freiverkehr (MUND).
- Zeile ohne Kopfzeile: ISIN,Zeit UTC (HH:MM:SS.ffffff),Währung,Geld,Geldmenge,Brief,Briefmenge. Nur Änderungen
  des Quotes (08.12.2026: DE000UN3TQH3 zuletzt um 16:04:11 UTC mit 156,85 / 156,87; von 16:15 bis 16:30 keine).
- Eine Datei hat ca. 700 MB (gepackt, ca. 40 Mio. Zeilen, Download ca. 40 s vom GitHub-Runner). Sie wird daher
  nur gelesen, wenn beide anderen Quellen ablehnen, und nur gestreamt (nichts wird gespeichert).
- Vontobel-, J.P.-Morgan- und BNP-Zertifikate standen am 08.12.2026 nicht darin, nur UniCredit (HVB stellt dort
  die Quotes ihrer Produkte).

Der Geldkurs 17:30 ist der letzte Quote vor 17:30 Berlin, wie bei Vontobel, UniCredit und J.P. Morgan. Weil nur
Änderungen erscheinen, sucht der Abruf rückwärts in bis zu MAX_DATEIEN Dateien (eine Stunde vor 17:30).
Der Brief ist der Brief desselben Quotes (gleicher Zeitpunkt wie der Geldkurs).
"""
import gzip
import time as zeitmodul
import urllib.error
import urllib.request
import zlib
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from tracker import kalender, onvista
from tracker.onvista import AbrufFehler, DatenFehler, GesperrtFehler

HOST = "https://erdk.bayerische-boerse.de:8000"
PFAD = "/delayed-data/MUNC-MUND/pretrade"
SEGMENT = "mund"                      # Freiverkehr: dort liegen die Zertifikate
BERLIN = ZoneInfo("Europe/Berlin")
UTC = timezone.utc
SCHLUSS = time(17, 30)                # Geldkurs 17:30 wie bei den Emittenten
INTERVALL = timedelta(minutes=15)
VEROEFFENTLICHT = timedelta(minutes=20)   # höchstens 15 Minuten verzögert, dazu etwas Luft
MAX_DATEIEN = 4                       # 17:30 bis 16:30 Berlin: 08.12.2026 kam der letzte Quote um 17:04
MAX_ENTPACKT = 12_000_000_000         # entpackt je Datei (08.12.2026: ca. 2,5 GB)
BLOCK = 8 << 20
MAX_ZU_CAP = 1.5                      # wie unicredit.py: Werte weit über Cap × Bezug gehören zu anderem Papier
TAGE_ZURUECK = 10                     # letzter Handelstag höchstens so weit zurück (Ostern, Weihnachten)


def _isin(isin):
    if not isinstance(isin, str) or not onvista.ISIN_MUSTER.fullmatch(isin):
        raise ValueError("Ungültige ISIN.")
    return isin


def datei_url(ende):
    """Adresse der Datei, deren Zeitraum um ende (UTC) endet."""
    e = ende.astimezone(UTC)
    if e.minute % 15 or e.second or e.microsecond:
        raise ValueError("Dateien enden zur vollen Viertelstunde.")
    return f"{HOST}{PFAD}/pretrade.{e:%Y%m%d.%H.%M}.{SEGMENT}.csv.gz"


def schluss_utc(tag):
    """17:30 Berlin am Tag tag, in UTC (Winter 16:30, Sommer 15:30)."""
    return datetime.combine(tag, SCHLUSS, tzinfo=BERLIN).astimezone(UTC)


def letzter_tag(jetzt):
    """Letzter Handelstag, dessen 17:30-Datei schon veröffentlicht ist; None, wenn keiner in TAGE_ZURUECK Tagen."""
    zeit = jetzt.astimezone(BERLIN)
    for zurueck in range(TAGE_ZURUECK + 1):
        tag = zeit.date() - timedelta(days=zurueck)
        if kalender.ist_handelstag(tag) and schluss_utc(tag) + VEROEFFENTLICHT <= jetzt.astimezone(UTC):
            return tag
    return None


def parse_zeile(zeile, tag):
    """(Zeit UTC, Geld, Brief) aus einer Zeile; None, wenn sie nicht passt (Währung, Zahlen, Zeit)."""
    teile = zeile.decode("ascii", errors="replace").strip().split(",")
    if len(teile) < 7 or teile[2] != "EUR":
        return None
    try:
        uhr = time.fromisoformat(teile[1])
        geld, brief = onvista._kurs(float(teile[3])), onvista._kurs(float(teile[5]))
    except ValueError:
        return None
    if geld is None:
        return None
    return datetime.combine(tag, uhr, tzinfo=UTC), geld, brief


def suche(bloecke, isin, tag, bis):
    """Letzter Quote (Zeit, Geld, Brief) der ISIN vor bis (UTC) in den entpackten Blöcken einer Datei, sonst None.

    tag: UTC-Datum der Datei (die Zeilen nennen nur die Uhrzeit). Blöcke dürfen Zeilen an beliebiger Stelle teilen.
    """
    muster = b"\n" + _isin(isin).encode("ascii") + b","
    rest, letzter = b"\n", None
    for block in bloecke:
        daten = rest + block
        ende = daten.rfind(b"\n")
        if ende < 0:
            rest = daten
            continue
        rest, teil = daten[ende:], daten[:ende + 1]
        pos = teil.find(muster)
        while pos >= 0:
            zeilenende = teil.find(b"\n", pos + 1)
            q = parse_zeile(teil[pos + 1:zeilenende], tag)
            if q and q[0] < bis and (letzter is None or q[0] >= letzter[0]):
                letzter = q
            pos = teil.find(muster, zeilenende)
    if rest.strip():
        q = parse_zeile(rest[1:], tag) if rest.startswith(muster) else None
        if q and q[0] < bis and (letzter is None or q[0] >= letzter[0]):
            letzter = q
    return letzter


def _bloecke(antwort):
    entpackt, gesamt = gzip.GzipFile(fileobj=antwort), 0
    while True:
        block = entpackt.read(BLOCK)
        if not block:
            return
        gesamt += len(block)
        if gesamt > MAX_ENTPACKT:
            raise DatenFehler("gettex-Datei ist größer als erlaubt.")
        yield block


def lese_datei(url, isin, tag, bis, *, oeffnen=None, schlafen=zeitmodul.sleep):
    """Letzter Quote der ISIN vor bis in der Datei url; None, wenn die ISIN darin fehlt.

    Gibt es die Datei nicht (404: noch nicht veröffentlicht oder schon gelöscht): DatenFehler. 403/429: Sperre,
    kein Umgehen. Netzfehler und 5xx: bis zu zwei Wiederholungen wie bei onvista.hole_bytes.
    """
    oeffnen = oeffnen or urllib.request.urlopen
    letzter_fehler = None
    for versuch in range(onvista.WIEDERHOLUNGEN + 1):
        if versuch:
            schlafen(onvista.WARTEZEIT_S * versuch)
        req = urllib.request.Request(url, headers={"User-Agent": onvista.USER_AGENT})
        try:
            with oeffnen(req, timeout=onvista.TIMEOUT_S) as antwort:
                return suche(_bloecke(antwort), isin, tag, bis)
        except urllib.error.HTTPError as e:
            if e.code in (403, 429):
                raise GesperrtFehler(onvista._sperr_meldung(e)) from None
            if e.code == 404:
                raise DatenFehler(f"gettex-Datei {url.rsplit('/', 1)[-1]} ist (noch) nicht abrufbar.") from None
            if e.code < 500:
                raise AbrufFehler(f"HTTP {e.code} beim Abruf.") from None
            letzter_fehler = f"HTTP {e.code}"
        except (urllib.error.URLError, TimeoutError, OSError, EOFError, zlib.error) as e:
            letzter_fehler = f"Netz- oder Dateifehler ({type(e).__name__})"
    raise AbrufFehler(f"Abruf fehlgeschlagen nach {onvista.WIEDERHOLUNGEN + 1} Versuchen: {letzter_fehler}.")


def schlusskurs(isin, tag, **kw):
    """{"z_geld", "z_brief", "zeit"}: letzter Quote vor 17:30 Berlin am Tag tag, gesucht in bis zu MAX_DATEIEN
    Dateien rückwärts ab der Datei, die um 17:30 endet. Kein Quote in dieser Zeit: DatenFehler."""
    bis = schluss_utc(tag)
    for i in range(MAX_DATEIEN):
        ende = bis - i * INTERVALL
        # Die Zeilen nennen nur die Uhrzeit; das Datum ist das des Zeitraums (endet nie nach Mitternacht UTC)
        q = lese_datei(datei_url(ende), isin, (ende - INTERVALL).date(), bis, **kw)
        if q is not None:
            return {"zeit": q[0], "z_geld": q[1], "z_brief": q[2]}
    stunden = MAX_DATEIEN * INTERVALL.total_seconds() / 3600
    raise DatenFehler(f"gettex nennt für {tag.isoformat()} keinen Quote in der {stunden:g} h vor 17:30.")


def lade(isin, jetzt, produkt=None, **kw):
    """Wie unicredit.lade: {"historie": {}, "schluss": {Tag: Geldkurs 17:30}, "brief": {"z_brief", "datum"} oder
    None} für den letzten Handelstag, dessen 17:30-Datei schon veröffentlicht ist. Eine Historie gibt es nicht
    (Dateien nur ca. 24 Stunden abrufbar)."""
    tag = letzter_tag(jetzt)
    if tag is None:
        raise DatenFehler("gettex: kein Handelstag in Reichweite.")
    q = schlusskurs(isin, tag, **kw)
    cap, bezug = (produkt or {}).get("cap"), (produkt or {}).get("bezug") or 1.0
    if cap and any(k and k > cap * bezug * MAX_ZU_CAP for k in (q["z_geld"], q["z_brief"])):
        raise DatenFehler("gettex-Quote passt nicht zum Cap des Zertifikats.")
    d = tag.isoformat()
    brief = {"z_brief": q["z_brief"], "datum": tag} if q["z_brief"] else None
    return {"historie": {}, "schluss": {d: q["z_geld"]}, "brief": brief}


__all__ = ["datei_url", "schluss_utc", "letzter_tag", "parse_zeile", "suche", "lese_datei", "schlusskurs", "lade"]
