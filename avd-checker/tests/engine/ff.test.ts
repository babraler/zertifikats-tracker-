/**
 * FF-kompatibler Modus: Abnahme mit den Startwerten des Finanzfluss-Rechners und Differenztest gegen
 * @finanzfluss/calculators 2.1.1 (Testorakel, nur als devDependency).
 */
import { avDepot, avDepotSimulator, avDepotUtils } from '@finanzfluss/calculators'
import { describe, expect, it } from 'vitest'
import { berechne } from '../../src/engine'
import { type FFFall, FF_START, euroParsen, ffEingabe, ffInput, summe } from './hilfen'

describe('Abnahme: Startwerte des Finanzfluss-Rechners', () => {
  const r = berechne(ffEingabe(FF_START))

  it('AVD: 228.547 € Kapital, 989 € netto im Monat', () => {
    expect(Math.round(r.avd.kapitalRentenbeginn)).toBe(228_547)
    expect(Math.round(r.avd.nettoMonatErstesJahr)).toBe(989)
  })

  it('ETF: 163.602 € Kapital, 872–873 € netto im Monat', () => {
    expect(Math.round(r.etf.kapitalRentenbeginn)).toBe(163_602)
    expect(r.etf.nettoMonatErstesJahr).toBeGreaterThanOrEqual(872)
    expect(r.etf.nettoMonatErstesJahr).toBeLessThanOrEqual(873)
  })

  it('Jahreszeitraster wie FF: 32 Sparjahre ab 2027, 18 Auszahlungsjahre', () => {
    expect(r.meta.beginn).toBe('2027-01')
    expect(r.meta.auszahlungsbeginn).toBe('2059-01')
    expect(r.meta.auszahlungsende).toBe('2076-12')
    expect(r.anspar).toHaveLength(32)
    expect(r.auszahlung).toHaveLength(18)
    expect(r.meta.ffKompatibel).toBe(true)
  })

  it('Förderung und Steuern wie FF', () => {
    expect(r.avd.zulagen.grund).toBe(32 * 540)
    expect(r.avd.steuerersparnis).toBe(8704)
    const z = r.auszahlung[0]!
    expect(z.avdSteuer).toBe(4028)
    expect(z.etfSteuer).toBe(1079)
  })
})

/** Varianten für den Differenztest (je eine Eigenschaft des FF-Rechners im Fokus). */
const FAELLE: FFFall[] = [
  FF_START,
  { ...FF_START, name: 'Mindestbeitrag 120 € im Jahr', alter: 30, monatsbeitrag: 10, zve: 40_000, zveRente: 15_000 },
  { ...FF_START, name: '1.200 € mit zwei Kindern', alter: 33, monatsbeitrag: 100, kinder: [2020, 2026] },
  {
    ...FF_START,
    name: '3.000 € mit Teilkapital und Basiszins',
    alter: 40,
    monatsbeitrag: 250,
    zve: 65_000,
    zveRente: 25_000,
    teilkapital: 30,
    basiszins: 2.5,
  },
  {
    ...FF_START,
    name: '6.000 € bei hohem Einkommen',
    alter: 45,
    monatsbeitrag: 500,
    zve: 80_000,
    zveRente: 30_000,
    basiszins: 3.2,
    bis: 90,
  },
  { ...FF_START, name: 'Berufseinsteiger mit 22', alter: 22, monatsbeitrag: 50, zve: 25_000, zveRente: 12_000 },
  { ...FF_START, name: 'Ohne Bonus mit 24', alter: 24, monatsbeitrag: 80, zve: 30_000, bonus: false },
  { ...FF_START, name: 'Erstattung wird ausgegeben', zve: 60_000, verwendung: 'konsum', basiszins: 1 },
  { ...FF_START, name: 'Startkapital 10.000 €', alter: 38, monatsbeitrag: 200, startkapital: 10_000 },
  {
    ...FF_START,
    name: 'Rente mit 70 bis 90, höhere Kosten',
    rente: 70,
    bis: 90,
    rendite: 7,
    ter: 0.3,
    kosten: 0.8,
    renditeAuszahlung: 4,
    spb: 500,
  },
  { ...FF_START, name: 'Geringes Einkommen (Günstigerprüfung)', zve: 15_000, zveRente: 5_000, basiszins: 3 },
  {
    ...FF_START,
    name: '12.000 € bei kurzer Laufzeit',
    alter: 50,
    rente: 65,
    monatsbeitrag: 1000,
    zve: 90_000,
    zveRente: 40_000,
    basiszins: 2,
    kinder: [2015],
  },
  { ...FF_START, name: 'Kinder vor und nach Vertragsbeginn', monatsbeitrag: 200, kinder: [2009, 2030], teilkapital: 10 },
]

