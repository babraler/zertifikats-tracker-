import { describe, expect, it } from 'vitest'
import { bruttoZuZve, pvSatzArbeitnehmer } from '../../src/engine/zve'
import { berechne } from '../../src/engine'
import { eingabe, kind } from './hilfen'

const ledig35 = { alter: 35, kinderGeboren: 0, kinderUnter25: 0, f: 1 }

describe('Brutto → zvE (Schätzung 2026)', () => {
  it('55.000 € brutto, 35 Jahre, kinderlos', () => {
    // 55.000 − 1.230 − 36 − 5.115 (RV 9,3 %) − 5.940 (KV/PV 10,8 %) = 42.679
    expect(bruttoZuZve(55_000, 0, ledig35)).toBeCloseTo(42_679, 6)
  })

  it('über den Beitragsbemessungsgrenzen', () => {
    // RV auf 101.400 €, KV/PV auf 69.750 €
    expect(bruttoZuZve(120_000, 0, ledig35)).toBeCloseTo(120_000 - 1_266 - 9_430.2 - 7_533, 6)
  })

  it('PV-Satz: Kinderlosenzuschlag ab 23, Abschlag ab dem 2. Kind unter 25', () => {
    expect(pvSatzArbeitnehmer({ alter: 22, kinderGeboren: 0, kinderUnter25: 0 })).toBeCloseTo(0.018, 12)
    expect(pvSatzArbeitnehmer({ alter: 23, kinderGeboren: 0, kinderUnter25: 0 })).toBeCloseTo(0.024, 12)
    expect(pvSatzArbeitnehmer({ alter: 40, kinderGeboren: 1, kinderUnter25: 1 })).toBeCloseTo(0.018, 12)
    expect(pvSatzArbeitnehmer({ alter: 40, kinderGeboren: 2, kinderUnter25: 2 })).toBeCloseTo(0.0155, 12)
    expect(pvSatzArbeitnehmer({ alter: 40, kinderGeboren: 6, kinderUnter25: 6 })).toBeCloseTo(0.008, 12)
    expect(bruttoZuZve(55_000, 0, { alter: 40, kinderGeboren: 2, kinderUnter25: 2, f: 1 })).toBeCloseTo(43_146.5, 6)
    expect(bruttoZuZve(55_000, 0, { alter: 22, kinderGeboren: 0, kinderUnter25: 0, f: 1 })).toBeCloseTo(43_009, 6)
  })

  it('geringes Einkommen: Höchstbetrag 1.900 € für sonstige Vorsorge', () => {
    // Basis 1.080; mit AV 130 und Krankengeldanteil 35 → 1.245 (unter 1.900)
    expect(bruttoZuZve(10_000, 0, ledig35)).toBeCloseTo(10_000 - 1_266 - 930 - 1_245, 6)
  })

  it('weitere Abzüge, Untergrenze 0, Fortschreibung der Euro-Grenzen', () => {
    expect(bruttoZuZve(55_000, 2_000, ledig35)).toBeCloseTo(40_679, 6)
    expect(bruttoZuZve(1_000, 0, ledig35)).toBe(0)
    // f = 1,1: Pauschbeträge 1.392,60 statt 1.266
    expect(bruttoZuZve(55_000, 0, { ...ledig35, f: 1.1 })).toBeCloseTo(42_679 - 126.6, 6)
  })

  it('im Rechenkern: Brutto je Jahr mit Steigerung, Kinder senken den PV-Satz', () => {
    const r = berechne(
      eingabe((e) => {
        e.einkommen.tarifFortschreibung = 'eingefroren'
        e.einkommen.phasen = [{ abJahr: 2027, art: 'brutto', betrag: 55_000, steigerung: 0 }]
      }),
    )
    expect(r.anspar[0]!.brutto).toBe(55_000)
    expect(r.anspar[0]!.zve).toBeCloseTo(42_679, 6)
    const mitKindern = berechne(
      eingabe((e) => {
        e.einkommen.tarifFortschreibung = 'eingefroren'
        e.einkommen.phasen = [{ abJahr: 2027, art: 'brutto', betrag: 55_000, steigerung: 0 }]
        e.kinder.liste = [kind('2020-05-01'), kind('2022-05-01')]
      }),
    )
    expect(mitKindern.anspar[0]!.zve).toBeCloseTo(55_000 - 1_266 - 5_115 - 0.0995 * 55_000, 6)
  })
})
