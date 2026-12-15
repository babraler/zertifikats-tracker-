import { describe, expect, it } from 'vitest'
import { berechne } from '../../src/engine'
import { MERKMALE_FF, steuer } from '../../src/engine/steuer'
import { steuerersparnis, zulagen } from '../../src/engine/zulagen'
import { eingabe } from './hilfen'

const st = (x: number): number => steuer(x, MERKMALE_FF)

describe('Zulagen: Grenzen', () => {
  it.each([
    [119, 0, 0],
    [120, 60, 120],
    [300, 150, 300],
    [360, 180, 360],
    [1800, 540, 1800],
    [6840, 540, 1800],
  ])('Beitrag %d € → Grundzulage %d €, förderfähig %d €', (beitrag, grund, foerderfaehig) => {
    const z = zulagen(beitrag, 1, 0, false)
    expect(z.grund).toBeCloseTo(grund, 9)
    expect(z.foerderfaehig).toBe(foerderfaehig)
  })

  it('Kinderzulage: 100 % des Beitrags, höchstens 300 € je Kind', () => {
    expect(zulagen(119, 1, 1, false).kinder).toBe(0)
    expect(zulagen(120, 1, 1, false).kinder).toBe(120)
    expect(zulagen(300, 1, 1, false).kinder).toBe(300)
    expect(zulagen(1800, 1, 2, false).kinder).toBe(600)
    expect(zulagen(6840, 1, 1, false).summe).toBe(840)
  })

  it('Berufseinsteigerbonus 200 € (nur mit Mindestbeitrag)', () => {
    expect(zulagen(120, 1, 0, true)).toMatchObject({ bonus: 200, summe: 260 })
    expect(zulagen(100, 1, 0, true).bonus).toBe(0)
  })

  it('Förderbeträge-Dynamik skaliert alle Euro-Grenzen', () => {
    expect(zulagen(130, 1.1, 0, false).summe).toBe(0)
    expect(zulagen(1980, 1.1, 1, true)).toMatchObject({ foerderfaehig: 1980 })
    const z = zulagen(1980, 1.1, 1, true)
    expect(z.grund).toBeCloseTo(594, 9)
    expect(z.kinder).toBeCloseTo(330, 9)
    expect(z.bonus).toBeCloseTo(220, 9)
  })
})

describe('Förderung: Zulagen + Steuerersparnis (zvE 50.000 €, Grundtarif 2026)', () => {
  const foerderung = (beitrag: number, kinder = 0, zve = 50_000): number => {
    const z = zulagen(beitrag, 1, kinder, false)
    return Math.round(z.summe + steuerersparnis(zve, z, false, st))
  }

  it.each([
    [120, 63],
    [300, 158],
    [360, 189],
    [1200, 554],
    [1800, 812],
  ])('%d € Beitrag → %d €', (beitrag, erwartet) => {
    expect(foerderung(beitrag)).toBe(erwartet)
  })

  it('mit Kindern und anderem Einkommen', () => {
    expect(foerderung(1800, 1)).toBe(915)
    expect(foerderung(1800, 2)).toBe(1140)
    expect(foerderung(1800, 0, 30_000)).toBe(651)
    expect(foerderung(1800, 0, 80_000)).toBe(1100)
  })

  it('Steuerersparnis nie negativ, ohne Mindestbeitrag 0', () => {
    expect(steuerersparnis(50_000, zulagen(1800, 1, 2, false), false, st)).toBe(0)
    expect(steuerersparnis(50_000, zulagen(100, 1, 0, false), false, st)).toBe(0)
    expect(steuerersparnis(5_000, zulagen(1800, 1, 0, false), false, st)).toBe(0)
  })

  it('Bonus in der Günstigerprüfung (Gesetz) mindert die Erstattung um 200 € × (1 − Grenzsatz)', () => {
    const z = zulagen(1800, 1, 0, true)
    const mit = steuerersparnis(80_000, z, true, st)
    const ohne = steuerersparnis(80_000, z, false, st)
    // zvE 80.000 €: 42 % ESt, Soli in der Milderungszone mit 11,9 % der ESt
    expect(ohne - mit).toBeCloseTo(200 * (1 - 0.42 * 1.119), 0)
  })
})

describe('Berufseinsteigerbonus im Rechenkern', () => {
  const bonusJahre = (geburtsdatum: string, aendern?: Parameters<typeof eingabe>[0]) => {
    const r = berechne(
      eingabe((e) => {
        e.person.geburtsdatum = geburtsdatum
        aendern?.(e)
      }),
    )
    return { jahre: r.anspar.filter((z) => z.zulagen.bonus > 0).map((z) => z.jahr), summe: r.avd.zulagen.bonus }
  }

  it('24 Jahre am 1.1.2027 → Bonus 2027, nur einmal', () => {
    expect(bonusJahre('2002-01-02')).toEqual({ jahre: [2027], summe: 200 })
    expect(bonusJahre('2004-06-15')).toEqual({ jahre: [2027], summe: 200 })
  })

  it('25. Geburtstag am 1.1.2027 → kein Bonus', () => {
    expect(bonusJahre('2002-01-01')).toEqual({ jahre: [], summe: 0 })
    expect(bonusJahre('2001-12-31')).toEqual({ jahre: [], summe: 0 })
  })

  it('erstes Jahr ohne Mindestbeitrag → Bonus im ersten Jahr mit Zulagen', () => {
    const r = bonusJahre('2003-06-01', (e) => {
      e.person.vertragsbeginn = '2027-12'
      e.avd.beitragsphasen = [{ abJahr: 2027, monatsbeitrag: 10 }]
    })
    expect(r).toEqual({ jahre: [2028], summe: 200 })
  })

  it('nicht beantragt → kein Bonus', () => {
    expect(bonusJahre('2004-06-15', (e) => (e.avd.berufseinsteigerbonus = false)).summe).toBe(0)
  })

  it('FF-Regel: nur im ersten Sparjahr, Alter am 1.1. < 25', () => {
    const ff = (geburtsdatum: string) =>
      berechne(
        eingabe((e) => {
          e.person.geburtsdatum = geburtsdatum
          e.ffKompatibel = true
        }),
      ).avd.zulagen.bonus
    expect(ff('2002-01-02')).toBe(200)
    expect(ff('2002-01-01')).toBe(0)
  })
})
