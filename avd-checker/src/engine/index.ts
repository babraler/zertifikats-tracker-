/**
 * Öffentliche Schnittstelle des Rechenkerns. Reine Funktionen, keine Seiteneffekte.
 * PLATZHALTER – wird durch die Implementierung ersetzt.
 */
import type { Eingabe } from '../model/eingabe'
import type { BrueckenSchritt, Ergebnis } from '../model/ergebnis'

export function berechne(_eingabe: Eingabe): Ergebnis {
  throw new Error('Rechenkern noch nicht implementiert')
}

export function ffBruecke(_eingabe: Eingabe): BrueckenSchritt[] {
  throw new Error('Rechenkern noch nicht implementiert')
}
