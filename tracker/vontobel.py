"""Kurse von Vontobel-Zertifikaten direkt beim Emittenten (markets.vontobel.com).

Plan B aus dem Entscheidungslog (09.11.2026): Sperrt onvista, kommen die Kurse von der Seite der ausgebenden Bank.
Seit 04.12.2026 lehnt onvista Zertifikatsabrufe mit HTTP 429 ab (auch vom PC aus), Aktien und Indizes liefert es weiter.
Geprüft am 04.12.2026: robots.txt erlaubt alles, die Schnittstelle braucht weder Anmeldung noch Schlüssel.
Abruf wie bei onvista: ehrlicher User-Agent, bei 403/429 sofort Abbruch (onvista.hole_bytes).

Gespeichert wird der Geldkurs um 17:30 Uhr Berlin, den Vontobel als Tageswert führt (previousClose 17:29:55).
Für den laufenden Tag zählt nur der 5-Minuten-Balken vor 17:30, nie ein Tagespunkt von heute (dessen Inhalt
während des Tages ist ungeprüft). Werte vom Emittenten werden vor dem Speichern geprüft (Typ, Länge, Bereich).
"""
import json
import re
from datetime import datetime, time, timezone
from zoneinfo import ZoneInfo

from tracker import onvista
from tracker.onvista import DatenFehler

# Quelle der Adressen: Netzwerkabrufe der Produktseite, geprüft am 04.12.2026.
BASIS_URL = "https://markets.vontobel.com/api/v1"
SEITE_URL = "https://markets.vontobel.com/de-de/produkte/anlage/discount-zertifikate"
KULTUR = "de-de"
BEREICH_INTRADAY = 1   # Geldkurse in 5-Minuten-Balken, heute und der Handelstag davor (geprüft: 255 Punkte)
BEREICH_TAGE = 4       # ein Geldkurs je Tag seit Ausgabe, Zeitstempel 00:00 UTC des Tages (geprüft: 155 Punkte)
SCHLUSS = time(17, 30)  # Vontobel-Tageswert = letzter Balken vor 17:30 Berlin (30.11.2026: 146,38 = Balken 17:25)
MAX_SEITE_BYTES = 2_000_000   # Produktseite ca. 190 KB
ART_DISCOUNT = "Discount-Zertifikat"
BERLIN = ZoneInfo("Europe/Berlin")
ISIN_MUSTER = onvista.ISIN_MUSTER
WKN_MUSTER = re.compile(r"[A-Z0-9]{6}")
MAX_TEXT = 80                 # Namen aus der Produktseite (längster echter: ca. 40 Zeichen)
BEZUG_BEREICH = (1e-4, 1e4)   # Bezugsverhältnis; Discount-Zertifikate liegen praktisch bei 0,01 bis 1
NEXT_DATA = re.compile(r'<script id="__NEXT_DATA__" type="application/json"[^>]*>(.*?)</script>', re.S)
ART_BASIS = {2: "STOCK"}   # Vontobel-Typ des Basiswerts → onvista-Art; Unbekanntes gilt als Aktie wie bisher


def _isin(isin):
    if not isinstance(isin, str) or not ISIN_MUSTER.fullmatch(isin):
        raise ValueError("Ungültige ISIN.")
    return isin


def _text(wert, laenge=MAX_TEXT):
    """Text vom Emittenten: nur Zeichenketten, ohne Steuerzeichen, gekürzt; sonst None."""
    if not isinstance(wert, str):
        return None
    t = "".join(c for c in wert if c.isprintable()).strip()[:laenge]
    return t or None


def preis_url(isin):
    return f"{BASIS_URL}/prices/{_isin(isin)}/latest?c={KULTUR}"


def chart_url(isin, bereich):
    return f"{BASIS_URL}/charts/products/{_isin(isin)}/detail/{int(bereich)}?c={KULTUR}"


def seite_url(isin):
    return f"{SEITE_URL}/{_isin(isin)}"


def _zeit(text):
    try:
        z = datetime.fromisoformat(text)
    except (TypeError, ValueError):
        return None
    return z if z.tzinfo else z.replace(tzinfo=timezone.utc)


