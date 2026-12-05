"""Kurse von J.P.-Morgan-Zertifikaten direkt beim Emittenten (www.jpmorgan-zertifikate.de), Ersatz, wenn onvista sperrt.

Seit 04.12.2026 lehnt onvista Zertifikate mit HTTP 429 ab. Der Nutzer hat am 05.12.2026 entschieden, die Kurse dann
beim Emittenten zu holen, und ausdrücklich erlaubt, dafür den Hinweis der Seite zu bestätigen (Wohnsitz in
Deutschland oder Österreich, keine US-Person, Nutzungsbedingungen). Die Seite merkt sich die Bestätigung im Cookie
"DisclaimedOn" (Ablaufzeit in ms, wie acceptDisclaimer() im Seitenskript); ohne zeigt sie nur den Hinweis.
Geprüft am 05.12.2026: robots.txt erlaubt alles, keine Anmeldung. Abruf wie bei onvista: ehrlicher User-Agent,
bei 403/429 sofort Abbruch (onvista.hole_bytes).

- Produktseite /zertifikate-detail/{ISIN}: Kennung der Kursreihe (Aufruf CreateDetailChart('1,{ISIN},1,814', …))
  und der Briefkurs mit Datum (Kasten "BRIEF").
- /ChartData/GetChartData.json?instruments={Kennung}&chartPeriod=OneYear: ein Geldkurs je Tag = letzter des Tages
  (~22:00), gleich dem onvista-Wert "historie" (56 von 58 Tagen vom 07.09. bis 30.11.2026 genau gleich).
- chartPeriod=Intraday: Minutenwerte des letzten Handelstags mit echten Zeitstempeln (am Samstag, 05.12., der
  04.12.). Daraus der Geldkurs vor 17:30 wie bei Vontobel (04.12.2026: 139,75).
Delta und Theta zeigt die Seite auch, aber nach eigenem Modell (04.12.: Delta 0,0831; onvista am 03.12.: 0,117);
sie werden nicht übernommen, damit die Reihen nicht springen.
"""
import html
import re
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from tracker import onvista, unicredit, vontobel
from tracker.onvista import DatenFehler

# Quelle der Adressen: Produktseite und Seitenskript productdetailbundle.js, geprüft am 05.12.2026.
HOST = "https://www.jpmorgan-zertifikate.de"
SEITE_URL = f"{HOST}/zertifikate-detail"
CHART_URL = f"{HOST}/ChartData/GetChartData.json"
HINWEIS_COOKIE = "DisclaimedOn"
HINWEIS_GUELTIG = timedelta(days=1)      # wie die Seite ohne "Einstellungen merken"
MAX_SEITE_BYTES = 3_000_000              # Produktseite ca. 105 KB
MAX_CHART_BYTES = 2_000_000              # Jahresreihe ca. 4 KB, Minutenreihe ca. 11 KB
ZEITRAUM_TAGE, ZEITRAUM_MINUTEN = "OneYear", "Intraday"
BERLIN = ZoneInfo("Europe/Berlin")
SCHLUSS = vontobel.SCHLUSS               # 17:30 wie bei Vontobel und UniCredit
# Ein Discount-Zertifikat zahlt höchstens Cap × Bezug. Werte weit darüber gehören zu einer anderen Reihe.
MAX_ZU_CAP = 1.5
CHART_AUFRUF = re.compile(r"CreateDetailChart\(\s*'([^']{1,80})'")
BRIEF = re.compile(r'data-field="ask"[^>]*data-item="([A-Z0-9]{1,40})"[^>]*>\s*([0-9.,]{1,20})\s*</span>'
                   r'.{0,400}?<li>\s*(\d{2}\.\d{2}\.\d{4})\s*</li>', re.S)


def _isin(isin):
    if not isinstance(isin, str) or not onvista.ISIN_MUSTER.fullmatch(isin):
        raise ValueError("Ungültige ISIN.")
    return isin


def seite_url(isin):
    return f"{SEITE_URL}/{_isin(isin)}"


def chart_url(kennung, zeitraum):
    return f"{CHART_URL}?instruments={kennung}&chartPeriod={zeitraum}"


def hinweis_kopf(jetzt):
    """Cookie der bestätigten Hinweise: Ablaufzeit in ms, wie es die Seite selbst setzt."""
    return {"Cookie": f"{HINWEIS_COOKIE}={int((jetzt + HINWEIS_GUELTIG).timestamp() * 1000)}"}


def _deutsch(text):
    """"1.234,56" → 1234.56; kein gültiger Kurs → None."""
    try:
        return onvista._kurs(float(text.replace(".", "").replace(",", ".")))
    except (AttributeError, ValueError):
        return None


