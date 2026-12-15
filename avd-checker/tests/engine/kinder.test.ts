import { describe, expect, it } from 'vitest'
import { berechne } from '../../src/engine'
import { kindergeldImJahr, kindergeldZeitraum, kinderzulageFF } from '../../src/engine/kinder'
import { erstellePlan } from '../../src/engine/plan'
import { EIGENE_SCHALTER, FF_SCHALTER } from '../../src/engine/schalter'
import type { Kind } from '../../src/model/eingabe'
import { eingabe, kind } from './hilfen'

const JAHRE = Array.from({ length: 80 }, (_, i) => 2000 + i)

function jahreMitKindergeld(k: Kind, standard = 18): number[] {
  const z = kindergeldZeitraum(k, standard)
  return JAHRE.filter((j) => kindergeldImJahr(z, j))
}

const bereich = (von: number, bis: number): number[] => Array.from({ length: bis - von + 1 }, (_, i) => von + i)

describe('Kindergeldmonate und Kinderzulage', () => {
  const k = kind('2027-11-15')

  it('FF-Regel: Kalenderjahr − Geburtsjahr < 18 → 2027–2044', () => {
    expect(JAHRE.filter((j) => kinderzulageFF(k, j))).toEqual(bereich(2027, 2044))
  })

  it('Kindergeld bis 18: bis einschließlich November 2045 → 2027–2045', () => {
    expect(jahreMitKindergeld(k, 18)).toEqual(bereich(2027, 2045))
    expect(kindergeldZeitraum(k, 18).bis).toBe(2045 * 12 + 10)
  })

  it('Kindergeld bis 25 → 2027–2052 (global oder je Kind)', () => {
    expect(jahreMitKindergeld(k, 25)).toEqual(bereich(2027, 2052))
    expect(jahreMitKindergeld(kind('2027-11-15', { kindergeldBis: { art: 'alter', alter: 25 } }), 18)).toEqual(
      bereich(2027, 2052),
    )
  })

  it('Geburt am 1. Januar: Anspruch endet schon im Dezember davor', () => {
    expect(jahreMitKindergeld(kind('2009-01-01'))).toEqual(bereich(2009, 2026))
    expect(jahreMitKindergeld(kind('2009-01-02'))).toEqual(bereich(2009, 2027))
  })

  it("Ende als Monat ('monat') und ohne Altersgrenze ('unbegrenzt')", () => {
    expect(jahreMitKindergeld(kind('2010-05-20', { kindergeldBis: { art: 'monat', monat: '2031-03' } }))).toEqual(
      bereich(2010, 2031),
    )
    expect(jahreMitKindergeld(kind('1990-01-01', { kindergeldBis: { art: 'unbegrenzt' } }))).toEqual(bereich(2000, 2079))
  })

  it("geplantes Kind ('JJJJ-MM', gerechnet mit dem 15.)", () => {
    const z = kindergeldZeitraum(kind('2029-05'), 18)
    expect(z.von).toBe(2029 * 12 + 4)
    expect(z.bis).toBe(2047 * 12 + 4)
  })

  it("Zulage beim anderen Elternteil ('anderer') → keine Kinderzulage", () => {
    const e = eingabe((x) => {
      x.kinder.liste = [kind('2025-03-01', { zulageAn: 'anderer' }), kind('2028-07-01')]
    })
    const p = erstellePlan(e, EIGENE_SCHALTER)
    expect(p.kinderMitZulage(2027)).toBe(0)
    expect(p.kinderMitZulage(2028)).toBe(1)
    expect(erstellePlan(e, FF_SCHALTER).kinderMitZulage(2027)).toBe(0)
    const nurAnderer = berechne(eingabe((x) => (x.kinder.liste = [kind('2025-03-01', { zulageAn: 'anderer' })])))
    expect(nurAnderer.avd.zulagen.kinder).toBe(0)
  })

  it('im Rechenkern: Kinderzulage je Jahr mit Kindergeld, unabhängig von der Zahl der Monate', () => {
    const r = berechne(
      eingabe((x) => {
        x.kinder.liste = [kind('2027-11-15')]
      }),
    )
    const mitZulage = r.anspar.filter((z) => z.zulagen.kinder > 0).map((z) => z.jahr)
    expect(mitZulage).toEqual(bereich(2027, 2045))
    expect(r.anspar[0]!.zulagen.kinder).toBe(300)
    expect(r.anspar[0]!.kinderMitZulage).toBe(1)
    expect(r.avd.zulagen.kinder).toBe(19 * 300)
    const ff = berechne({ ...eingabe((x) => (x.kinder.liste = [kind('2027-11-15')])), ffKompatibel: true })
    expect(ff.avd.zulagen.kinder).toBe(18 * 300)
  })
})
