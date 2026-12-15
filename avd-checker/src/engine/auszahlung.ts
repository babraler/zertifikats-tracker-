/**
 * Auszahlungsmodelle.
 *
 * - FF: gleichbleibende vorschüssige Jahresrate (Annuität), PMT = K · i / ((1 + i)(1 − (1 + i)^−n)).
 * - 'konstant': gleichbleibende vorschüssige Monatsrate, so dass das Kapital am Ende verbraucht ist
 *   (inkl. fester Gebühren; der letzte Monat zahlt den Rest).
 * - 'auszahlplan' (AltZertG § 1 Abs. 1 Nr. 4 b): alle N Jahre Rate = Quote × Restkapital ÷ Restmonate, bis zur
 *   nächsten Neufestsetzung fest; optional zusätzlich die Erträge des Monats; der letzte Monat zahlt den Rest.
 */
import type { Modell } from './plan'

/** Vorschüssige Annuität (Zahlung zu Periodenbeginn), wie PMT(rate, n, −pv, 0, 1). */
export function annuitaetVorschuessig(rate: number, n: number, kapital: number): number {
  if (n <= 0) return kapital
  if (rate === 0) return kapital / n
  return (kapital * rate) / ((1 + rate) * (1 - Math.pow(1 + rate, -n)))
}

/**
 * Konstante vorschüssige Monatsrate über n Monate mit Wachstumsfaktor f und festen Gebühren `gebuehr(k)` am Ende
 * von Monat k (bzw. zu Beginn des letzten Monats, `gebuehrLetzterMonat`). Kapital nach der letzten Rate = 0.
 * Der Kapitalverlauf ist affin in der Rate; zwei Probeläufe genügen.
 */
export function konstanteRate(
  kapital: number,
  f: number,
  n: number,
  gebuehr: (k: number) => number,
  gebuehrLetzterMonat: number,
): number {
  if (n <= 0) return 0
  const restVorLetzterRate = (rate: number): number => {
    let K = kapital
    for (let k = 0; k < n - 1; k++) K = (K - rate) * f - gebuehr(k)
    return K - gebuehrLetzterMonat
  }
  const a = restVorLetzterRate(0)
  const b = a - restVorLetzterRate(1)
  return Math.max(0, a / (1 + b))
}

/** Raten-Regel je Produkt für die eigene Auszahlung. */
export class Ratenplan {
  private basis = 0

  constructor(
    private readonly modell: Modell,
    private readonly n: number,
    private readonly konstant: number,
    private readonly quote: number,
    private readonly neufestsetzungMonate: number,
  ) {}

  /** Rate zu Beginn von Monat k (0-basiert) bei Kapital K vor der Zahlung. */
  rate(k: number, K: number): number {
    if (K <= 0) return 0
    if (k >= this.n - 1) return K
    if (this.modell === 'konstant') return Math.min(this.konstant, K)
    if (k % this.neufestsetzungMonate === 0) this.basis = (this.quote * K) / (this.n - k)
    return Math.min(this.basis, K)
  }
}
