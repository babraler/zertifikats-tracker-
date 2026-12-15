import { describe, expect, it } from 'vitest'
import { berechne, ffBruecke } from '../../src/engine'
import { GRUPPEN } from '../../src/engine/schalter'
import { standardEingabe } from '../../src/model/eingabe'
import { HEUTE, eingabe, kind } from './hilfen'

describe('ffBruecke', () => {
  it('beginnt beim FF-Ergebnis und endet exakt beim eigenen Ergebnis', () => {
    const e = eingabe()
    const b = ffBruecke(e)
    expect(b).toHaveLength(1 + GRUPPEN.length)
    expect(b[0]!.id).toBe('ff')
    const ff = berechne({ ...e, ffKompatibel: true })
    expect(b[0]!.avdNettoMonat).toBe(ff.avd.nettoMonatErstesJahr)
    expect(b[0]!.etfNettoMonat).toBe(ff.etf.nettoMonatErstesJahr)
    const r = berechne(e)
    expect(b.at(-1)!.avdNettoMonat).toBe(r.avd.nettoMonatErstesJahr)
    expect(b.at(-1)!.etfNettoMonat).toBe(r.etf.nettoMonatErstesJahr)
    for (const s of b) {
      expect(s.titel.length).toBeGreaterThan(3)
      expect(s.erklaerung.length).toBeGreaterThan(10)
    }
    expect(new Set(b.map((s) => s.id)).size).toBe(b.length)
  })

  it('Schritte ohne Wirkung ändern nichts (Standard: keine Kinder, keine KiSt)', () => {
    const b = ffBruecke(eingabe())
    const schritt = (id: string) => b.find((s) => s.id === id)!
    const davor = (id: string) => b[b.findIndex((s) => s.id === id) - 1]!
    expect(schritt('kinder').avdNettoMonat).toBe(davor('kinder').avdNettoMonat)
    expect(schritt('steuermerkmale').avdNettoMonat).toBe(davor('steuermerkmale').avdNettoMonat)
  })

  it('Kinder-Schritt wirkt bei Kindergeld bis 25', () => {
    const b = ffBruecke(
      eingabe((e) => {
        e.kinder.kindergeldBisAlter = 25
        e.kinder.liste = [kind('2015-04-20')]
      }),
    )
    const i = b.findIndex((s) => s.id === 'kinder')
    expect(b[i]!.avdNettoMonat).toBeGreaterThan(b[i - 1]!.avdNettoMonat)
  })

  it('im FF-Modus nur ein Schritt (= berechne)', () => {
    const e = eingabe((x) => (x.ffKompatibel = true))
    const b = ffBruecke(e)
    expect(b).toHaveLength(1)
    expect(b[0]!.avdNettoMonat).toBe(berechne(e).avd.nettoMonatErstesJahr)
  })
})

describe('Laufzeit', () => {
  const messen = (f: () => unknown, n: number): number => {
    f()
    let best = Infinity
    for (let i = 0; i < n; i++) {
      const t = performance.now()
      f()
      best = Math.min(best, performance.now() - t)
    }
    return best
  }

  it('berechne(standardEingabe()) < 50 ms', () => {
    const e = standardEingabe(HEUTE)
    expect(messen(() => berechne(e), 5)).toBeLessThan(50)
  })

  it('ffBruecke < 500 ms', () => {
    const e = standardEingabe(HEUTE)
    expect(messen(() => ffBruecke(e), 3)).toBeLessThan(500)
  })
})