def _zeitpunkt(ms):
    if isinstance(ms, bool) or not isinstance(ms, (int, float)):
        return None
    try:
        return datetime.fromtimestamp(ms / 1000, timezone.utc)
    except (OverflowError, OSError, ValueError):
        return None


def parse_preis(d):
    """Letzter Geld- und Briefkurs mit Zeit. Ohne Geldkurs oder Zeit: DatenFehler."""
    if not isinstance(d, dict):
        raise DatenFehler("Vontobel-Preis hat einen unerwarteten Aufbau.")
    geld, zeit = onvista._kurs(d.get("bid")), _zeit(d.get("latestTimestamp"))
    if geld is None or zeit is None:
        raise DatenFehler("Vontobel-Preis ohne Geldkurs oder Zeit.")
    return {"z_geld": geld, "z_brief": onvista._kurs(d.get("ask")), "zeit": zeit}


def lade_preis(isin, **kw):
    """Preis des Zertifikats; None, wenn es kein Vontobel-Produkt ist (Vontobel antwortet dann mit 204 ohne Inhalt)."""
    inhalt = onvista.hole_bytes(preis_url(isin), **kw)
    if not inhalt.strip():
        return None
    try:
        return parse_preis(json.loads(inhalt))
    except (ValueError, RecursionError):
        raise DatenFehler("Vontobel-Preis ist kein gültiges JSON.") from None


def _punkte(d, isin):
    try:
        serien = d["payload"]["series"]
        if not isinstance(serien, list):
            raise TypeError
    except (KeyError, TypeError):
        raise DatenFehler("Vontobel-Kursreihe hat einen unerwarteten Aufbau.") from None
    for s in serien:
        if isinstance(s, dict) and s.get("isProduct") and s.get("priceIdentifier") == isin:
            return [p for p in (s.get("points") or []) if isinstance(p, dict)]
    raise DatenFehler("Vontobel liefert keine Kursreihe für dieses Zertifikat.")


def _gueltig(d, isin):
    """[(Zeitpunkt UTC, Geldkurs)] aufsteigend, ungültige Punkte fallen weg."""
    erg = []
    for p in _punkte(d, isin):
        zeit, kurs = _zeitpunkt(p.get("timestamp")), onvista._kurs(p.get("bid"))
        if zeit is not None and kurs is not None:
            erg.append((zeit, kurs))
    return sorted(erg)


def parse_tage(d, isin):
    """Tageskurse {ISO-Datum: Geldkurs 17:30}. Das Datum ist der UTC-Tag des Zeitstempels (00:00 UTC)."""
    return dict(sorted((z.date().isoformat(), k) for z, k in _gueltig(d, isin)))


def parse_intraday(d, isin):
    return [(z.astimezone(BERLIN), k) for z, k in _gueltig(d, isin)]


def schlusskurse(punkte, schluss=SCHLUSS):
    """{Berliner Datum: Geldkurs des letzten Balkens vor schluss}, nur für Tage mit einem Balken ab schluss.

    Der Balken ab schluss zeigt, dass der Schlusszeitpunkt vorbei und erfasst ist.
    """
    vorher, danach = {}, set()
    for zeit, kurs in sorted(punkte):
        tag = zeit.astimezone(BERLIN)
        if tag.time() < schluss:
            vorher[tag.date().isoformat()] = kurs
        else:
            danach.add(tag.date().isoformat())
    return {d: k for d, k in sorted(vorher.items()) if d in danach}


def lade(isin, jetzt, **kw):
    """Preis und Schlusskurse {Datum: Geldkurs 17:30} bis heute; None, wenn es kein Vontobel-Produkt ist.

    Vergangene Tage kommen aus der Tagesreihe. Heute kommt nur aus den 5-Minuten-Balken und erst ab 17:30
    (jetzt, nicht der Zeitstempel des letzten Preises: der bleibt bei ruhigem Kurs stehen).
    """
    preis = lade_preis(isin, **kw)
    if preis is None:
        return None
    zeit = jetzt.astimezone(BERLIN)
    heute = zeit.date().isoformat()
    tage = {d: k for d, k in parse_tage(onvista.hole_json(chart_url(isin, BEREICH_TAGE), **kw), isin).items()
            if d < heute}
    schluss = {}
    if zeit.time() >= SCHLUSS:
        punkte = parse_intraday(onvista.hole_json(chart_url(isin, BEREICH_INTRADAY), **kw), isin)
        schluss = {d: k for d, k in schlusskurse(punkte).items() if d <= heute}
    return {"preis": preis, "kurse": dict(sorted({**schluss, **tage}.items()))}


