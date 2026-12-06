"""Kurse von Vontobel-Zertifikaten direkt beim Emittenten (markets.vontobel.com).

Plan B aus dem Entscheidungslog (09.11.2026): Sperrt onvista, kommen die Kurse von der Seite der ausgebenden Bank.
Seit 04.12.2026 lehnt onvista Zertifikatsabrufe mit HTTP 429 ab (auch vom PC aus), seit dem Abend auch Aktien
und in der Nacht zum 05.12. auch Indizes. Deshalb kommen von hier auch Basiswert und DAX.
Geprüft am 04.12.2026: robots.txt erlaubt alles, die Schnittstelle braucht weder Anmeldung noch Schlüssel.
Abruf wie bei onvista: ehrlicher User-Agent, bei 403/429 sofort Abbruch (onvista.hole_bytes).

Gespeichert wird der Geldkurs um 17:30 Uhr Berlin, den Vontobel als Tageswert führt (previousClose 17:29:55).
Für den laufenden Tag zählt nur der 5-Minuten-Balken vor 17:30, nie ein Tagespunkt von heute (dessen Inhalt
während des Tages ist ungeprüft). Werte vom Emittenten werden vor dem Speichern geprüft (Typ, Länge, Bereich).

Seit 06.12.2026 (Sonntag, ab 00:00) antwortet Vontobel zeitweise mit leeren Kursreihen ("series": [] oder
"points": [], isSuccess true); volle Antworten kamen nur noch aus dem Zwischenspeicher des Servers. Deshalb:
leere Reihe erneut anfragen (_hole_reihen), und der letzte Preis ersetzt den Schlusskurs (preis_schluss).
"""
import json
import re
from datetime import datetime, time, timezone
from time import sleep
from zoneinfo import ZoneInfo

from tracker import kalender, onvista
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
# Vontobel-Basiswert "DAX®": Kennung aus /v1/underlyings/search?Query=DAX, geprüft am 05.12.2026.
# Tageswert = Balken 17:25 (03.12.2026: 25.826,61; Xetra-Schluss laut onvista 25.812,68), wie bei den Zertifikaten.
DAX_KENNUNG = 64
DAX_BEREICH = (1_000.0, 100_000.0)   # Plausibilität: eine andere Reihe (Aktie, falsche Kennung) fällt sofort auf
LEER_VERSUCHE = 3     # leere Kursreihe: so oft fragen (06.12.2026: Antworten wechselten zwischen leer und voll)
LEER_PAUSE_S = 5.0    # Pause vor dem zweiten Versuch, vor dem dritten doppelt so lang
# Aktien als Basiswert (05.12.2026): Kennung über /v1/underlyings/search?Query={ISIN} (SAP DE0007164600 → 82, genau
# ein Treffer; dieselbe Kennung trägt die Basiswertreihe in den Kursreihen der Vontobel-SAP-Zertifikate).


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


def basiswert_url(kennung, bereich):
    """Kursreihe eines Vontobel-Basiswerts (Adresse aus dem Seitenskript: /v1/charts/underlyings/{id}/detail/{range})."""
    return f"{BASIS_URL}/charts/underlyings/{int(kennung)}/detail/{int(bereich)}?c={KULTUR}"


def suche_url(isin):
    return f"{BASIS_URL}/underlyings/search?Query={_isin(isin)}&c={KULTUR}"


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


def _leer(d):
    """True, wenn eine Kursreihen-Antwort keinen einzigen Kurs enthält (keine Reihe oder nur Reihen ohne Punkte)."""
    try:
        serien = d["payload"]["series"]
    except (KeyError, TypeError):
        return False     # falscher Aufbau: Den meldet die Auswertung danach
    return isinstance(serien, list) and not any(isinstance(s, dict) and s.get("points") for s in serien)


def _wiederholt(holen, ist_leer, versuche, **kw):
    """holen() bis zu versuche Mal, solange die Antwort leer ist; Pause LEER_PAUSE_S, vor dem dritten doppelt so lang.

    Nach den Versuchen kommt die letzte Antwort zurück, auch wenn sie leer ist.
    """
    schlafen = kw.get("schlafen") or sleep
    for versuch in range(versuche):
        if versuch:
            schlafen(LEER_PAUSE_S * versuch)
        antwort = holen()
        if not ist_leer(antwort):
            break
    return antwort


