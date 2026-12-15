import { describe, expect, it } from 'vitest'
import { berechne } from '../../src/engine'
import { Ratenplan, annuitaetVorschuessig, konstanteRate } from '../../src/engine/auszahlung'
import type { Eingabe } from '../../src/model/eingabe'
import type { Ergebnis } from '../../src/model/ergebnis'
import { eingabe, letzteZeile } from './hilfen'

/** Kapitalverlauf mit Zahlung zu Monatsbeginn, danach Wachstum. */
function ablauf(plan: Ratenplan, K0: number, f: number, n: number): { raten: number[]; rest: number } {
  let K = K0
  const raten: number[] = []
  for (let k = 0; k < n; k++) {
    const r = plan.rate(k, K)
    raten.push(r)
    K = (K - r) * f
  }
  return { raten, rest: K }
}

describe('Ratenberechnung', () => {
  it('vorschüssige Annuität (wie PMT(..., 1))', () => {
    const p = annuitaetVorschuessig(0.028, 18, 228_546.9)
    let K = 228_546.9
    for (let i = 0; i < 18; i++) K = (K - p) * 1.028
    expect(Math.abs(K)).toBeLessThan(1e-6)
    expect(annuitaetVorschuessig(0, 10, 1000)).toBe(100)
  })

  it('konstante Monatsrate verbraucht das Kapital genau, auch mit Gebühren', () => {
    const f = Math.pow(1.028, 1 / 12)
    const gebuehr = (k: number): number => (k % 12 === 11 ? 50 : 0)
    const rate = konstanteRate(200_000, f, 216, gebuehr, 50)
    let K = 200_000
    for (let k = 0; k < 215; k++) K = (K - rate) * f - gebuehr(k)
    expect(K - 50).toBeCloseTo(rate, 6)
  })

  it("'konstant': gleiche Rate bis zum Ende, Kapital danach 0", () => {
    const f = Math.pow(1.03, 1 / 12)
    const rate = konstanteRate(100_000, f, 120, () => 0, 0)
    const { raten, rest } = ablauf(new Ratenplan('konstant', 120, rate, 1, 12), 100_000, f, 120)
    for (const r of raten) expect(r).toBeCloseTo(rate, 6)
    expect(rest).toBeCloseTo(0, 6)
  })

  it("'auszahlplan' 100 %, jährlich: steigende Raten, Rest im letzten Monat", () => {
    const f = Math.pow(1.03, 1 / 12)
    const { raten, rest } = ablauf(new Ratenplan('auszahlplan', 120, 0, 1, 12), 100_000, f, 120)
    expect(raten[0]).toBeCloseTo(100_000 / 120, 9)
    for (let j = 0; j < 10; j++) {
      const jahr = raten.slice(j * 12, j * 12 + 11)
      for (const r of jahr) expect(r).toBeCloseTo(jahr[0]!, 9)
      if (j > 0) expect(raten[j * 12]!).toBeGreaterThan(raten[j * 12 - 1]!)
    }
    expect(raten[119]!).toBeGreaterThan(raten[118]!)
    expect(rest).toBe(0)
  })

  it("'auszahlplan' 80 %, alle 3 Jahre: feste Rate je Block, großer Rest am Ende", () => {
    const f = Math.pow(1.03, 1 / 12)
    const { raten, rest } = ablauf(new Ratenplan('auszahlplan', 216, 0, 0.8, 36), 200_000, f, 216)
    expect(raten[0]).toBeCloseTo((0.8 * 200_000) / 216, 9)
    expect(raten[35]).toBe(raten[0])
    expect(raten[36]!).toBeGreaterThan(raten[35]!)
    expect(raten[215]!).toBeGreaterThan(5 * raten[214]!)
    expect(rest).toBe(0)
  })
})

