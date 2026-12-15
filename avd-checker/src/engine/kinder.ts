/**
 * Kindergeldmonate und Kinderzulage-Berechtigung.
 *
 * Kindergeld gibt es ab dem Geburtsmonat bis einschließlich des Monats, in dem das Kind die Altersgrenze erreicht
 * (§ 32 Abs. 3/4, § 66 Abs. 2 EStG). Bei Geburt am Monatsersten ist das Lebensjahr schon am Vortag vollendet –
 * der Anspruch endet dann im Vormonat (Geburt am 1. Januar: das letzte Kalenderjahr fällt weg).
 * Kinderzulage gibt es für jedes Kalenderjahr mit mindestens einem Kindergeldmonat (§ 85 Abs. 1 EStG).
 *
 * Finanzfluss-Regel (FF-Modus): Kinderzulage, solange Kalenderjahr − Geburtsjahr zwischen 0 und 17 liegt.
 */
import type { Kind } from '../model/eingabe'
import { type MonatIndex, monatIndex, parseDatum, parseMonat } from './zeitachse'

export interface KindergeldZeitraum {
  von: MonatIndex
  /** Letzter Monat mit Kindergeld (inklusive); Infinity = ohne Altersgrenze. */
  bis: MonatIndex
}

export function kindergeldZeitraum(kind: Kind, standardAlter: number): KindergeldZeitraum {
  const geburt = parseDatum(kind.geburt)
  const von = monatIndex(geburt.jahr, geburt.monat)
  const ende = kind.kindergeldBis
  switch (ende.art) {
    case 'unbegrenzt':
      return { von, bis: Infinity }
    case 'monat':
      return { von, bis: parseMonat(ende.monat) }
    case 'standard':
    case 'alter': {
      const alter = ende.art === 'alter' ? ende.alter : standardAlter
      const geburtstagsmonat = monatIndex(geburt.jahr + alter, geburt.monat)
      return { von, bis: geburt.tag === 1 ? geburtstagsmonat - 1 : geburtstagsmonat }
    }
  }
}

/** Mindestens ein Kindergeldmonat im Kalenderjahr? */
export function kindergeldImJahr(z: KindergeldZeitraum, jahr: number): boolean {
  return z.von <= jahr * 12 + 11 && z.bis >= jahr * 12 && z.bis >= z.von
}

/** FF-Regel: 0 ≤ Kalenderjahr − Geburtsjahr < 18. */
export function kinderzulageFF(kind: Kind, jahr: number): boolean {
  const alter = jahr - parseDatum(kind.geburt).jahr
  return alter >= 0 && alter < 18
}

export const geburtsjahr = (kind: Kind): number => parseDatum(kind.geburt).jahr
