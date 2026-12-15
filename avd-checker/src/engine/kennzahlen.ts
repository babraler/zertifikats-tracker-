/**
 * Kennzahlen-Hilfen: Zahlungsströme und interner Zinsfuß.
 */

/** Zahlungsstrom: Zeitpunkt in Monaten ab Beginn → Betrag (negativ = eigenes Geld, positiv = Rückfluss). */
export class Zahlungsstrom {
  private readonly werte = new Map<number, number>()

  buchen(zeitpunkt: number, betrag: number): void {
    if (betrag === 0 || !Number.isFinite(betrag)) return
    this.werte.set(zeitpunkt, (this.werte.get(zeitpunkt) ?? 0) + betrag)
  }

  eintraege(): [number, number][] {
    return [...this.werte.entries()].sort((a, b) => a[0] - b[0])
  }
}

/**
 * Interner Zinsfuß p. a. (Bisektion auf den Monatszins, danach annualisiert).
 * null, wenn der Kapitalwert im Suchbereich (−90 % … +500 % p. a.) das Vorzeichen nicht wechselt.
 */
export function internerZinsfuss(strom: Zahlungsstrom): number | null {
  const cf = strom.eintraege()
  if (cf.length < 2) return null
  const kapitalwert = (i: number): number => {
    const v = 1 / (1 + i)
    let s = 0
    for (const [t, b] of cf) s += b * Math.pow(v, t)
    return s
  }
  let lo = Math.pow(0.1, 1 / 12) - 1
  let hi = Math.pow(6, 1 / 12) - 1
  let flo = kapitalwert(lo)
  const fhi = kapitalwert(hi)
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo === 0 || fhi === 0 || Math.sign(flo) === Math.sign(fhi)) {
    if (flo === 0) return Math.pow(1 + lo, 12) - 1
    if (fhi === 0) return Math.pow(1 + hi, 12) - 1
    return null
  }
  for (let n = 0; n < 200 && hi - lo > 1e-14; n++) {
    const mid = (lo + hi) / 2
    const fm = kapitalwert(mid)
    if (Math.sign(fm) === Math.sign(flo)) {
      lo = mid
      flo = fm
    } else {
      hi = mid
    }
  }
  return Math.pow(1 + (lo + hi) / 2, 12) - 1
}
