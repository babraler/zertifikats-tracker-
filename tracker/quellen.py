"""Abrufe eines Laufs: Quelle je Zertifikat wählen, Sperren je Quelle, Marktdaten nur einmal je Lauf.

Seit 04.12.2026 lehnt onvista Zertifikate mit HTTP 429 ab, am Abend auch Aktien; Indizes liefert es weiter.
Sperren gelten also je Kategorie. Deshalb gilt eine Sperre nur für die Quelle (Kategorie), die abgelehnt hat:
Jede weitere Anfrage dorthin würde die Sperre verlängern, die anderen Quellen laufen weiter.
Es wird nichts umgangen (Entscheidungslog 09.11.2026).

Zertifikatskurse kommen zuerst vom Emittenten (Vontobel, mit dem Basiswert zum selben Zeitpunkt), sonst von onvista.
UniCredit- und J.P.-Morgan-Zertifikate kommen von onvista (mit Brief, Delta, Theta, IV); lehnt onvista ab, vom
Emittenten (unicredit.py, jpmorgan.py). Lehnt bei UniCredit auch der Emittent ab, kommt der Quote 17:30 von der Börse
gettex (gettex.py, verzögerte Vorhandelsdaten; seit 08.12.2026).
Der DAX kommt zuerst von Vontobel (Wert vor 17:30 wie die Zertifikate), sonst von onvista (Indizes, Xetra-Schluss).
Basiswert (Aktie) der übrigen Zertifikate ebenso zuerst von Vontobel (Suche nach der ISIN), sonst von onvista (Aktien).
Je Wert eine Abfrage für alle Zertifikate des Laufs.
"""
from tracker import gettex, jpmorgan, onvista, unicredit, vontobel, yahoo

VONTOBEL = "vontobel"
UNICREDIT = "unicredit"
JPMORGAN = "jpmorgan"
GETTEX = "gettex"
ONVISTA_ZERTIFIKATE = "onvista-zertifikate"
ONVISTA_AKTIEN = "onvista-aktien"
ONVISTA_INDIZES = "onvista-indizes"
NACHRICHTEN = "nachrichten"
YAHOO = "yahoo"   # nur für Lücken bei DAX und Basiswert (luecken.py, yahoo.py)
NAMEN = {VONTOBEL: "Vontobel", UNICREDIT: "UniCredit", JPMORGAN: "J.P. Morgan", GETTEX: "gettex", ONVISTA_ZERTIFIKATE: "onvista (Zertifikate)",
         ONVISTA_AKTIEN: "onvista (Aktien)", ONVISTA_INDIZES: "onvista (Indizes)", NACHRICHTEN: "Google News", YAHOO: "Yahoo"}
QUELLE_VONTOBEL, QUELLE_ONVISTA = "vontobel", "onvista.de"   # Wert von "quelle" in meta.json
QUELLE_UNICREDIT, QUELLE_JPMORGAN, QUELLE_GETTEX = "unicredit", "jpmorgan", "gettex"
# Emittenten als Ersatz, wenn onvista ablehnt: Quelle (Sperre) → (Modul, Wert von "quelle" in meta.json)
ERSATZ = {UNICREDIT: (unicredit, QUELLE_UNICREDIT), JPMORGAN: (jpmorgan, QUELLE_JPMORGAN)}
# Lehnt auch der Emittent ab: Börse mit den Quotes seiner Produkte (nur UniCredit stand am 08.12.2026 bei gettex)
BOERSE = {UNICREDIT: (GETTEX, gettex, QUELLE_GETTEX)}
ERSATZ_QUELLEN = tuple(q for _, q in ERSATZ.values()) + tuple(q for _, _, q in BOERSE.values())
# Basiswert/Cap bei Discount-Zertifikaten (unsere: 1,1 bis 1,4). Weit außerhalb ist es die falsche Reihe (z. B. ein Index).
BASIS_ZU_CAP = (0.2, 5.0)