describe('Auszahlungsmodelle im Rechenkern', () => {
  /** Geburt im Dezember: Auszahlung von Januar 2060 bis Dezember 2077 (volle Kalenderjahre). */
  const rechne = (aendern: (e: Eingabe) => void = () => {}): Ergebnis =>
    berechne(
      eingabe((e) => {
        e.person.geburtsdatum = '1992-12-15'
        aendern(e)
      }),
    )
  const avdJahr = (r: Ergebnis): number[] => r.auszahlung.map((z) => z.avdBrutto)

  it('Zeitraum: Monat nach dem Geburtstag bis einschließlich Geburtstagsmonat des Endalters', () => {
    const r = rechne()
    expect(r.meta.auszahlungsbeginn).toBe('2060-01')
    expect(r.meta.auszahlungsende).toBe('2077-12')
    expect(r.meta.auszahlMonate).toBe(216)
    const std = berechne(eingabe())
    expect(std.meta.auszahlungsbeginn).toBe('2059-02')
    expect(std.meta.auszahlungsende).toBe('2077-01')
  })

  it("'konstant': gleiche Bruttorate in jedem Jahr, Kapital am Ende 0", () => {
    const r = rechne()
    const b = avdJahr(r)
    for (const x of b) expect(x).toBeCloseTo(b[0]!, 4)
    for (const z of r.auszahlung) expect(z.etfBrutto).toBeCloseTo(r.auszahlung[0]!.etfBrutto, 4)
    expect(letzteZeile(r).avdKapital).toBeCloseTo(0, 6)
    expect(letzteZeile(r).etfKapital).toBeCloseTo(0, 6)
  })

  it("'auszahlplan' 100 %/jährlich: steigt jedes Jahr, letzter Monat zahlt den Rest", () => {
    const r = rechne((e) => (e.auszahlung.modell = 'auszahlplan'))
    const b = avdJahr(r)
    for (let i = 1; i < b.length; i++) expect(b[i]!).toBeGreaterThan(b[i - 1]!)
    expect(b[0]! / 12).toBeCloseTo(r.avd.kapitalRentenbeginn / 216, 6)
    // im letzten Jahr kommt der Restbetrag (Erträge des letzten Jahres) im Dezember dazu
    expect(b[17]! - b[16]!).toBeGreaterThan(b[16]! - b[15]!)
    expect(letzteZeile(r).avdKapital).toBe(0)
    expect(letzteZeile(r).etfKapital).toBe(0)
  })

  it("'auszahlplan' 80 %/3 Jahre: gleiche Jahresbeträge je 3-Jahres-Block", () => {
    const r = rechne((e) => {
      e.auszahlung.modell = 'auszahlplan'
      e.auszahlung.auszahlplan = { quote: 80, neufestsetzungJahre: 3, ertraegeGesondert: false }
    })
    const b = avdJahr(r)
    expect(b[0]! / 12).toBeCloseTo((0.8 * r.avd.kapitalRentenbeginn) / 216, 6)
    for (let blk = 0; blk < 6; blk++) {
      expect(b[blk * 3 + 1]).toBeCloseTo(b[blk * 3]!, 6)
      if (blk < 5) expect(b[blk * 3 + 2]).toBeCloseTo(b[blk * 3]!, 6)
      if (blk > 0) expect(b[blk * 3]!).toBeGreaterThan(b[blk * 3 - 1]!)
    }
    expect(letzteZeile(r).avdKapital).toBe(0)
  })

  it('Erträge gesondert: sinkende Auszahlungen, Kapital am Ende 0', () => {
    const r = rechne((e) => {
      e.auszahlung.modell = 'auszahlplan'
      e.auszahlung.auszahlplan.ertraegeGesondert = true
    })
    const b = avdJahr(r)
    for (let i = 1; i < b.length; i++) expect(b[i]!).toBeLessThan(b[i - 1]!)
    expect(letzteZeile(r).avdKapital).toBe(0)
  })

  it("ETF als 'konstant', AVD als Auszahlplan", () => {
    const r = rechne((e) => {
      e.auszahlung.modell = 'auszahlplan'
      e.auszahlung.etfModell = 'konstant'
    })
    for (const z of r.auszahlung) expect(z.etfBrutto).toBeCloseTo(r.auszahlung[0]!.etfBrutto, 4)
    expect(avdJahr(r)[5]!).toBeGreaterThan(avdJahr(r)[0]!)
  })

  it('Teilkapital: 30 % im ersten Monat, Rest als Rente', () => {
    const ohne = rechne()
    const r = rechne((e) => (e.auszahlung.teilkapitalProzent = 30))
    expect(r.auszahlung[0]!.avdBrutto - r.auszahlung[1]!.avdBrutto).toBeCloseTo(0.3 * r.avd.kapitalRentenbeginn, 4)
    expect(r.auszahlung[1]!.avdBrutto).toBeCloseTo(0.7 * ohne.auszahlung[1]!.avdBrutto, 4)
    expect(r.avd.teilkapitalNetto).toBeGreaterThan(0)
    expect(r.avd.teilkapitalNetto).toBeLessThan(0.3 * r.avd.kapitalRentenbeginn)
    expect(r.etf.teilkapitalNetto).toBeGreaterThan(0)
    expect(letzteZeile(r).avdKapital).toBeCloseTo(0, 6)
  })
})

describe('Besteuerung der AVD-Auszahlung', () => {
  it('nur geförderte Beiträge: Auszahlung voll steuerpflichtig, Steuer = Mehrsteuer auf das Ruhestands-zvE', () => {
    const r = berechne(
      eingabe((e) => {
        e.person.geburtsdatum = '1992-12-15'
        e.annahmen.inflation = 0
        e.einkommen.steuerersparnisVerwendung = 'konsum'
        e.auszahlung.ruhestand.phasen = [{ abAlter: 67, zve: 0 }]
      }),
    )
    const z = r.auszahlung[1]!
    // zvE 0 im Ruhestand: Auszahlung von ~17.000 € liegt knapp über dem Grundfreibetrag
    expect(z.avdSteuer).toBeGreaterThan(0)
    expect(z.avdSteuer).toBeLessThan(0.15 * z.avdBrutto)
  })

  it('ungeförderte Beiträge: nur der Ertrag, ab 62 und nach 12 Jahren zur Hälfte', () => {
    const basis = (aendern: (e: Eingabe) => void) =>
      berechne(
        eingabe((e) => {
          e.person.geburtsdatum = '1992-12-15'
          e.avd.foerderberechtigt = false
          e.auszahlung.ruhestand.phasen = [{ abAlter: 67, zve: 30_000 }]
          aendern(e)
        }),
      )
    const lang = basis(() => {})
    expect(lang.avd.zulagen.summe).toBe(0)
    // 12 Jahre Laufzeit und Alter ≥ 62 → Hälfte; kürzer (Vertrag ab 2050) → voller Ertrag
    const kurz = basis((e) => (e.person.vertragsbeginn = '2050-01'))
    const quote = (r: Ergebnis) => r.auszahlung[1]!.avdSteuer / r.auszahlung[1]!.avdBrutto
    expect(quote(kurz)).toBeGreaterThan(0)
    expect(quote(lang)).toBeGreaterThan(0)
    // Kurzläufer: Ertragsanteil kleiner, aber voll steuerpflichtig – Prüfung über die Steuer je Euro Ertrag
    const ertragsanteil = (r: Ergebnis) => 1 - r.avd.eigenbeitraege / r.avd.kapitalRentenbeginn
    const jeErtrag = (r: Ergebnis) => quote(r) / ertragsanteil(r)
    expect(jeErtrag(kurz)).toBeGreaterThan(1.6 * jeErtrag(lang))
  })
})
