"""Abrufe eines Laufs: Quelle je Zertifikat wählen, Sperren je Quelle, Marktdaten nur einmal je Lauf.

Seit 04.12.2026 lehnt onvista Zertifikatsabrufe mit HTTP 429 ab, Aktien und Indizes liefert es weiter.
Deshalb gilt eine Sperre nur für die Quelle, die abgelehnt hat: Jede weitere Anfrage dorthin würde die Sperre
verlängern, die anderen Quellen laufen weiter. Es wird nichts umgangen (Entscheidungslog 09.11.2026).

Zertifikatskurse kommen zuerst vom Emittenten (Vontobel), sonst von onvista.
Basiswert und DAX kommen von onvista, je Wert eine Anfrage für alle Zertifikate des Laufs.
"""
from tracker import onvista, vontobel

VONTOBEL = "vontobel"
ONVISTA_ZERTIFIKATE = "onvista-zertifikate"
ONVISTA_MARKT = "onvista-markt"
NACHRICHTEN = "nachrichten"
NAMEN = {VONTOBEL: "Vontobel", ONVISTA_ZERTIFIKATE: "onvista (Zertifikate)", ONVISTA_MARKT: "onvista (Basiswert/DAX)",
         NACHRICHTEN: "Google News"}
QUELLE_VONTOBEL, QUELLE_ONVISTA = "vontobel", "onvista.de"   # Wert von "quelle" in meta.json


class Sitzung:
    """Gemeinsamer Zustand aller Abrufe eines Laufs. start: ältester Tag der Historien aller Zertifikate."""

    def __init__(self, start, jetzt, **kw):
        self.start, self.jetzt, self.heute, self.kw = start, jetzt, jetzt.date(), kw
        self.sperren, self._markt = {}, {}

    def hole(self, quelle, abruf, *args, **extra):
        """abruf(*args, **kw, **extra) über quelle. Nach einer Sperre dieser Quelle: Fehler ohne Anfrage."""
        if quelle in self.sperren:
            raise onvista.GesperrtFehler(self.sperren[quelle])
        try:
            return abruf(*args, **self.kw, **extra)
        except onvista.AbrufFehler as e:
            fehler = type(e)(f"{NAMEN[quelle]}: {e}")
            if isinstance(e, onvista.GesperrtFehler):
                self.sperren[quelle] = str(fehler)
            raise fehler from None

    def markt(self, art, isin, ab):
        """Xetra-Snapshot und Schlusskurse ab Datum ab (ISO). Ergebnis und Fehler gelten für den ganzen Lauf."""
        schluessel = (art, isin)
        if schluessel not in self._markt:
            try:
                self._markt[schluessel] = self.hole(ONVISTA_MARKT, onvista.lade_wert, art, isin, self.start, self.heute)
            except onvista.AbrufFehler as e:
                self._markt[schluessel] = e
        erg = self._markt[schluessel]
        if isinstance(erg, Exception):
            raise erg
        snap, hist = erg
        return snap, {d: k for d, k in hist.items() if d >= ab}


def bei_vontobel(meta):
    """True oder False laut gespeichertem Emittenten; None, wenn unbekannt (dann fragt der Lauf Vontobel)."""
    e = (meta.get("produkt") or {}).get("emittent")
    return None if not e else "vontobel" in str(e).lower()


def _produkt_brauchbar(p):
    isin = p.get("basis_isin") if isinstance(p, dict) else None
    return p is not None and p.get("cap") is not None and isinstance(isin, str) and bool(
        onvista.ISIN_MUSTER.fullmatch(isin))


def _vontobel_produkt(sitzung, isin, meta):
    """Stammdaten aus meta.json; fehlen sie oder die Art des Basiswerts, von der Produktseite."""
    p = meta.get("produkt")
    if not _produkt_brauchbar(p):
        return sitzung.hole(VONTOBEL, vontobel.lade_produkt, isin)
    if p.get("basis_art"):
        return p
    try:
        return {**p, "basis_art": sitzung.hole(VONTOBEL, vontobel.lade_produkt, isin)["basis_art"]}
    except onvista.AbrufFehler:
        return p    # Art bleibt offen (Abruf nimmt Aktie an), der nächste Lauf fragt erneut


def lade_zertifikat(sitzung, isin, meta, start):
    """Kurse beim Emittenten (Vontobel), sonst bei onvista. Rückgabe dict mit "quelle" und "produkt".

    Vontobel: "kurse" {Datum: Geldkurs 17:30} und "preis" (letzter Geld-/Briefkurs).
    onvista: "historie" {Datum: Schlusskurs} ab start und "snapshot" (Kurse und Kennzahlen jetzt).
    """
    vontobel_bekannt = bei_vontobel(meta)
    if vontobel_bekannt is not False:
        try:
            v = sitzung.hole(VONTOBEL, vontobel.lade, isin, sitzung.jetzt)
            produkt = _vontobel_produkt(sitzung, isin, meta) if v is not None else None
        except onvista.AbrufFehler:
            if vontobel_bekannt:
                raise
            v = None    # Emittent noch unbekannt (oder Produktseite unbrauchbar): onvista versuchen
        if v is not None:
            return {"quelle": QUELLE_VONTOBEL, "produkt": produkt, "kurse": v["kurse"], "preis": v["preis"]}
    z, hist = sitzung.hole(ONVISTA_ZERTIFIKATE, onvista.lade_zertifikat, isin, start, sitzung.heute)
    return {"quelle": QUELLE_ONVISTA, "produkt": z, "historie": hist, "snapshot": z}


def lade_markt(sitzung, art, basis_isin, start):
    """Basiswert und DAX ab start. Rückgabe {"basis": Snapshot, "dax": Snapshot, "historie": {...}}."""
    art = art if art in onvista.PFADE else "STOCK"
    ab = start.isoformat()
    basis, hist_basis = sitzung.markt(art, basis_isin, ab)
    dax, hist_dax = sitzung.markt("INDEX", onvista.DAX_ISIN, ab)
    return {"basis": basis, "dax": dax, "historie": {"basis": hist_basis, "dax": hist_dax}}


__all__ = ["Sitzung", "bei_vontobel", "lade_zertifikat", "lade_markt", "VONTOBEL", "ONVISTA_ZERTIFIKATE",
           "ONVISTA_MARKT", "NACHRICHTEN", "QUELLE_VONTOBEL", "QUELLE_ONVISTA"]
