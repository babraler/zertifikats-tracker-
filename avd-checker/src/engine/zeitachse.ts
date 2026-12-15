/**
 * Zeitachse: Monatsindizes, Alter, Phasen, Preisindex.
 *
 * Ein Monat wird als ganze Zahl `jahr · 12 + (monat − 1)` geführt („Monatsindex").
 * Alter sind vollendete Lebensjahre; ein Lebensjahr gilt mit Beginn des Geburtstags als vollendet
 * (rechtlich mit Ablauf des Vortags – für Kalendertage dasselbe).
 */

export type MonatIndex = number

export interface Datum {
  jahr: number
  /** 1–12 */
  monat: number
  /** 1–31 */
  tag: number
}

export const monatIndex = (jahr: number, monat1: number): MonatIndex => jahr * 12 + (monat1 - 1)
export const jahrVon = (m: MonatIndex): number => Math.floor(m / 12)
/** Monat im Jahr, 0 = Januar … 11 = Dezember. */
export const monatImJahr = (m: MonatIndex): number => m - jahrVon(m) * 12

/** 'JJJJ-MM' → Monatsindex. */
export function parseMonat(s: string): MonatIndex {
  const [j, m] = s.split('-').map(Number)
  return monatIndex(j!, m!)
}

/** Monatsindex → 'JJJJ-MM'. */
export function formatMonat(m: MonatIndex): string {
  const mo = monatImJahr(m) + 1
  return `${jahrVon(m)}-${mo < 10 ? '0' : ''}${mo}`
}

/** 'JJJJ-MM-TT' oder 'JJJJ-MM' (dann der 15. des Monats, für geplante Kinder). */
export function parseDatum(s: string): Datum {
  const [j, m, t] = s.split('-').map(Number)
  return { jahr: j!, monat: m!, tag: t ?? 15 }
}

/** Vollendete Lebensjahre am angegebenen Tag (Geburtstag zählt bereits). */
export function alterAm(geburt: Datum, jahr: number, monat: number, tag: number): number {
  const vorGeburtstag = monat < geburt.monat || (monat === geburt.monat && tag < geburt.tag)
  return jahr - geburt.jahr - (vorGeburtstag ? 1 : 0)
}

/** Alter am 31.12. eines Jahres. */
export const alterAmJahresende = (geburt: Datum, jahr: number): number => jahr - geburt.jahr

/** Preisniveau relativ zum Basisjahr: (1 + Inflation)^(Jahr − Basisjahr). */
export const preisindex = (jahr: number, inflation: number, basisjahr: number): number =>
  Math.pow(1 + inflation, jahr - basisjahr)

/**
 * Aktive Phase: die Phase mit dem größten Schlüssel ≤ wert; liegt der Wert vor allen Phasen, die erste.
 * Die Reihenfolge der Eingabe spielt keine Rolle.
 */
export function aktivePhase<T>(phasen: readonly T[], schluessel: (p: T) => number, wert: number): T {
  let aktiv: T | undefined
  let erste: T | undefined
  for (const p of phasen) {
    const k = schluessel(p)
    if (erste === undefined || k < schluessel(erste)) erste = p
    if (k <= wert && (aktiv === undefined || k >= schluessel(aktiv))) aktiv = p
  }
  return (aktiv ?? erste)!
}
