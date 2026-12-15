/**
 * ETF-Depot: Anteile in Losen (FIFO) mit Anschaffungskosten, ein gemeinsamer Anteilspreis.
 *
 * Vorabpauschale (§ 18 InvStG), eigene Rechenweise: je Anteil
 *   VP = max(0, min(Preis 1.1. × Basiszins × 70 %, Preis 31.12. − Preis 1.1.)),
 * im Erwerbsjahr gekürzt um ein Zwölftel je vollem Monat vor dem Kauf; nur für Anteile, die am Jahresende
 * noch im Depot sind. Die VP erhöht die Anschaffungskosten des Loses (§ 19 Abs. 1 InvStG).
 * FF-Rechenweise: VP = min(Depotwert 1.1. × Basiszins × 70 %, Wertzuwachs des Jahres) für das ganze Depot.
 *
 * Entnahmen für Steuern und Gebühren verkaufen alle Lose anteilig (Wert und Anschaffungskosten sinken im
 * gleichen Verhältnis); der dabei realisierte kleine Gewinn wird vereinfachend nicht besteuert.
 */
import { KAPITAL } from '../model/recht'
import { type MonatIndex, monatImJahr } from './zeitachse'

interface Los {
  anteile: number
  basis: number
  kaufMonat: MonatIndex
  kaufKurs: number
}

export interface Verkauf {
  erloes: number
  basis: number
}

export class EtfDepot {
  kurs: number
  /** Anteilspreis zu Beginn des laufenden Kalenderjahres. */
  kursJahresbeginn: number
  private lose: Los[] = []
  private erstes = 0
  private anteile = 0
  private rueckstand = 0

  constructor(startkurs = 1) {
    this.kurs = startkurs
    this.kursJahresbeginn = startkurs
  }

  get wert(): number {
    return this.anteile * this.kurs
  }

  /** Kauf für `anlage` € (nach Ausführungskosten); Anschaffungskosten `basis` (inkl. Kosten). */
  kaufen(anlage: number, basis: number, monat: MonatIndex): void {
    if (anlage <= 0 && basis <= 0) return
    const anteile = Math.max(0, anlage) / this.kurs
    this.lose.push({ anteile, basis, kaufMonat: monat, kaufKurs: this.kurs })
    this.anteile += anteile
    this.nachholen()
  }

  wachsen(faktor: number): void {
    this.kurs *= faktor
  }

  jahresbeginn(): void {
    this.kursJahresbeginn = this.kurs
  }

  /** Betrag durch anteiligen Verkauf aller Lose entnehmen (Steuern, Gebühren); Rest wird nachgeholt. */
  entnehmen(betrag: number): void {
    this.rueckstand += betrag
    this.nachholen()
  }

  private nachholen(): void {
    const w = this.wert
    if (this.rueckstand <= 0 || w <= 0) return
    const betrag = Math.min(this.rueckstand, w)
    const q = 1 - betrag / w
    let summe = 0
    for (let i = this.erstes; i < this.lose.length; i++) {
      const l = this.lose[i]!
      l.anteile *= q
      l.basis *= q
      summe += l.anteile
    }
    this.anteile = summe
    this.rueckstand -= betrag
  }

  /** Verkauf nach FIFO; liefert Erlös und Anschaffungskosten der verkauften Anteile. */
  verkaufen(betrag: number): Verkauf {
    let rest = Math.min(betrag, this.wert)
    let erloes = 0
    let basis = 0
    while (rest > 0 && this.erstes < this.lose.length) {
      const l = this.lose[this.erstes]!
      const wertLos = l.anteile * this.kurs
      if (wertLos <= rest * (1 + 1e-12)) {
        erloes += wertLos
        basis += l.basis
        rest -= wertLos
        this.anteile -= l.anteile
        l.anteile = 0
        l.basis = 0
        this.erstes++
      } else {
        const q = rest / wertLos
        const b = l.basis * q
        const a = l.anteile * q
        l.anteile -= a
        l.basis -= b
        this.anteile -= a
        erloes += rest
        basis += b
        rest = 0
      }
    }
    if (this.erstes >= this.lose.length) this.anteile = 0
    return { erloes, basis }
  }

  /** Vorabpauschale des Jahres nach § 18 InvStG (je Anteil, Zwölftelung im Erwerbsjahr); erhöht die Basis. */
  vorabpauschale(jahr: number, basiszins: number): number {
    const jeAnteil = Math.max(
      0,
      Math.min(this.kursJahresbeginn * basiszins * KAPITAL.basisertragFaktor, this.kurs - this.kursJahresbeginn),
    )
    if (jeAnteil <= 0) return 0
    const jahresbeginn = jahr * 12
    let summe = 0
    for (let i = this.erstes; i < this.lose.length; i++) {
      const l = this.lose[i]!
      if (l.anteile <= 0) continue
      const zwoelftel = l.kaufMonat >= jahresbeginn ? (12 - monatImJahr(l.kaufMonat)) / 12 : 1
      const vp = l.anteile * jeAnteil * zwoelftel
      l.basis += vp
      summe += vp
    }
    return summe
  }

  /** Vorabpauschale nach FF: min(Wert 1.1. × Basiszins × 70 %, Wertzuwachs des Jahres) für das ganze Depot. */
  vorabpauschaleFF(jahr: number, basiszins: number, wertJahresbeginn: number): number {
    const jahresbeginn = jahr * 12
    let zuwachs = 0
    for (let i = this.erstes; i < this.lose.length; i++) {
      const l = this.lose[i]!
      const ref = l.kaufMonat >= jahresbeginn ? l.kaufKurs : this.kursJahresbeginn
      zuwachs += l.anteile * (this.kurs - ref)
    }
    const vp = Math.max(0, Math.min(wertJahresbeginn * basiszins * KAPITAL.basisertragFaktor, zuwachs))
    const w = this.wert
    if (vp > 0 && w > 0) {
      for (let i = this.erstes; i < this.lose.length; i++) {
        const l = this.lose[i]!
        l.basis += (vp * l.anteile * this.kurs) / w
      }
    }
    return vp
  }
}