def _hole_reihen(url, **kw):
    """Antwort einer Kursreihen-Adresse; ist sie leer, bis zu LEER_VERSUCHE Anfragen mit wachsender Pause.

    Eine leere Antwort ist keine Sperre (HTTP 200, isSuccess true). Nach den Versuchen kommt sie leer zurück.
    """
    return _wiederholt(lambda: onvista.hole_json(url, **kw), _leer, LEER_VERSUCHE, **kw)


def _hole_preis(isin, bekannt, **kw):
    """Letzter Preis oder None, wenn die Antwort leer bleibt.

    Leer heißt sonst: kein Vontobel-Produkt (204). Ist es laut meta.json eines (bekannt), ist eine leere Antwort eine
    Störung (06.12.2026 01:46: DE000VY25MH8 leer, wenige Minuten später wieder da): dann bis zu LEER_VERSUCHE Anfragen.
    """
    return _wiederholt(lambda: lade_preis(isin, **kw), lambda p: p is None, LEER_VERSUCHE if bekannt else 1, **kw)


def _serien(d, isin):
    """(Reihe des Zertifikats, Reihe des Basiswerts oder None). Basiswert nur, wenn es genau eine andere Reihe gibt."""
    try:
        serien = [s for s in d["payload"]["series"] if isinstance(s, dict)]
    except (KeyError, TypeError):
        raise DatenFehler("Vontobel-Kursreihe hat einen unerwarteten Aufbau.") from None
    produkt = [s for s in serien if s.get("isProduct") is True and s.get("priceIdentifier") == isin]
    if not produkt:
        raise DatenFehler("Vontobel liefert keine Kursreihe für dieses Zertifikat.")
    andere = [s for s in serien if s.get("isProduct") is False]
    return produkt[0], andere[0] if len(andere) == 1 else None


def _reihe(d, kennung):
    """Die eine Reihe des Basiswerts kennung in einer Basiswert-Antwort."""
    try:
        serien = [s for s in d["payload"]["series"] if isinstance(s, dict)]
    except (KeyError, TypeError):
        raise DatenFehler("Vontobel-Basiswertreihe hat einen unerwarteten Aufbau.") from None
    passend = [s for s in serien if s.get("isProduct") is False and str(s.get("priceIdentifier")) == str(kennung)]
    if len(passend) != 1:
        raise DatenFehler("Vontobel liefert keine eindeutige Kursreihe für diesen Basiswert.")
    return passend[0]


def _gueltig(serie, feld):
    """[(Zeitpunkt UTC, Kurs)] aufsteigend, ungültige Punkte fallen weg."""
    erg, punkte = [], (serie or {}).get("points")
    for p in punkte if isinstance(punkte, list) else []:
        if not isinstance(p, dict):
            continue
        zeit, kurs = _zeitpunkt(p.get("timestamp")), onvista._kurs(p.get(feld))
        if zeit is not None and kurs is not None:
            erg.append((zeit, kurs))
    return sorted(erg)


def _je_tag(punkte):
    return dict(sorted((z.date().isoformat(), k) for z, k in punkte))


def parse_tage(d, isin):
    """Tageskurse {ISO-Datum: Geldkurs 17:30}. Das Datum ist der UTC-Tag des Zeitstempels (00:00 UTC)."""
    return _je_tag(_gueltig(_serien(d, isin)[0], "bid"))


def parse_basis_tage(d, isin):
    """Basiswert je Tag {ISO-Datum: Kurs} zum selben Zeitpunkt wie der Geldkurs (Balken vor 17:30, nicht Xetra).

    Geprüft am 04.12.2026: Tageswert SAP 03.12. = 186,29 = Balken 17:25; Xetra-Schluss war 186,02.
    """
    return _je_tag(_gueltig(_serien(d, isin)[1], "close"))


def parse_intraday(d, isin):
    return [(z.astimezone(BERLIN), k) for z, k in _gueltig(_serien(d, isin)[0], "bid")]


def parse_basis_intraday(d, isin):
    return [(z.astimezone(BERLIN), k) for z, k in _gueltig(_serien(d, isin)[1], "close")]


def schlusskurse(punkte, schluss=SCHLUSS, fertig=None):
    """{Berliner Datum: Kurs des letzten Balkens vor schluss}, nur für abgeschlossene Tage.

    Abgeschlossen ist ein Tag mit einem Balken ab schluss (der Schlusszeitpunkt ist vorbei und erfasst) oder,
    falls fertig gegeben ist, ein Tag aus fertig (für den Basiswert: die Tage, an denen das Zertifikat schloss).
    """
    vorher, danach = {}, set()
    for zeit, kurs in sorted(punkte):
        tag = zeit.astimezone(BERLIN)
        if tag.time() < schluss:
            vorher[tag.date().isoformat()] = kurs
        else:
            danach.add(tag.date().isoformat())
    tage = danach if fertig is None else set(fertig)
    return {d: k for d, k in sorted(vorher.items()) if d in tage}


