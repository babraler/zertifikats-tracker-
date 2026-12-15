/**
 * Brücke vom Finanzfluss-Rechner zur eigenen Rechnung: ausgehend von der FF-Rechenweise werden die Schalter
 * gruppenweise (kumulativ) eingeschaltet. Jeder Schritt ist eine vollständige Simulation; der letzte Schritt
 * ist identisch mit `berechne(eingabe)`.
 */
import type { Eingabe } from '../model/eingabe'
import type { BrueckenSchritt, Ergebnis } from '../model/ergebnis'
import { EIGENE_SCHALTER, FF_SCHALTER, GRUPPEN, type Schalter } from './schalter'
import { simuliere } from './simulation'

const schritt = (id: string, titel: string, erklaerung: string, r: Ergebnis): BrueckenSchritt => ({
  id,
  titel,
  erklaerung,
  avdNettoMonat: r.avd.nettoMonatErstesJahr,
  etfNettoMonat: r.etf.nettoMonatErstesJahr,
})

export function bruecke(e: Eingabe): BrueckenSchritt[] {
  const schritte: BrueckenSchritt[] = [
    schritt(
      'ff',
      'Finanzfluss-Rechner',
      'Rechenweise des Finanzfluss-Rechners: Jahresschritte, konstantes zvE, Tarif 2026, ETF ohne Kosten.',
      simuliere(e, FF_SCHALTER),
    ),
  ]
  if (e.ffKompatibel) return schritte
  let s: Schalter = { ...FF_SCHALTER }
  for (const g of GRUPPEN) {
    s = { ...s, [g.id]: true }
    schritte.push(schritt(g.id, g.titel, g.erklaerung, simuliere(e, s)))
  }
  // Sicherheitsnetz: alle Gruppen zusammen ergeben die eigene Rechnung.
  if (Object.keys(EIGENE_SCHALTER).some((k) => !s[k as keyof Schalter])) {
    schritte.push(schritt('eigen', 'Eigene Rechnung', 'Alle Einstellungen.', simuliere(e, EIGENE_SCHALTER)))
  }
  return schritte
}