class Sitzung:
    """Gemeinsamer Zustand aller Abrufe eines Laufs. start: ältester Tag der Historien aller Zertifikate."""

    def __init__(self, start, jetzt, **kw):
        self.start, self.jetzt, self.heute, self.kw = start, jetzt, jetzt.date(), kw
        self.sperren, self._markt, self._dax, self._aktien, self._yahoo = {}, {}, None, {}, {}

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

    def yahoo(self, isin):
        """Xetra-Schlusskurse {Datum: Kurs} ab start von Yahoo (nur für Lücken). Ergebnis oder Fehler je Lauf."""
        if isin not in self._yahoo:
            try:
                self._yahoo[isin] = self.hole(YAHOO, yahoo.lade, isin, self.start, self.heute)
            except onvista.AbrufFehler as e:
                self._yahoo[isin] = e
        erg = self._yahoo[isin]
        if isinstance(erg, Exception):
            raise erg
        return erg

    def aktie_vontobel(self, isin):
        """Aktie bei Vontobel {"kurse", "tag"} für den ganzen Lauf; Fehler ebenso (dann fragt niemand erneut)."""
        if isin not in self._aktien:
            try:
                self._aktien[isin] = self.hole(VONTOBEL, vontobel.lade_aktie, isin, self.jetzt)
            except onvista.AbrufFehler as e:
                self._aktien[isin] = e
        erg = self._aktien[isin]
        if isinstance(erg, Exception):
            raise erg
        return erg


def bei_vontobel(meta):
    """True oder False laut gespeichertem Emittenten; None, wenn unbekannt (dann fragt der Lauf Vontobel)."""
    e = (meta.get("produkt") or {}).get("emittent")
    return None if not e else "vontobel" in str(e).lower()


def _emittent(meta):
    return "".join(c for c in str((meta.get("produkt") or {}).get("emittent") or "").lower() if c.isalnum())


def bei_unicredit(meta):
    """True, wenn meta.json UniCredit als Emittenten nennt (onvista: "UniCredit")."""
    return "unicredit" in _emittent(meta)


def bei_jpmorgan(meta):
    """True, wenn meta.json J.P. Morgan als Emittenten nennt (onvista: "J.P. Morgan")."""
    return "jpmorgan" in _emittent(meta)


def ersatzquelle(meta):
    """Emittent, der einspringt, wenn onvista ablehnt (UNICREDIT, JPMORGAN), sonst None."""
    return UNICREDIT if bei_unicredit(meta) else JPMORGAN if bei_jpmorgan(meta) else None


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
    """Kurse beim Emittenten (Vontobel), sonst bei onvista (UniCredit: lehnt onvista ab, beim Emittenten).

    Rückgabe dict mit "quelle" und "produkt".

    Vontobel: "kurse" {Datum: Geldkurs 17:30}, "basis" {Datum: Basiswert 17:30} und "preis" (letzter Geld-/Briefkurs;
    None, wenn Vontobel bei einem bekannten Vontobel-Produkt gerade keinen liefert), "hinweis", wenn Vontobel gerade
    keinen Preis oder keine Kursreihe liefert.
    onvista: "historie" {Datum: Schlusskurs} ab start und "snapshot" (Kurse und Kennzahlen jetzt).
    """
    vontobel_bekannt = bei_vontobel(meta)
    if vontobel_bekannt is not False:
        try:
            v = sitzung.hole(VONTOBEL, vontobel.lade, isin, sitzung.jetzt, bekannt=bool(vontobel_bekannt))
            produkt = _vontobel_produkt(sitzung, isin, meta) if v is not None else None
        except onvista.AbrufFehler:
            if vontobel_bekannt:
                raise
            v = None    # Emittent noch unbekannt (oder Produktseite unbrauchbar): onvista versuchen
        if v is not None:
            basis = v["basis"] if _basis_plausibel(v["basis"], produkt) else {}   # sonst Basiswert von onvista
            erg = {"quelle": QUELLE_VONTOBEL, "produkt": produkt, "kurse": v["kurse"], "basis": basis,
                   "preis": v["preis"]}
            return {**erg, "hinweis": v["hinweis"]} if v.get("hinweis") else erg
    ersatz = ersatzquelle(meta)
    if ersatz:
        return _onvista_sonst_emittent(sitzung, isin, meta, start, ersatz)
    return _onvista_zertifikat(sitzung, isin, start)


def _onvista_zertifikat(sitzung, isin, start):
    z, hist = sitzung.hole(ONVISTA_ZERTIFIKATE, onvista.lade_zertifikat, isin, start, sitzung.heute)
    return {"quelle": QUELLE_ONVISTA, "produkt": z, "historie": hist, "snapshot": z}


