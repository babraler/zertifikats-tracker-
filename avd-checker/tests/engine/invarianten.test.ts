/**
 * Invarianten über viele zufällige (aber gültige) Eingaben.
 */
import { describe, expect, it } from 'vitest'
import { berechne, ffBruecke } from '../../src/engine'
import { type Eingabe, EingabeSchema } from '../../src/model/eingabe'
import type { Ergebnis } from '../../src/model/ergebnis'
import { alleZahlenEndlich, eingabe, kind, summe } from './hilfen'

/** Deterministischer Zufall (LCG), damit Fehler reproduzierbar sind. */
function zufall(seed: number) {
  let x = seed >>> 0
  const r = (): number => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0
    return x / 2 ** 32
  }
  const zahl = (a: number, b: number): number => a + (b - a) * r()
  const ganz = (a: number, b: number): number => Math.floor(zahl(a, b + 1))
  const wahl = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!
  const ja = (p = 0.5): boolean => r() < p
  return { zahl, ganz, wahl, ja }
}

const mm = (n: number): string => String(n).padStart(2, '0')

export function zufallsEingabe(seed: number): Eingabe {
  const z = zufall(seed)
  const e = eingabe((e) => {
    const gj = z.ganz(1964, 2005)
    e.person.geburtsdatum = `${gj}-${mm(z.ganz(1, 12))}-${mm(z.wahl([1, 2, 15, 28]))}`
    e.person.vertragsbeginn = `${z.wahl([2026, 2027, 2027, 2027, 2028, 2031])}-${mm(z.ganz(1, 12))}`
    e.person.auszahlungAbAlter = z.ganz(62, 70)
    e.person.fruehereGesetzlicheRente = z.ja()
    e.person.auszahlplanBisAlter = z.ganz(85, 100)
    e.einkommen.phasen = Array.from({ length: z.ganz(1, 3) }, () => ({
      abJahr: z.ganz(2027, 2050),
      art: z.wahl(['brutto', 'zve'] as const),
      betrag: z.wahl([0, 8_000, z.zahl(15_000, 150_000)]),
      steigerung: z.zahl(-2, 5),
    }))
    e.einkommen.weitereAbzuege = z.wahl([0, 0, 1500])
    e.einkommen.kirchensteuer = z.wahl([0, 8, 9] as const)
    e.einkommen.veranlagung = z.wahl(['einzeln', 'zusammen'] as const)
    e.einkommen.tarifFortschreibung = z.wahl(['eingefroren', 'inflation', 'eigene'] as const)
    e.einkommen.tarifFortschreibungProzent = z.zahl(0, 4)
    e.einkommen.erstattung = z.wahl(['sofort', 'folgejahr'] as const)
    e.einkommen.steuerersparnisVerwendung = z.wahl(['avd', 'konsum'] as const)
    e.kinder.kindergeldBisAlter = z.ganz(18, 25)
    e.kinder.liste = Array.from({ length: z.ganz(0, 3) }, () =>
      kind(z.ja(0.8) ? `${z.ganz(2005, 2035)}-${mm(z.ganz(1, 12))}-${mm(z.wahl([1, 10, 20]))}` : `${z.ganz(2027, 2035)}-${mm(z.ganz(1, 12))}`, {
        kindergeldBis: z.wahl([
          { art: 'standard' as const },
          { art: 'alter' as const, alter: z.ganz(1, 27) },
          { art: 'monat' as const, monat: `${z.ganz(2026, 2060)}-${mm(z.ganz(1, 12))}` },
          { art: 'unbegrenzt' as const },
        ]),
        zulageAn: z.wahl(['ich', 'ich', 'anderer'] as const),
      }),
    )
    e.avd.beitragsphasen = Array.from({ length: z.ganz(1, 3) }, () => ({
      abJahr: z.ganz(2027, 2050),
      monatsbeitrag: z.wahl([0, 5, 10, 50, 150, z.zahl(0, 1140)]),
    }))
    e.avd.dynamik = z.wahl([0, z.zahl(0, 5)])
    e.avd.zahlweise = z.wahl(['monatlich', 'jaehrlich'] as const)
    e.avd.vertraege = z.wahl([1, 2] as const)
    e.avd.startkapital = z.wahl([0, 0, z.zahl(0, 50_000)])
    e.avd.berufseinsteigerbonus = z.ja(0.8)
    e.avd.foerderberechtigt = z.ja(0.85)
    e.avd.kosten = {
      modus: z.wahl(['effektiv', 'einzeln'] as const),
      effektivkosten: z.zahl(0, 1.5),
      ter: z.zahl(0, 1),
      depotkosten: z.zahl(0, 1),
      fixkostenJahr: z.wahl([0, z.zahl(0, 60)]),
      ausgabeaufschlag: z.wahl([0, z.zahl(0, 5)]),
      abschlusskostenEuro: z.wahl([0, z.zahl(0, 3000)]),
    }
    e.etf = {
      ter: z.zahl(0, 0.8),
      ausfuehrungEuro: z.wahl([0, 1.5]),
      ausfuehrungProzent: z.wahl([0, z.zahl(0, 2)]),
      depotgebuehrJahr: z.wahl([0, z.zahl(0, 50)]),
      verkaufskostenProzent: z.wahl([0, z.zahl(0, 1)]),
      teilfreistellung: z.wahl([30, 15, 0] as const),
      basiszins: z.zahl(0, 4),
      sparerPauschbetrag: z.wahl([0, 1000, 2000, z.zahl(0, 2000)]),
      guenstigerpruefung: z.ja(),
    }
    e.auszahlung.teilkapitalProzent = z.wahl([0, 0, z.zahl(0, 30)])
    e.auszahlung.modell = z.wahl(['konstant', 'auszahlplan'] as const)
    e.auszahlung.auszahlplan = {
      quote: z.zahl(80, 100),
      neufestsetzungJahre: z.wahl([1, 2, 3] as const),
      ertraegeGesondert: z.ja(),
    }
    e.auszahlung.etfModell = z.wahl(['wieAvd', 'konstant'] as const)
    e.auszahlung.ruhestand = {
      phasen: Array.from({ length: z.ganz(1, 2) }, () => ({ abAlter: z.ganz(60, 90), zve: z.wahl([0, z.zahl(0, 60_000)]) })),
      inHeutigerKaufkraft: z.ja(),
      kirchensteuer: z.wahl([0, 8, 9] as const),
      veranlagung: z.wahl(['einzeln', 'zusammen'] as const),
    }
    e.annahmen = {
      renditeAnspar: z.zahl(-2, 10),
      renditeAuszahlung: z.zahl(-2, 8),
      etfRenditeAbweichend: z.wahl([null, z.zahl(-2, 10)]),
      inflation: z.zahl(0, 5),
      basisjahr: z.wahl([2026, 2027]),
      foerderbetraegeDynamik: z.wahl([0, z.zahl(0, 3)]),
    }
    e.ffKompatibel = z.ja(0.2)
  })
  return EingabeSchema.parse(e)
}