describe('Differenztest gegen @finanzfluss/calculators', () => {
  it.each(FAELLE.map((f) => [f.name, f] as const))('%s', (_name, f) => {
    const r = berechne(ffEingabe(f))
    const input = ffInput(f)
    const sim = avDepotSimulator.validateAndCalculate({
      ...input,
      startCapital: f.startkapital,
      includeStarterBonus: f.bonus,
    })

    // AVD: ungerundete Werte des Simulators
    expect(Math.abs(r.avd.kapitalRentenbeginn - sim.savings.finalCapital)).toBeLessThan(0.01)
    expect(r.avd.zulagen.grund).toBeCloseTo(sim.savings.totalGrundzulage, 6)
    expect(r.avd.zulagen.kinder).toBeCloseTo(sim.savings.totalKinderzulage, 6)
    expect(r.avd.zulagen.bonus).toBeCloseTo(sim.savings.totalStarterBonus, 6)
    expect(r.avd.steuerersparnis).toBeCloseTo(sim.savings.totalTaxSaving, 6)
    const ausgegeben = f.verwendung === 'konsum' ? sim.savings.totalTaxSaving : 0
    expect(r.avd.erstattungAusgezahlt).toBeCloseTo(ausgegeben, 6)
    expect(Math.abs(r.avd.nettoMonatErstesJahr * 12 - sim.payout.recurringYear.netPayout)).toBeLessThan(0.01)
    expect(
      Math.abs(r.avd.teilkapitalNetto - (sim.payout.firstYear.netPayout - sim.payout.recurringYear.netPayout)),
    ).toBeLessThan(0.01)
    expect(Math.abs(r.avd.summeNetto - sim.payout.totalNet)).toBeLessThan(0.5)
    expect(summe(r.auszahlung, (z) => z.avdSteuer)).toBeCloseTo(sim.payout.totalTax, 2)

    // ETF: Sparphase exakt über calculateDepotSavings, Auszahlung über den Vergleichsrechner (auf Euro gerundet)
    if (f.startkapital > 0) return
    const jahre = f.rente - f.alter
    const depot = avDepotUtils.calculateDepotSavings(
      Array.from({ length: jahre }, () => input.savingsRate),
      input.etfReturnRate / 100,
      input.baseRate / 100,
      input.exemptionOrder,
      input.zveSavingsPhase,
    )
    expect(Math.abs(r.etf.kapitalRentenbeginn - depot.finalCapital)).toBeLessThan(0.01)
    const vergleich = avDepot.validateAndCalculate(input)
    expect(Math.abs(r.etf.kapitalRentenbeginn - euroParsen(vergleich.finalCapital.normalDepot))).toBeLessThanOrEqual(1)
    const netto = euroParsen(vergleich.regularPayoutYear.net.normalDepot)
    expect(Math.abs(r.etf.nettoMonatErstesJahr * 12 - netto)).toBeLessThanOrEqual(1)
    const ersteNetto = euroParsen(vergleich.firstPayoutYear.net.normalDepot)
    expect(Math.abs(r.etf.teilkapitalNetto - (ersteNetto - netto))).toBeLessThanOrEqual(1)
    if (f.bonus) {
      expect(Math.abs(r.avd.kapitalRentenbeginn - euroParsen(vergleich.finalCapital.avDepot))).toBeLessThanOrEqual(1)
      const avdNetto = euroParsen(vergleich.regularPayoutYear.net.avDepot)
      expect(Math.abs(r.avd.nettoMonatErstesJahr * 12 - avdNetto)).toBeLessThanOrEqual(1)
    }
  })

  it('Anzahl der Fälle', () => {
    expect(FAELLE.length).toBeGreaterThanOrEqual(10)
  })
})