def _onvista_sonst_emittent(sitzung, isin, meta, start, ersatz):
    """onvista liefert mehr (Brief, Delta, Theta, IV). Lehnt es ab, kommen die Geldkurse vom Emittenten.

    Emittent: "historie" {Datum: Geldkurs Handelsschluss} wie die onvista-Historie, "schluss" {Tag: Geldkurs 17:30}
    des letzten abgeschlossenen Handelstags, "brief" {"z_brief", "datum"} (letzter Briefkurs laut Produktseite) oder
    None. "hinweis" nennt den Grund, warum onvista nicht lieferte.
    Lehnt auch der Emittent ab, liefert die Börse (BOERSE, nur UniCredit: gettex) dasselbe ohne Historie, mit dem
    Brief desselben Quotes wie der Geldkurs 17:30.
    """
    try:
        return _onvista_zertifikat(sitzung, isin, start)
    except onvista.AbrufFehler as e:
        grund = str(e)
    modul, quelle = ERSATZ[ersatz]
    try:
        u = sitzung.hole(ersatz, modul.lade, isin, sitzung.jetzt, meta.get("produkt"))
        von = ersatz
    except onvista.AbrufFehler as e:
        if ersatz not in BOERSE:
            raise type(e)(f"{grund}; {e}") from None
        grund = f"{grund}; {e}"
        von, modul, quelle = BOERSE[ersatz]
        try:
            u = sitzung.hole(von, modul.lade, isin, sitzung.jetzt, meta.get("produkt"))
        except onvista.AbrufFehler as e2:
            raise type(e2)(f"{grund}; {e2}") from None
    ab = start.isoformat()
    warum = "onvista nicht lieferte" if von == ersatz else f"onvista und {NAMEN[ersatz]} nicht lieferten"
    return {"quelle": quelle, "produkt": meta["produkt"], "snapshot": None, "schluss": u["schluss"],
            "historie": {d: k for d, k in u["historie"].items() if d >= ab}, "brief": u.get("brief"),
            "hinweis": f"Kurse von {NAMEN[von]}, weil {warum} ({grund})."}


def lade_dax(sitzung, start):
    """DAX ab start. Vontobel: {"quelle", "kurse", "tag"}; onvista: {"quelle", "snapshot", "historie", "tag"}.

    "tag" ist der letzte Tag mit DAX-Kursen (ISO): Daran erkennt der Lauf den Handelstag.
    """
    d, ab = sitzung.dax(), start.isoformat()
    reihe = "kurse" if d["quelle"] == QUELLE_VONTOBEL else "historie"
    return {**d, reihe: {t: k for t, k in d[reihe].items() if t >= ab}}


def lade_wert(sitzung, art, isin, start, produkt=None):
    """Basiswert ab start (unbekannte Art gilt als Aktie).

    Aktie: zuerst Vontobel {"quelle", "kurse" {Datum: Wert vor 17:30}, "tag"}, wie DAX und Vontobel-Zertifikate.
    Passt die Reihe nicht zum Cap (produkt), oder ist es ein Index, oder liefert Vontobel nicht: onvista
    {"quelle", "snapshot", "historie"}. Lehnen beide ab, nennt der Fehler beide Gründe.
    """
    art = art if art in onvista.PFADE else "STOCK"
    fehler_vontobel = None
    if art == "STOCK":
        try:
            v, ab = sitzung.aktie_vontobel(isin), start.isoformat()
            kurse = {d: k for d, k in v["kurse"].items() if d >= ab}
            if not (produkt or {}).get("cap") or _basis_plausibel(kurse, produkt):
                return {"quelle": QUELLE_VONTOBEL, "kurse": kurse, "tag": v["tag"]}
            fehler_vontobel = "Vontobel: Basiswertreihe passt nicht zum Cap."
        except onvista.AbrufFehler as e:
            fehler_vontobel = str(e)
    try:
        snap, hist = sitzung.markt(art, isin, start.isoformat())
    except onvista.AbrufFehler as e:
        if fehler_vontobel is None:
            raise
        raise type(e)(f"Basiswert: {fehler_vontobel}; {e}") from None
    return {"quelle": QUELLE_ONVISTA, "snapshot": snap, "historie": hist}


__all__ = ["Sitzung", "bei_vontobel", "bei_unicredit", "bei_jpmorgan", "ersatzquelle", "lade_zertifikat", "lade_dax",
           "lade_wert", "VONTOBEL", "UNICREDIT", "JPMORGAN", "GETTEX", "YAHOO", "BOERSE", "QUELLE_JPMORGAN", "QUELLE_GETTEX", "ERSATZ", "ERSATZ_QUELLEN", "ONVISTA_ZERTIFIKATE", "ONVISTA_AKTIEN", "ONVISTA_INDIZES", "NACHRICHTEN", "QUELLE_VONTOBEL",
           "QUELLE_ONVISTA", "QUELLE_UNICREDIT"]
