/** Lineare Skalen und „schöne“ Achsenwerte (1-2-2,5-5-Raster). */

export interface Skala {
  (wert: number): number
  invert(px: number): number
}

export function linear([d0, d1]: readonly [number, number], [r0, r1]: readonly [number, number]): Skala {
  const spanne = d1 - d0 || 1
  const f = ((v: number) => r0 + ((v - d0) / spanne) * (r1 - r0)) as Skala
  f.invert = (px: number) => d0 + ((px - r0) / (r1 - r0 || 1)) * spanne
  return f
}

function schritt(spanne: number, anzahl: number): number {
  const roh = spanne / Math.max(1, anzahl)
  const potenz = 10 ** Math.floor(Math.log10(roh))
  for (const m of [1, 2, 2.5, 5, 10]) {
    if (roh <= m * potenz) return m * potenz
  }
  return 10 * potenz
}

/** Achsenwerte von 0 (oder min) bis zu einem runden Maximum ≥ max. */
export function achse(min: number, max: number, anzahl = 4): { min: number; max: number; ticks: number[] } {
  const lo = Math.min(0, min)
  const hi = Math.max(max, lo + 1)
  const s = schritt(hi - lo, anzahl)
  const start = Math.floor(lo / s) * s
  const ende = Math.ceil(hi / s) * s
  const ticks: number[] = []
  for (let v = start; v <= ende + s / 2; v += s) ticks.push(Math.round(v * 1e6) / 1e6)
  return { min: start, max: ende, ticks }
}

/**
 * Achsenwerte für einen Ausschnitt ohne Null (nur für Punkt-/Positionsdiagramme, nie für Balken).
 * Die Spanne ist mindestens `minSpanne`, damit kleine Unterschiede nicht übertrieben wirken.
 */
export function achseBereich(min: number, max: number, anzahl = 4, minSpanne = 20): { min: number; max: number; ticks: number[] } {
  const mitte = (min + max) / 2
  const lo = Math.min(min, mitte - minSpanne / 2)
  const hi = Math.max(max, mitte + minSpanne / 2)
  const s = schritt(hi - lo, anzahl)
  const start = Math.floor(lo / s) * s
  const ende = Math.ceil(hi / s) * s
  const ticks: number[] = []
  for (let v = start; v <= ende + s / 2; v += s) ticks.push(Math.round(v * 1e6) / 1e6)
  return { min: start, max: ende, ticks }
}