const N = 60
const faelle = Array.from({ length: N }, (_, i) => [i + 1, zufallsEingabe(1000 + i)] as const)

function pruefe(e: Eingabe, r: Ergebnis): void {
  expect(alleZahlenEndlich(r)).toEqual([])
  const eps = 1e-6
  for (const z of r.anspar) {
    expect(z.avdKapital).toBeGreaterThanOrEqual(-eps)
    expect(z.avdKapitalGefoerdert).toBeGreaterThanOrEqual(-eps)
    expect(z.avdKapitalUngefoerdert).toBeGreaterThanOrEqual(-eps)
    expect(z.etfKapital).toBeGreaterThanOrEqual(-eps)
    expect(z.avdKapital).toBeCloseTo(z.avdKapitalGefoerdert + z.avdKapitalUngefoerdert, 6)
    expect(z.etfSteuer).toBeGreaterThanOrEqual(0)
    expect(z.steuerersparnis).toBeGreaterThanOrEqual(0)
  }
  for (const z of r.auszahlung) {
    expect(z.avdKapital).toBeGreaterThanOrEqual(-eps)
    expect(z.etfKapital).toBeGreaterThanOrEqual(-eps)
    expect(z.avdSteuer).toBeGreaterThanOrEqual(-eps)
    expect(z.etfSteuer).toBeGreaterThanOrEqual(-eps)
    expect(z.avdNetto).toBeCloseTo(z.avdBrutto - z.avdSteuer, 6)
  }
  // gleiches eigenes Geld in beiden Produkten
  const eigen = summe(r.anspar, (z) => z.eigenbeitrag)
  expect(summe(r.anspar, (z) => z.etfEinzahlung)).toBeCloseTo(eigen, 6)
  expect(r.avd.eigenbeitraege).toBeCloseTo(r.etf.eigenbeitraege, 6)
  if (r.anspar.length > 0) expect(r.avd.eigenbeitraege).toBeCloseTo(eigen, 6)
  // real = nominal / Preisindex
  const infl = e.annahmen.inflation / 100
  for (const z of [...r.anspar, ...r.auszahlung]) {
    expect(z.preisindex).toBeCloseTo((1 + infl) ** (z.jahr - e.annahmen.basisjahr), 12)
  }
  const pi0 = (1 + infl) ** (Number(r.meta.auszahlungsbeginn.slice(0, 4)) - e.annahmen.basisjahr)
  expect(r.avd.kapitalRentenbeginnReal * pi0).toBeCloseTo(r.avd.kapitalRentenbeginn, 6)
  expect(r.etf.kapitalRentenbeginnReal * pi0).toBeCloseTo(r.etf.kapitalRentenbeginn, 6)
  // Kapital am Ende verbraucht, Summen stimmen
  const letzte = r.auszahlung[r.auszahlung.length - 1]!
  expect(Math.abs(letzte.avdKapital)).toBeLessThan(1e-6)
  expect(Math.abs(letzte.etfKapital)).toBeLessThan(1e-6)
  expect(r.avd.summeNetto).toBeCloseTo(summe(r.auszahlung, (z) => z.avdNetto), 4)
  expect(r.etf.summeNetto).toBeCloseTo(summe(r.auszahlung, (z) => z.etfNetto), 4)
  expect(r.meta.auszahlMonate).toBe(summe(r.auszahlung, (z) => z.monate))
}

describe('Invarianten', () => {
  it.each(faelle)('Zufallseingabe %d', (_i, e) => {
    pruefe(e, berechne(e))
  })

  it('Standardeingabe', () => {
    const e = eingabe()
    pruefe(e, berechne(e))
  })

  it.each(faelle.slice(0, 8))('Brücke endet beim eigenen Ergebnis (Zufallseingabe %d)', (_i, e) => {
    const b = ffBruecke(e)
    const r = berechne(e)
    const ff = berechne({ ...e, ffKompatibel: true })
    expect(b[0]!.avdNettoMonat).toBe(ff.avd.nettoMonatErstesJahr)
    expect(b[0]!.etfNettoMonat).toBe(ff.etf.nettoMonatErstesJahr)
    expect(b[b.length - 1]!.avdNettoMonat).toBe(r.avd.nettoMonatErstesJahr)
    expect(b[b.length - 1]!.etfNettoMonat).toBe(r.etf.nettoMonatErstesJahr)
  })
})
