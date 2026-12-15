/**
 * Öffentliche Schnittstelle des Rechenkerns. Reine Funktionen, keine Seiteneffekte.
 * Modell, Formeln und Vereinfachungen: docs/RECHENKERN.md.
 */
import type { Eingabe } from '../model/eingabe'
import type { BrueckenSchritt, Ergebnis } from '../model/ergebnis'
import { bruecke } from './bruecke'
import { EIGENE_SCHALTER, FF_SCHALTER } from './schalter'
import { simuliere } from './simulation'

/** Vollständige Rechnung: eigene Rechenweise oder – mit `ffKompatibel` – die des Finanzfluss-Rechners. */
export function berechne(eingabe: Eingabe): Ergebnis {
  return simuliere(eingabe, eingabe.ffKompatibel ? FF_SCHALTER : EIGENE_SCHALTER)
}

/** Überleitung vom Finanzfluss-Ergebnis zum eigenen Ergebnis in kumulativen Schritten. */
export function ffBruecke(eingabe: Eingabe): BrueckenSchritt[] {
  return bruecke(eingabe)
}
