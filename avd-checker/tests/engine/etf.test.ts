import { describe, expect, it } from 'vitest'
import { berechne } from '../../src/engine'
import { EtfDepot } from '../../src/engine/etf'
import { MERKMALE_FF, kapitalertragsteuer } from '../../src/engine/steuer'
import type { Eingabe } from '../../src/model/eingabe'
import { eingabe } from './hilfen'

const J = 2030 // Kalenderjahr für die Depot-Tests
const monat = (m: number): number => J * 12 + m

describe('ETF-Depot', () => {
  it('Vorabpauschale je Anteil: Basiszins × 70 % vom Preis am 1.1., höchstens Wertzuwachs; Zwölftelung im Kaufjahr', () => {
    const d = new EtfDepot(1)
    d.jahresbeginn()
    d.kaufen(1000, 1000, monat(0)) // Januar: volles Jahr
    const f = Math.pow(1.1, 1 / 12)
    d.wachsen(f)
    d.wachsen(f)
    d.kaufen(1000, 1000, monat(2)) // März: 10/12
    for (let i = 2; i < 12; i++) d.wachsen(f)
    const vp = d.vorabpauschale(J, 0.032)
    const jeAnteil = 0.032 * 0.7
    expect(vp).toBeCloseTo(1000 * jeAnteil + (1000 / f ** 2) * jeAnteil * (10 / 12), 9)
  })

  it('Vorabpauschale begrenzt auf den Wertzuwachs und nie negativ', () => {
    const d = new EtfDepot(1)
    d.jahresbeginn()
    d.kaufen(1000, 1000, monat(0))
    d.wachsen(1.01)
    expect(d.vorabpauschale(J, 0.032)).toBeCloseTo(10, 9)
    const v = new EtfDepot(1)
    v.jahresbeginn()
    v.kaufen(1000, 1000, monat(0))
    v.wachsen(0.9)
    expect(v.vorabpauschale(J, 0.032)).toBe(0)
  })

  it('versteuerte Vorabpauschale erhöht die Anschaffungskosten (keine Doppelbesteuerung)', () => {
    const d = new EtfDepot(1)
    d.jahresbeginn()
    d.kaufen(1000, 1000, monat(0))
    d.wachsen(1.1)
    const vp = d.vorabpauschale(J, 0.032)
    expect(vp).toBeCloseTo(22.4, 9)
    const v = d.verkaufen(d.wert)
    expect(v.erloes).toBeCloseTo(1100, 9)
    expect(v.erloes - v.basis).toBeCloseTo(100 - 22.4, 9)
    expect(d.wert).toBe(0)
  })

  it('Verkauf nach FIFO', () => {
    const d = new EtfDepot(1)
    d.kaufen(100, 100, monat(0))
    d.wachsen(1.5)
    d.kaufen(150, 150, monat(5))
    const v = d.verkaufen(75)
    expect(v.erloes).toBeCloseTo(75, 9)
    expect(v.basis).toBeCloseTo(50, 9)
    const rest = d.verkaufen(1000)
    expect(rest.erloes).toBeCloseTo(225, 9)
    expect(rest.basis).toBeCloseTo(200, 9)
  })

  it('Entnahme (Steuern, Gebühren) verkauft anteilig und mindert Wert und Basis', () => {
    const d = new EtfDepot(1)
    d.kaufen(100, 100, monat(0))
    d.wachsen(2)
    d.entnehmen(50)
    expect(d.wert).toBeCloseTo(150, 9)
    expect(d.verkaufen(150).basis).toBeCloseTo(75, 9)
  })
})

