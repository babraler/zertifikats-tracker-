"""Yahoo Finance als letzte Ersatzquelle für Lücken bei DAX und Basiswert (seit 19.12.2026).

Nur für Tage, an denen Vontobel und onvista keinen Wert lieferten (tracker/luecken.py): Am 06.12.2026 lieferte
Vontobel leere Reihen und onvista sperrte auch den DAX. Yahoo liefert Tagesschlusskurse von Xetra mit dem ehrlichen
User-Agent ohne Anmeldung (geprüft 19.12.2026): ^GDAXI, SAP.DE, BEI.DE. Vergleich mit den gespeicherten Werten
(Vontobel, Wert vor 17:30) vom 18.11. bis 18.12.2026: DAX im Mittel 0,1 % daneben (Schlussauktion 17:35).

Das Symbol einer Aktie kommt aus der Yahoo-Suche nach der ISIN (Börse Xetra, Endung .DE). Werte von heute zählen
nicht (noch kein Schlusskurs); der Aufrufer füllt nur abgeschlossene Tage. Später liefert Vontobel den Tag vielleicht
doch: Dann ersetzt dessen Wert den von Yahoo (speicher.uebernehme_emittent), damit die Reihe einheitlich bleibt.
"""
from datetime import date, datetime, time, timedelta
from urllib.parse import quote
from zoneinfo import ZoneInfo

from tracker import onvista

HOST = "https://query1.finance.yahoo.com"
BERLIN = ZoneInfo("Europe/Berlin")
DAX_SYMBOL = "^GDAXI"
SYMBOLE = {onvista.DAX_ISIN: DAX_SYMBOL}
MAX_BYTES = 2_000_000          # Jahresreihe ca. 40 KB
XETRA_BOERSE = "GER"           # Yahoo-Kürzel für Xetra
DAX_BEREICH = (1_000.0, 100_000.0)


def such_url(isin):
    return f"{HOST}/v1/finance/search?q={quote(isin)}&quotesCount=6&newsCount=0&listsCount=0"


def chart_url(symbol, von, bis):
    """Tageskurse von von bis bis (einschließlich)."""
    p1 = int(datetime.combine(von, time(0), tzinfo=BERLIN).timestamp())
    p2 = int(datetime.combine(bis + timedelta(days=1), time(0), tzinfo=BERLIN).timestamp())
    return f"{HOST}/v8/finance/chart/{quote(symbol)}?period1={p1}&period2={p2}&interval=1d&events=history"


def parse_suche(d):
    """Symbol der Aktie an Xetra (z. B. SAP.DE) aus der Suche, sonst None."""
    treffer = d.get("quotes") if isinstance(d, dict) else None
    for q in treffer if isinstance(treffer, list) else []:
        sym = q.get("symbol") if isinstance(q, dict) else None
        if (isinstance(sym, str) and q.get("quoteType") == "EQUITY" and q.get("exchange") == XETRA_BOERSE
                and sym.endswith(".DE") and 3 <= len(sym) <= 20):
            return sym
    return None


def parse_chart(d, symbol):
    """{Datum (ISO, Berlin): Schlusskurs} aus der Chart-Antwort. Prüft, dass es die angefragte Reihe ist."""
    try:
        r = d["chart"]["result"][0]
        meta, zeiten, schluss = r["meta"], r["timestamp"], r["indicators"]["quote"][0]["close"]
    except (KeyError, IndexError, TypeError):
        raise onvista.DatenFehler("Yahoo: Antwort ohne Kursreihe.") from None
    if meta.get("symbol") != symbol or meta.get("currency") != "EUR":
        raise onvista.DatenFehler(f"Yahoo: falsche Reihe ({meta.get('symbol')}, {meta.get('currency')}).")
    if not isinstance(zeiten, list) or not isinstance(schluss, list) or len(zeiten) != len(schluss):
        raise onvista.DatenFehler("Yahoo: Kursreihe unvollständig.")
    erg = {}
    for t, k in zip(zeiten, schluss):
        if isinstance(t, bool) or not isinstance(t, (int, float)):
            continue
        kurs = onvista._kurs(k)
        if kurs is not None:
            erg[datetime.fromtimestamp(t, BERLIN).date().isoformat()] = round(kurs, 4)
    return erg


def symbol(isin, **kw):
    if isin in SYMBOLE:
        return SYMBOLE[isin]
    sym = parse_suche(onvista.hole_json(such_url(isin), max_bytes=MAX_BYTES, **kw))
    if sym is None:
        raise onvista.DatenFehler(f"Yahoo: kein Xetra-Symbol für {isin}.")
    return sym


def lade(isin, von, heute, **kw):
    """{Datum: Xetra-Schlusskurs} von von bis gestern (heute zählt nicht, noch kein sicherer Schlusskurs)."""
    sym = symbol(isin, **kw)
    reihe = parse_chart(onvista.hole_json(chart_url(sym, von, heute), max_bytes=MAX_BYTES, **kw), sym)
    reihe = {d: k for d, k in reihe.items() if von.isoformat() <= d < heute.isoformat()}
    if sym == DAX_SYMBOL and not all(DAX_BEREICH[0] <= k <= DAX_BEREICH[1] for k in reihe.values()):
        raise onvista.DatenFehler("Yahoo: DAX-Werte unplausibel.")
    return reihe


def passt_zur_reihe(neu, alt, toleranz=0.03):
    """True, wenn neu an den gemeinsamen Tagen höchstens toleranz (relativ) von alt abweicht (Median).

    Schützt vor einer falschen Reihe (anderes Papier, andere Währung). Ohne gemeinsame Tage: True.
    """
    abw = sorted(abs(neu[d] / alt[d] - 1) for d in neu if alt.get(d))
    return not abw or abw[len(abw) // 2] <= toleranz


__all__ = ["lade", "symbol", "passt_zur_reihe", "parse_chart", "parse_suche", "DAX_SYMBOL"]
