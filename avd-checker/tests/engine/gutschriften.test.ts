import { describe, expect, it } from 'vitest'
import { berechne } from '../../src/engine'
import type { Eingabe } from '../../src/model/eingabe'
import { eingabe, summe } from './hilfen'

const basis = (aendern: (e: Eingabe) => void = () => {}) =>
  berechne(
    eingabe((e) => {
      e.einkommen.phasen = [{ abJahr: 2027, art: 'zve', betrag: 80_000, steigerung: 0 }]
      e.einkommen.tarifFortschreibung = 'eingefroren'
      e.avd.beitragsphasen = [{ abJahr: 2027, monatsbeitrag: 100 }]
      aendern(e)
    }),
  )

describe('Zulagen und Steuererstattung: Zeitpunkt und Verwendung', () => {
  it("'sofort': Zulagen Ende Dezember, Erstattung im Januar als Beitrag des Folgejahres", () => {
    const r = basis((e) => (e.einkommen.erstattung = 'sofort'))
    const [j1, j2] = r.anspar
    expect(j1!.reinvestiert).toBe(0)
    expect(j2!.reinvestiert).toBeCloseTo(j1!.steuerersparnis, 9)
    // die reinvestierte Erstattung zählt zum Beitrag: mehr Grundzulage als für 1.200 € eigenes Geld
    expect(j1!.zulagen.grund).toBeCloseTo(390, 9)
    expect(j2!.zulagen.grund).toBeCloseTo(180 + 0.25 * (1200 + j2!.reinvestiert - 360), 9)
    expect(j2!.gefoerderterBeitrag).toBeCloseTo(1200 + j2!.reinvestiert, 9)
  })

  it("'folgejahr': Gutschrift erst am 1. Juli des Folgejahres", () => {
    const sofort = basis((e) => (e.einkommen.erstattung = 'sofort'))
    const spaeter = basis((e) => (e.einkommen.erstattung = 'folgejahr'))
    // Ende 2027: bei 'sofort' sind die Zulagen schon gutgeschrieben (ohne Wertentwicklung)
    expect(sofort.anspar[0]!.avdKapital - spaeter.anspar[0]!.avdKapital).toBeCloseTo(sofort.anspar[0]!.zulagen.summe, 6)
    expect(spaeter.anspar[1]!.reinvestiert).toBeCloseTo(spaeter.anspar[0]!.steuerersparnis, 9)
    expect(spaeter.avd.kapitalRentenbeginn).toBeLessThan(sofort.avd.kapitalRentenbeginn)
  })

  it("'konsum': Erstattungen werden ausgezahlt, nichts reinvestiert", () => {
    const r = basis((e) => (e.einkommen.steuerersparnisVerwendung = 'konsum'))
    expect(summe(r.anspar, (z) => z.reinvestiert)).toBe(0)
    expect(r.avd.erstattungAusgezahlt).toBeCloseTo(r.avd.steuerersparnis, 6)
    expect(r.avd.steuerersparnis).toBeGreaterThan(0)
    // ausgezahlte Erstattungen zählen zur Rendite des eigenen Geldes
    const avd = basis()
    expect(r.avd.renditeEigenesGeld).not.toBeNull()
    expect(avd.avd.renditeEigenesGeld).not.toBeNull()
  })

  it('Erstattung des letzten Beitragsjahres wird zu Auszahlungsbeginn gutgeschrieben', () => {
    const r = basis()
    const letzte = r.anspar[r.anspar.length - 1]!
    expect(letzte.reinvestiert).toBeGreaterThan(0)
    expect(r.avd.erstattungAusgezahlt).toBe(0)
    // alle Zulagen-Ansprüche sind im Kapital angekommen: Summe der Zulagen = Summe der Jahreszeilen
    expect(r.avd.zulagen.summe).toBeCloseTo(summe(r.anspar, (z) => z.zulagen.summe), 6)
  })

  it('Startkapital: ungefördert, im ETF ebenso, zählt als eigenes Geld', () => {
    const r = basis((e) => (e.avd.startkapital = 10_000))
    expect(r.anspar[0]!.eigenbeitrag).toBeCloseTo(11_200, 9)
    expect(r.anspar[0]!.etfEinzahlung).toBeCloseTo(11_200, 9)
    expect(r.anspar[0]!.avdKapitalUngefoerdert).toBeGreaterThan(10_000)
    expect(r.anspar[0]!.zulagen.grund).toBeCloseTo(390, 9)
  })

  it('jährliche Zahlweise: Jahresbeitrag Ende Dezember (weniger Wachstum als monatlich)', () => {
    const monatlich = basis()
    const jaehrlich = basis((e) => (e.avd.zahlweise = 'jaehrlich'))
    expect(jaehrlich.anspar[0]!.eigenbeitrag).toBe(1200)
    expect(jaehrlich.anspar[0]!.monate).toBe(12)
    expect(jaehrlich.avd.kapitalRentenbeginn).toBeLessThan(monatlich.avd.kapitalRentenbeginn)
    expect(jaehrlich.etf.kapitalRentenbeginn).toBeLessThan(monatlich.etf.kapitalRentenbeginn)
  })
})