def preis_schluss(preis, jetzt):
    """{Tag: Geldkurs} aus dem letzten Preis, wenn er der Schlusskurs eines abgeschlossenen Tags ist; sonst leer.

    Vontobel führt als Tageswert den letzten Geldkurs vor 17:30. Liegt der letzte Preis vor 17:30 und ist sein Tag
    vorbei (ein früherer Tag oder heute ab 17:30), ist er genau dieser Wert: Er bleibt bis zum nächsten
    Handelsbeginn stehen (06.12.2026: Preis 04.12. 17:29:59, Geld 146,73 wie die Tagesreihe). Ein Preis ab 17:30
    zählt nicht (04.12.2026 um 17:36 stand dort ein späterer Kurs), ebenso wenig ein Preis vom 24.12. oder 31.12.:
    Vontobel stellt dann Kurse, Xetra ruht (kalender.py).
    """
    p, zeit = preis["zeit"].astimezone(BERLIN), jetzt.astimezone(BERLIN)
    if p.time() >= SCHLUSS or p > zeit or not kalender.ist_handelstag(p.date()):
        return {}
    if p.date() < zeit.date() or zeit.time() >= SCHLUSS:
        return {p.date().isoformat(): preis["z_geld"]}
    return {}


def lade(isin, jetzt, bekannt=False, **kw):
    """Preis, Schlusskurse {Datum: Geldkurs 17:30} und Basiswert zur selben Zeit bis heute.

    None, wenn es kein Vontobel-Produkt ist. bekannt: laut meta.json ein Vontobel-Produkt; bleibt der Preis dann leer,
    ist "preis" None und die Kurse kommen allein aus den Reihen (ohne Briefkurs). Liefert Vontobel weder Preis noch
    Tagesreihe: DatenFehler. "basis" ist leer, wenn Vontobel keine eindeutige Basiswertreihe liefert. "hinweis" steht
    nur da, wenn der Preis oder die Tagesreihe leer blieb.

    Vergangene Tage kommen aus der Tagesreihe. Heute kommt nur aus den 5-Minuten-Balken und erst ab 17:30
    (jetzt, nicht der Zeitstempel des letzten Preises: der bleibt bei ruhigem Kurs stehen). Fehlt der Tag des
    letzten Preises in beiden Reihen (leer oder veraltet), kommt sein Geldkurs aus dem Preis (preis_schluss).
    """
    preis = _hole_preis(isin, bekannt, **kw)
    if preis is None and not bekannt:
        return None
    zeit = jetzt.astimezone(BERLIN)
    heute = zeit.date().isoformat()
    tage = _hole_reihen(chart_url(isin, BEREICH_TAGE), **kw)
    leer = _leer(tage)
    if leer and preis is None:
        raise DatenFehler("Vontobel liefert gerade weder Preis noch Kursreihe (leere Antworten).")
    kurse, basis = {}, {}
    if not leer:
        kurse, basis = _bis(parse_tage(tage, isin), heute, False), _bis(parse_basis_tage(tage, isin), heute, False)
    if zeit.time() >= SCHLUSS:
        intraday = _hole_reihen(chart_url(isin, BEREICH_INTRADAY), **kw)
        if not _leer(intraday):
            schluss = _bis(schlusskurse(parse_intraday(intraday, isin)), heute, True)
            kurse = {**schluss, **kurse}
            # Basiswert zum Schlusszeitpunkt des Zertifikats, auch wenn seine eigene Reihe vor 17:30 endet
            basis = {**_bis(schlusskurse(parse_basis_intraday(intraday, isin), fertig=schluss), heute, True), **basis}
    aus_preis = {}
    if preis is not None:
        aus_preis = {d: k for d, k in _bis(preis_schluss(preis, zeit), heute, True).items() if d not in kurse}
    erg = {"preis": preis, "kurse": dict(sorted({**kurse, **aus_preis}.items())), "basis": dict(sorted(basis.items()))}
    if preis is None:
        erg["hinweis"] = "Vontobel liefert gerade keinen Preis; Geldkurse aus der Kursreihe, ohne Briefkurs."
    elif leer:
        tag = "".join(f"; Geldkurs vom {_datum_de(d)} aus dem letzten Preis" for d in aus_preis)
        erg["hinweis"] = f"Vontobel liefert gerade keine Kursreihe{tag}."
    return erg


