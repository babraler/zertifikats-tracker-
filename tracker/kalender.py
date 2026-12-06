"""Xetra-Handelstage: Montag bis Freitag ohne die Börsenfeiertage der Deutschen Börse.

Quelle: Handelskalender der Deutschen Börse für Xetra und Börse Frankfurt, geprüft am 06.12.2026. Handelsfrei sind
Neujahr, Karfreitag, Ostermontag, Tag der Arbeit (1. Mai), Heiligabend, beide Weihnachtsfeiertage und Silvester.
Gründonnerstag, Pfingstmontag und der 3. Oktober sind normale Handelstage.

Der Lauf erkennt den Handelstag an den Kursen der Quellen. Der Kalender verhindert nur, dass ein Kurs von einem
handelsfreien Tag (Vontobel stellt am 24.12. und 31.12. Preise, Xetra ruht) als Handelstag zählt.
"""
from datetime import date, timedelta

# (Monat, Tag) der festen Börsenfeiertage
FESTE_FEIERTAGE = ((1, 1), (5, 1), (12, 24), (12, 25), (12, 26), (12, 31))


def ostersonntag(jahr):
    """Ostersonntag im gregorianischen Kalender (Algorithmus nach Meeus, Jones und Butcher)."""
    a = jahr % 19
    b, c = divmod(jahr, 100)
    d, e = divmod(b, 4)
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    monat, tag = divmod(h + l - 7 * m + 114, 31)
    return date(jahr, monat, tag + 1)


def ist_handelstag(tag):
    """True an Xetra-Handelstagen (Montag bis Freitag, kein Börsenfeiertag)."""
    if tag.weekday() >= 5 or (tag.month, tag.day) in FESTE_FEIERTAGE:
        return False
    ostern = ostersonntag(tag.year)
    return tag not in (ostern - timedelta(days=2), ostern + timedelta(days=1))


__all__ = ["FESTE_FEIERTAGE", "ist_handelstag", "ostersonntag"]
