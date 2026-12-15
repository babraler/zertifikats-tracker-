import { avDepotUtils, incomeTax } from '@finanzfluss/calculators'
import { describe, expect, it } from 'vitest'
import {
  MERKMALE_FF,
  abgeltungsteuersatz,
  einkommensteuer,
  est2026,
  grenzsteuersatz,
  kapitalertragsteuer,
  mehrsteuer,
  soli,
  steuer,
} from '../../src/engine/steuer'
import { euroParsen } from './hilfen'

/** zvE-Raster: gleichmäßig plus alle Zonengrenzen und krumme Beträge. */
function raster(): number[] {
  const xs: number[] = []
  for (let x = 0; x <= 320_000; x += 731) xs.push(x)
  const grenzen = [12_348, 12_349, 17_799, 17_800, 69_878, 69_879, 277_825, 277_826]
  for (const g of grenzen) xs.push(g - 0.5, g, g + 0.99)
  xs.push(50_000, 50_000.7, 80_000, 120_000, 1_000_000)
  return xs
}

describe('Einkommensteuer 2026', () => {
  it('Grundtarif + Soli stimmt mit germanIncomeTax von Finanzfluss überein', () => {
    for (const x of raster()) expect(steuer(x, MERKMALE_FF), `zvE ${x}`).toBeCloseTo(avDepotUtils.germanIncomeTax(x), 9)
  })

  it('Splitting stimmt mit dem Einkommensteuerrechner von Finanzfluss überein', () => {
    const m = { splitting: true, kist: 0, f: 1 }
    for (const x of raster().filter((_, i) => i % 3 === 0)) {
      const ff = euroParsen(incomeTax.calculate({ zve: x, splitting: true, year: 2026 }).total.amount)
      expect(steuer(x, m), `zvE ${x}`).toBeCloseTo(ff, 2)
    }
  })

  it('Eckwerte', () => {
    expect(est2026(12_348)).toBe(0)
    expect(est2026(50_000)).toBe(10_548)
    expect(est2026(80_000)).toBe(22_464)
    expect(steuer(80_000, MERKMALE_FF)).toBeCloseTo(22_715.56, 2)
    // Soli-Milderungszone: min(5,5 % · ESt, 11,9 % · (ESt − Freigrenze)), auf Cent abgerundet
    expect(soli(25_000, 20_350)).toBe(553.35)
    expect(soli(20_350, 20_350)).toBe(0)
    expect(soli(100_000, 20_350)).toBe(5500)
  })

  it('Fortschreibung: ESt_t(x) = f · ESt_2026(x / f), Soli-Freigrenze wächst mit', () => {
    const m = { splitting: false, kist: 0, f: 1.25 }
    expect(einkommensteuer(62_500, m)).toBeCloseTo(1.25 * est2026(50_000), 9)
    // ESt knapp über der fortgeschriebenen Freigrenze 25.437,50 € → noch kein voller Soli
    const zve = 95_000
    const est = einkommensteuer(zve, m)
    expect(steuer(zve, m)).toBeCloseTo(est + soli(est, 20_350 * 1.25), 9)
  })

  it('Kirchensteuer und Splitting', () => {
    const est = est2026(60_000)
    expect(steuer(60_000, { splitting: false, kist: 0.09, f: 1 })).toBeCloseTo(est * 1.09 + soli(est, 20_350), 9)
    expect(einkommensteuer(100_000, { splitting: true, kist: 0, f: 1 })).toBe(2 * est2026(50_000))
  })

  it('Grenzsteuersatz', () => {
    expect(grenzsteuersatz(10_000, MERKMALE_FF)).toBe(0)
    expect(grenzsteuersatz(50_000, MERKMALE_FF)).toBeCloseTo((2 * 173.1 * 3.2201 + 2397) / 1e4, 6)
    expect(grenzsteuersatz(150_000, MERKMALE_FF)).toBeCloseTo(0.42 * 1.055, 6)
    // numerisch ≈ Differenzenquotient
    const d = (steuer(40_100, MERKMALE_FF) - steuer(39_900, MERKMALE_FF)) / 200
    expect(grenzsteuersatz(40_000, MERKMALE_FF)).toBeCloseTo(d, 2)
  })
})

describe('Kapitalerträge', () => {
  it('Abgeltungsteuersatz inkl. Soli und KiSt', () => {
    expect(abgeltungsteuersatz(0)).toBe(0.26375)
    expect(abgeltungsteuersatz(0.08)).toBeCloseTo(0.278186, 6)
    expect(abgeltungsteuersatz(0.09)).toBeCloseTo(0.279951, 6)
  })

  it('Günstigerprüfung: persönlicher Satz, wenn niedriger', () => {
    const niedrig = kapitalertragsteuer(1000, 14_000, MERKMALE_FF, 0.26375, true)
    expect(niedrig).toBe(mehrsteuer(1000, 14_000, MERKMALE_FF))
    expect(niedrig).toBeLessThan(263.75)
    expect(kapitalertragsteuer(1000, 14_000, MERKMALE_FF, 0.26375, false)).toBe(263.75)
    expect(kapitalertragsteuer(1000, 60_000, MERKMALE_FF, 0.26375, true)).toBe(263.75)
    expect(kapitalertragsteuer(0, 60_000, MERKMALE_FF, 0.26375, true)).toBe(0)
    expect(kapitalertragsteuer(-5, 60_000, MERKMALE_FF, 0.26375, true)).toBe(0)
    // identisch mit der Günstigerprüfung von FF
    for (const zve of [0, 8_000, 14_000, 20_000, 35_000]) {
      expect(kapitalertragsteuer(1234, zve, MERKMALE_FF, 0.26375, true)).toBeCloseTo(
        avDepotUtils.günstigerprüfung(1234, zve),
        9,
      )
    }
  })
})
