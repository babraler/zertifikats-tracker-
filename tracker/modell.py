"""Delta, Theta und implizite Volatilität eines Discount-Zertifikats, selbst gerechnet (Black-Scholes).

onvista lieferte diese Kennzahlen im Abend-Snapshot. Seit 04.12.2026 lehnt onvista ab, und schon vorher fehlten sie
an Tagen, an denen GitHub den Abendlauf erst am nächsten Tag startete. Der Nutzer hat am 05.12.2026 entschieden,
sie nachzutragen. Fehlen sie in einer Zeile, rechnet die Auswertung sie hier aus Geldkurs und Basiswert der Zeile;
gespeichert wird nichts (kurse.csv enthält nur abgerufene Werte), die Ausgabe kennzeichnet sie als berechnet.

Modell: Ein Discount-Zertifikat zahlt am Ende Bezug × min(Aktie, Cap), ist also Aktie minus Kaufoption mit
Basispreis Cap: Wert = Bezug × (S − Call(S, Cap, T, r, σ)). Aus dem Geldkurs folgt σ (implizite Volatilität),
daraus Delta = Bezug × (1 − N(d1)) und Theta = Wertänderung über einen Kalendertag (positiv: das Zertifikat
gewinnt mit der Zeit). Keine Dividende (SAP und Beiersdorf zahlen erst nach den Fälligkeiten im Februar und
März 2027), Laufzeit in Kalendertagen bis zur Fälligkeit / 365.

Zins 0 %: So passen die Werte am besten zu onvista. Geprüft am 05.12.2026 an allen 24 Tagen mit onvista-Werten
(6 Zertifikate, 09.11. bis 03.12.2026): Abweichung im Median Delta 1 %, Theta 2 %, IV im Mittel +0,9 Punkte.
Mit 1 % Zins wären es Delta 6 %, Theta 3 %, IV −0,5 Punkte. Liegt der Geldkurs auf oder über min(Aktie, Cap)
(kein Zeitwert, z. B. DE000BE4S0F9 Ende November 2026), gibt es keine Lösung: dann bleibt alles leer.
"""
import math
from datetime import date

ZINS = 0.0
TAGE_JAHR = 365
VOLA_BEREICH = (1e-4, 5.0)   # 0,01 % bis 500 %: außerhalb ist der Kurs kein Discount-Zertifikat mehr
SCHRITTE = 100               # Halbierungen; danach ist σ auf weit unter 0,01 Prozentpunkte genau
KENNZAHLEN = ("delta", "theta_tag", "iv")


def _n(x):
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def _d1(s, k, t, r, vola):
    return (math.log(s / k) + (r + vola * vola / 2.0) * t) / (vola * math.sqrt(t))


def _call(s, k, t, r, vola):
    if t <= 0:
        return max(s - k, 0.0)
    d1 = _d1(s, k, t, r, vola)
    return s * _n(d1) - k * math.exp(-r * t) * _n(d1 - vola * math.sqrt(t))


def wert(s, cap, t, vola, bezug=1.0, r=ZINS):
    """Modellwert des Zertifikats in Euro."""
    return bezug * (s - _call(s, cap, t, r, vola))


def implizite_vola(preis, s, cap, t, bezug=1.0, r=ZINS):
    """σ, bei der der Modellwert gleich dem Kurs ist; None, wenn es keine gibt."""
    if not all(isinstance(x, (int, float)) and math.isfinite(x) and x > 0 for x in (preis, s, cap, t, bezug)):
        return None
    f = lambda v: wert(s, cap, t, v, bezug, r) - preis   # noqa: E731  fällt mit steigender Vola
    lo, hi = VOLA_BEREICH
    if f(lo) <= 0 or f(hi) >= 0:
        return None
    for _ in range(SCHRITTE):
        mitte = (lo + hi) / 2.0
        if f(mitte) > 0:
            lo = mitte
        else:
            hi = mitte
    return (lo + hi) / 2.0


def kennzahlen(z_geld, basis, cap, bezug, tag, faellig, r=ZINS):
    """{"delta", "theta_tag" (€ je Kalendertag), "iv" (Prozent)} oder None, wenn das Modell keine Lösung hat."""
    try:
        t = (date.fromisoformat(faellig) - date.fromisoformat(tag)).days / TAGE_JAHR
    except (TypeError, ValueError):
        return None
    bezug = bezug or 1.0
    vola = implizite_vola(z_geld, basis, cap, t, bezug, r) if t > 1 / TAGE_JAHR else None
    if vola is None:
        return None
    delta = bezug * (1.0 - _n(_d1(basis, cap, t, r, vola)))
    theta = wert(basis, cap, t - 1 / TAGE_JAHR, vola, bezug, r) - wert(basis, cap, t, vola, bezug, r)
    return {"delta": delta, "theta_tag": theta, "iv": vola * 100.0}


def ergaenze(rows, produkt):
    """Kopie der Zeilen {Datum: Zeile}: Fehlen Delta, Theta und IV, kommen sie aus dem Modell ("kz_berechnet": True).

    Abgerufene Werte (onvista) bleiben unverändert. Ohne Cap, Fälligkeit, Geldkurs oder Basiswert bleibt es leer.
    """
    cap, faellig = (produkt or {}).get("cap"), (produkt or {}).get("faellig")
    bezug = (produkt or {}).get("bezug") or 1.0
    erg = {}
    for d, z in rows.items():
        neu = dict(z, kz_berechnet=False)
        if cap and faellig and all(z.get(k) is None for k in KENNZAHLEN) and \
                z.get("z_geld") is not None and z.get("basis") is not None:
            k = kennzahlen(z["z_geld"], z["basis"], cap, bezug, d, faellig)
            if k is not None:
                neu.update(k, kz_berechnet=True)
        erg[d] = neu
    return erg


__all__ = ["ZINS", "wert", "implizite_vola", "kennzahlen", "ergaenze"]