def _datum_de(iso):
    """2026-12-04 → 04.12.2026"""
    return ".".join(reversed(iso.split("-")))


def lade_dax(jetzt, **kw):
    """DAX bei Vontobel: {"kurse": {Datum: Wert vor 17:30}, "tag": letzter Tag mit Kursen (ISO) oder None}.

    Gleiche Regeln wie beim Zertifikat: vergangene Tage aus der Tagesreihe, heute nur aus den 5-Minuten-Balken und
    erst ab 17:30. "tag" ist der letzte Tag mit Kursen (der DAX wird nur an Handelstagen berechnet); heute vor 17:30
    nur, wenn die Tagesreihe heute schon führt. Die 5-Minuten-Reihe läuft bis 22:00, ihr 17:25-Balken ist der
    Tageswert der Tagesreihe (geprüft am 05.12.2026 für den 03. und 04.12.).
    """
    return lade_basiswert(DAX_KENNUNG, jetzt, DAX_BEREICH, "DAX", **kw)


def lade_basiswert(kennung, jetzt, bereich=None, name="Basiswert", **kw):
    """Kurse eines Vontobel-Basiswerts wie beim DAX (Werte vor 17:30). bereich: (min, max) zur Plausibilität."""
    zeit = jetzt.astimezone(BERLIN)
    heute = zeit.date().isoformat()
    tage = _hole_reihen(basiswert_url(kennung, BEREICH_TAGE), **kw)
    if _leer(tage):
        raise DatenFehler(f"Vontobel liefert gerade keine {name}-Kurse (leere Kursreihe).")
    alle = _je_tag(_gueltig(_reihe(tage, kennung), "close"))
    if not alle:
        raise DatenFehler(f"Vontobel liefert keine {name}-Kurse.")
    kurse = _bis(alle, heute, False)
    if zeit.time() >= SCHLUSS:
        intraday = _hole_reihen(basiswert_url(kennung, BEREICH_INTRADAY), **kw)
        balken = [] if _leer(intraday) else [(z.astimezone(BERLIN), k)
                                             for z, k in _gueltig(_reihe(intraday, kennung), "close")]
        kurse = {**_bis(schlusskurse(balken), heute, True), **kurse}
        alle = {**alle, **{z.date().isoformat(): k for z, k in balken}}
    if bereich and any(not bereich[0] <= k <= bereich[1] for k in kurse.values()):
        raise DatenFehler(f"Vontobel-{name}-Reihe enthält unplausible Werte.")
    tage = [d for d in alle if d <= heute]
    return {"kurse": dict(sorted(kurse.items())), "tag": max(tage) if tage else None}


def parse_suche(d):
    """Kennung des einen Basiswerts aus der Suche nach seiner ISIN. Kein oder mehrere Treffer: DatenFehler."""
    try:
        treffer = [i for i in d["payload"]["items"] if isinstance(i, dict)]
    except (KeyError, TypeError):
        raise DatenFehler("Vontobel-Basiswertsuche hat einen unerwarteten Aufbau.") from None
    kennung = treffer[0].get("key") if len(treffer) == 1 else None
    if isinstance(kennung, bool) or not isinstance(kennung, int) or kennung <= 0:
        raise DatenFehler("Vontobel kennt diesen Basiswert nicht eindeutig.")
    return kennung


def lade_aktie(isin, jetzt, **kw):
    """Aktie als Basiswert bei Vontobel: {"kurse", "tag"} wie lade_dax, Kennung über die Suche nach der ISIN."""
    inhalt = onvista.hole_bytes(suche_url(isin), **kw)
    if not inhalt.strip():
        raise DatenFehler("Vontobel kennt diesen Basiswert nicht.")
    try:
        kennung = parse_suche(json.loads(inhalt))
    except (ValueError, RecursionError):
        raise DatenFehler("Vontobel-Basiswertsuche ist kein gültiges JSON.") from None
    return lade_basiswert(kennung, jetzt, name="Basiswert", **kw)


def _bis(kurse, heute, mit_heute):
    return {d: k for d, k in kurse.items() if d < heute or (mit_heute and d == heute)}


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


__all__ = ["preis_url", "chart_url", "basiswert_url", "suche_url", "seite_url", "lade_dax", "lade_basiswert",
           "parse_suche", "lade_aktie", "parse_preis", "lade_preis", "parse_tage", "parse_basis_tage",
           "parse_intraday", "parse_basis_intraday", "preis_schluss",
           "schlusskurse", "lade", "parse_produkt", "lade_produkt", "kennzahlen"]