def parse_seite(text, isin):
    """{"kennung": Kennung der Kursreihe, "brief": {"z_brief", "datum"} oder None} aus der Produktseite."""
    muster = re.compile(rf"\d{{1,3}},{re.escape(isin)},\d{{1,3}},\d{{1,6}}")
    kennung = next((k for k in (html.unescape(m.group(1)) for m in CHART_AUFRUF.finditer(text or ""))
                    if muster.fullmatch(k)), None)
    if kennung is None:
        raise DatenFehler("J.P.-Morgan-Produktseite nennt keine Kursreihe für dieses Zertifikat "
                          "(Hinweis nicht bestätigt oder Seite geändert).")
    brief = None
    for m in BRIEF.finditer(text):
        kurs = _deutsch(m.group(2))
        try:
            tag = datetime.strptime(m.group(3), "%d.%m.%Y").date()
        except ValueError:
            continue
        if m.group(1).endswith(isin) and kurs is not None:
            brief = {"z_brief": kurs, "datum": tag}
            break
    return {"kennung": kennung, "brief": brief}


def parse_chart(d, kennung):
    """[(Zeit Berlin, Geldkurs)] aufsteigend aus der Antwort von GetChartData; nur die Reihe mit dieser Kennung."""
    try:
        reihen = [i for i in d["instruments"] if isinstance(i, dict) and i.get("identifier") == kennung]
    except (KeyError, TypeError):
        raise DatenFehler("J.P.-Morgan-Kursreihe hat einen unerwarteten Aufbau.") from None
    if len(reihen) != 1 or not isinstance(reihen[0].get("data"), list):
        raise DatenFehler("J.P. Morgan liefert keine eindeutige Kursreihe für dieses Zertifikat.")
    erg = []
    for punkt in reihen[0]["data"]:
        if not (isinstance(punkt, list) and len(punkt) >= 2):
            continue
        ms, kurs = onvista._zahl(punkt[0]), onvista._kurs(punkt[1])
        if ms is None or kurs is None:
            continue
        try:
            erg.append((datetime.fromtimestamp(ms / 1000, BERLIN), kurs))
        except (OverflowError, OSError, ValueError):
            continue
    return sorted(erg)


def tageskurse(punkte):
    """{ISO-Datum: letzter Kurs des Tages}."""
    erg = {}
    for zeit, kurs in punkte:
        erg[zeit.date().isoformat()] = kurs
    return dict(sorted(erg.items()))


# Gleiche Regel wie bei UniCredit: nur an Werktagen ab 17:30, mit einem Wert ab 17:30 und keinem aus der Zukunft.
schluss_heute = unicredit.schluss_heute


def _pruefe(kurse, produkt):
    cap, bezug = (produkt or {}).get("cap"), (produkt or {}).get("bezug") or 1.0
    if cap and any(k > cap * bezug * MAX_ZU_CAP for k in kurse.values()):
        raise DatenFehler("J.P.-Morgan-Kursreihe passt nicht zum Cap des Zertifikats.")


def lade(isin, jetzt, produkt=None, **kw):
    """{"historie": {Datum: Geldkurs Handelsschluss} vor heute, "schluss": {heute: Geldkurs 17:30} oder leer,
    "brief": {"z_brief", "datum"} (letzter Briefkurs laut Produktseite) oder None}.

    Die Minutenreihe wird nur geholt, wenn sie zählen kann (Werktag ab 17:30).
    """
    seite = onvista.hole_bytes(seite_url(isin), max_bytes=MAX_SEITE_BYTES, kopf=hinweis_kopf(jetzt), **kw)
    info = parse_seite(seite.decode("utf-8", errors="replace"), isin)
    zeit = jetzt.astimezone(BERLIN)
    heute = zeit.date().isoformat()
    tage = parse_chart(onvista.hole_json(chart_url(info["kennung"], ZEITRAUM_TAGE), max_bytes=MAX_CHART_BYTES, **kw),
                       info["kennung"])
    historie = {d: k for d, k in tageskurse(tage).items() if d < heute}
    if not historie:
        raise DatenFehler("J.P. Morgan liefert keine Tageskurse für dieses Zertifikat.")
    schluss = {}
    if zeit.weekday() < 5 and zeit.time() >= SCHLUSS:
        minuten = onvista.hole_json(chart_url(info["kennung"], ZEITRAUM_MINUTEN), max_bytes=MAX_CHART_BYTES, **kw)
        schluss = schluss_heute(parse_chart(minuten, info["kennung"]), jetzt)
    brief = {"brief": info["brief"]["z_brief"]} if info["brief"] else {}
    _pruefe({**historie, **schluss, **brief}, produkt)
    return {"historie": historie, "schluss": schluss, "brief": info["brief"]}


__all__ = ["seite_url", "chart_url", "hinweis_kopf", "parse_seite", "parse_chart", "tageskurse", "schluss_heute",
           "lade"]