def _seitendaten(html):
    m = NEXT_DATA.search(html or "")
    try:
        a = json.loads(m.group(1))["props"]["pageProps"]["additionalData"]
        return a["data"], a.get("primaryFeatures") or [], a.get("underlyings") or []
    except (AttributeError, ValueError, KeyError, TypeError, RecursionError):
        raise DatenFehler("Vontobel-Produktseite enthält keine Produktdaten.") from None


def _faellig(features):
    for f in features:
        if isinstance(f, dict) and "FinalFixing" in str(f.get("$type")):
            z = _zeit(f.get("date"))
            return z.date().isoformat() if z else None
    return None


def _bezug(wert):
    if wert is None:
        return 1.0
    b = onvista._kurs(wert)
    if b is None or not BEZUG_BEREICH[0] <= b <= BEZUG_BEREICH[1]:
        raise DatenFehler("Vontobel-Produktseite nennt ein unplausibles Bezugsverhältnis.")
    return b


def parse_produkt(html, isin):
    """Stammdaten wie in meta.json (produkt). Nur Discount-Zertifikate der angefragten ISIN."""
    data, features, basiswerte = _seitendaten(html)
    if not isinstance(data, dict) or data.get("isin") != isin:
        raise DatenFehler("Vontobel-Produktseite gehört zu einer anderen ISIN.")
    if data.get("associationName") != ART_DISCOUNT:
        raise DatenFehler(f"Kein Discount-Zertifikat (Typ {_text(data.get('associationName'), 40)}).")
    b = basiswerte[0] if basiswerte and isinstance(basiswerte[0], dict) else {}
    wkn, basis_isin, name = _text(data.get("wkn"), 6), _text(b.get("isin"), 12), _text(data.get("name"))
    return {
        "isin": isin, "wkn": wkn if wkn and WKN_MUSTER.fullmatch(wkn) else None,
        "name": f"Discount-Zertifikat auf {name}" if name else "Discount-Zertifikat",
        "emittent": "Vontobel", "cap": onvista._kurs(data.get("strikePrice")),
        "bezug": _bezug(data.get("ratio")), "faellig": _faellig(features), "basis_name": _text(b.get("name")),
        "basis_isin": basis_isin if basis_isin and ISIN_MUSTER.fullmatch(basis_isin) else None,
        "basis_art": ART_BASIS.get(b.get("type"), "STOCK"),
    }


def lade_produkt(isin, **kw):
    html = onvista.hole_bytes(seite_url(isin), max_bytes=MAX_SEITE_BYTES, **kw).decode("utf-8", errors="replace")
    return parse_produkt(html, isin)


def kennzahlen(produkt, zeile):
    """Maximalertrag wie onvista auf den Geldkurs, Discount auf den Briefkurs (ersatzweise Geldkurs) zum Schlusskurs."""
    cap, bezug = produkt.get("cap"), produkt.get("bezug") or 1.0
    geld, brief, basis = zeile.get("z_geld"), zeile.get("z_brief"), zeile.get("basis")
    erg = {"max_ertrag_eur": None, "max_ertrag_pct": None, "discount_pct": None}
    if cap and geld:
        erg["max_ertrag_eur"] = round(cap * bezug - geld, 6)
        erg["max_ertrag_pct"] = (cap * bezug - geld) / geld * 100
    kauf = brief or geld
    if kauf and basis:
        erg["discount_pct"] = (1 - kauf / (basis * bezug)) * 100
    return erg


__all__ = ["preis_url", "chart_url", "seite_url", "parse_preis", "lade_preis", "parse_tage", "parse_intraday",
           "schlusskurse", "lade", "parse_produkt", "lade_produkt", "kennzahlen"]
