"""Abrufe eines Laufs: Quelle je Zertifikat wählen, Sperren je Quelle, Marktdaten nur einmal je Lauf.

Seit 04.12.2026 lehnt onvista Zertifikate mit HTTP 429 ab, am Abend auch Aktien; Indizes liefert es weiter.
Sperren gelten also je Kategorie. Deshalb gilt eine Sperre nur für die Quelle (Kategorie), die abgelehnt hat:
Jede weitere Anfrage dorthin würde die Sperre verlängern, die anderen Quellen laufen weiter.
Es wird nichts umgangen (Entscheidungslog 09.11.2026).

Zertifikatskurse kommen zuerst vom Emittenten (Vontobel, mit dem Basiswert zum selben Zeitpunkt), sonst von onvista.
Der DAX kommt zuerst von Vontobel (Wert vor 17:30 wie die Zertifikate), sonst von onvista (Indizes, Xetra-Schluss).
Basiswert der übrigen Zertifikate von onvista (Aktien). Je Wert eine Anfrage für alle Zertifikate des Laufs.
"""
from tracker import onvista, vontobel

VONTOBEL = "vontobel"
ONVISTA_ZERTIFIKATE = "onvista-zertifikate"
ONVISTA_AKTIEN = "onvista-aktien"
ONVISTA_INDIZES = "onvista-indizes"
NACHRICHTEN = "nachrichten"
NAMEN = {VONTOBEL: "Vontobel", ONVISTA_ZERTIFIKATE: "onvista (Zertifikate)", ONVISTA_AKTIEN: "onvista (Aktien)",
         ONVISTA_INDIZES: "onvista (Indizes)", NACHRICHTEN: "Google News"}
QUELLE_VONTOBEL, QUELLE_ONVISTA = "vontobel", "onvista.de"   # Wert von "quelle" in meta.json
# Basiswert/Cap bei Discount-Zertifikaten (unsere: 1,1 bis 1,4). Weit außerhalb ist es die falsche Reihe (z. B. ein Index).
BASIS_ZU_CAP = (0.2, 5.0)


class Sitzung:
    """Gemeinsamer Zustand aller Abrufe eines Laufs. start: ältester Tag der Historien aller Zertifikate."""

    def __init__(self, start, jetzt, **kw):
        self.start, self.jetzt, self.heute, self.kw = start, jetzt, jetzt.date(), kw
        self.sperren, self._markt, self._dax = {}, {}, None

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
                quelle = ONVISTA_INDIZES if art == "INDEX" else ONVISTA_AKTIEN
                self._markt[schluessel] = self.hole(quelle, onvista.lade_wert, art, isin, self.start, self.heute)
            except onvista.AbrufFehler as e:
                self._markt[schluessel] = e
        erg = self._markt[schluessel]
        if isinstance(erg, Exception):
            raise erg
        snap, hist = erg
        return snap, {d: k for d, k in hist.items() if d >= ab}


    def dax(self):
        """DAX für den ganzen Lauf: Vontobel, sonst onvista. Ergebnis oder Fehler gilt für den ganzen Lauf."""
        if self._dax is None:
            try:
                v = self.hole(VONTOBEL, vontobel.lade_dax, self.jetzt)
                self._dax = {"quelle": QUELLE_VONTOBEL, "kurse": v["kurse"], "tag": v["tag"]}
            except onvista.AbrufFehler as fehler_vontobel:
                try:
                    snap, hist = self.markt("INDEX", onvista.DAX_ISIN, self.start.isoformat())
                    self._dax = {"quelle": QUELLE_ONVISTA, "snapshot": snap, "historie": hist,
                                 "tag": snap["datum_berlin"].isoformat() if snap["datum_berlin"] else None}
                except onvista.AbrufFehler as e:
                    self._dax = type(e)(f"DAX: {fehler_vontobel}; {e}")
        if isinstance(self._dax, Exception):
            raise self._dax
        return self._dax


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


def _basis_plausibel(basis, produkt):
    cap = (produkt or {}).get("cap")
    return bool(cap) and all(BASIS_ZU_CAP[0] <= k / cap <= BASIS_ZU_CAP[1] for k in basis.values())


def lade_zertifikat(sitzung, isin, meta, start):
    """Kurse beim Emittenten (Vontobel), sonst bei onvista. Rückgabe dict mit "quelle" und "produkt".

    Vontobel: "kurse" {Datum: Geldkurs 17:30}, "basis" {Datum: Basiswert 17:30} und "preis" (letzter Geld-/Briefkurs).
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
            basis = v["basis"] if _basis_plausibel(v["basis"], produkt) else {}   # sonst Basiswert von onvista
            return {"quelle": QUELLE_VONTOBEL, "produkt": produkt, "kurse": v["kurse"], "basis": basis,
                    "preis": v["preis"]}
    z, hist = sitzung.hole(ONVISTA_ZERTIFIKATE, onvista.lade_zertifikat, isin, start, sitzung.heute)
    return {"quelle": QUELLE_ONVISTA, "produkt": z, "historie": hist, "snapshot": z}


def lade_dax(sitzung, start):
    """DAX ab start. Vontobel: {"quelle", "kurse", "tag"}; onvista: {"quelle", "snapshot", "historie", "tag"}.

    "tag" ist der letzte Tag mit DAX-Kursen (ISO): Daran erkennt der Lauf den Handelstag.
    """
    d, ab = sitzung.dax(), start.isoformat()
    reihe = "kurse" if d["quelle"] == QUELLE_VONTOBEL else "historie"
    return {**d, reihe: {t: k for t, k in d[reihe].items() if t >= ab}}


def lade_wert(sitzung, art, isin, start):
    """Aktie oder Index bei onvista ab start (unbekannte Art gilt als Aktie). Rückgabe {"snapshot", "historie"}."""
    art = art if art in onvista.PFADE else "STOCK"
    snap, hist = sitzung.markt(art, isin, start.isoformat())
    return {"snapshot": snap, "historie": hist}


__all__ = ["Sitzung", "bei_vontobel", "lade_zertifikat", "lade_dax", "lade_wert", "VONTOBEL", "ONVISTA_ZERTIFIKATE",
           "ONVISTA_AKTIEN", "ONVISTA_INDIZES", "NACHRICHTEN", "QUELLE_VONTOBEL", "QUELLE_ONVISTA"]