describe('Vorabpauschale im Rechenkern', () => {
  const f = Math.pow(1.06, 1 / 12)
  /** VP 2027: Startkapital im Januar (12/12) und 12 Monatsraten mit Zwölftelung. */
  const vp2027 = (start: number): number => {
    let anteile = start
    for (let m = 0; m < 12; m++) anteile += (150 / f ** m) * ((12 - m) / 12)
    return anteile * 0.032 * 0.7
  }
  const niedrig = (aendern: (e: Eingabe) => void = () => {}) =>
    berechne(
      eingabe((e) => {
        e.einkommen.phasen = [{ abJahr: 2027, art: 'zve', betrag: 14_000, steigerung: 0 }]
        e.einkommen.tarifFortschreibung = 'eingefroren'
        e.avd.startkapital = 100_000
        aendern(e)
      }),
    )

  it('Basiszins 3,2 %: VP im ersten Jahr mit Zwölftelung, versteuert im Januar des Folgejahres', () => {
    const r = berechne(eingabe((e) => (e.etf.sparerPauschbetrag = 0)))
    expect(r.anspar[0]!.etfVorabpauschale).toBeCloseTo(vp2027(0), 6)
    expect(r.anspar[0]!.etfSteuer).toBe(0)
    // zvE > 40.000 €: Abgeltungsteuer günstiger als der persönliche Satz
    expect(r.anspar[1]!.etfSteuer).toBeCloseTo(vp2027(0) * 0.7 * 0.26375, 6)
  })

  it('Sparerpauschbetrag deckt kleine Vorabpauschalen', () => {
    const r = berechne(eingabe())
    expect(r.anspar[1]!.etfSteuer).toBe(0)
  })

  it('Günstigerprüfung bei geringem Einkommen, Teilfreistellung, Kirchensteuer', () => {
    const vp = vp2027(100_000)
    const r = niedrig()
    expect(r.anspar[0]!.etfVorabpauschale).toBeCloseTo(vp, 6)
    const stpfl = vp * 0.7 - 1000
    const mitGP = kapitalertragsteuer(stpfl, 14_000, MERKMALE_FF, 0.26375, true)
    expect(mitGP).toBeLessThan(stpfl * 0.26375)
    expect(r.anspar[1]!.etfSteuer).toBeCloseTo(mitGP, 6)

    expect(niedrig((e) => (e.etf.guenstigerpruefung = false)).anspar[1]!.etfSteuer).toBeCloseTo(stpfl * 0.26375, 6)
    expect(niedrig((e) => (e.etf.teilfreistellung = 0)).anspar[1]!.etfSteuer).toBeCloseTo(
      kapitalertragsteuer(vp - 1000, 14_000, MERKMALE_FF, 0.26375, true),
      6,
    )
    const kist = niedrig((e) => {
      e.etf.guenstigerpruefung = false
      e.einkommen.kirchensteuer = 9
    })
    expect(kist.anspar[1]!.etfSteuer).toBeCloseTo(stpfl * 0.2799511, 4)
  })

  it('Basiszins 0: keine Vorabpauschale; Steuer erst beim Verkauf', () => {
    const r = berechne(eingabe((e) => (e.etf.basiszins = 0)))
    expect(r.anspar.every((z) => z.etfVorabpauschale === 0 && z.etfSteuer === 0)).toBe(true)
    expect(r.etf.steuernAnspar).toBe(0)
    expect(r.etf.steuernAuszahlung).toBeGreaterThan(0)
  })

  it('ETF-Kosten: Ausführung, Depotgebühr und Verkaufskosten mindern das Ergebnis', () => {
    const ohne = berechne(eingabe())
    const mit = berechne(
      eingabe((e) => {
        e.etf.ausfuehrungEuro = 1
        e.etf.ausfuehrungProzent = 0.5
        e.etf.depotgebuehrJahr = 20
        e.etf.verkaufskostenProzent = 0.25
      }),
    )
    expect(mit.etf.kapitalRentenbeginn).toBeLessThan(ohne.etf.kapitalRentenbeginn)
    expect(mit.etf.kostenAnspar).toBeGreaterThan(ohne.etf.kostenAnspar + 385 * (1 + 0.75))
    expect(mit.etf.kostenAuszahlung).toBeGreaterThan(ohne.etf.kostenAuszahlung)
    expect(mit.etf.nettoMonatErstesJahr).toBeLessThan(ohne.etf.nettoMonatErstesJahr)
  })
})
