/** Gemeinsame Hilfen für die Tests des Rechenkerns. */
import { type Eingabe, type Kind, standardEingabe } from '../../src/model/eingabe'
import type { Ergebnis } from '../../src/model/ergebnis'

export const HEUTE = new Date('2026-12-15')

/** Tiefe Kopie der Standardeingabe, optional verändert. */
export function eingabe(aendern?: (e: Eingabe) => void): Eingabe {
  const e = structuredClone(standardEingabe(HEUTE))
  aendern?.(e)
  return e
}

let kindNr = 0
export function kind(geburt: string, teil: Partial<Kind> = {}): Kind {
  kindNr++
  return { id: `k${kindNr}`, name: `Kind ${kindNr}`, geburt, kindergeldBis: { art: 'standard' }, zulageAn: 'ich', ...teil }
}

/** Ein Fall für den Vergleich mit dem Finanzfluss-Rechner (Eingaben in FF-Begriffen). */
export interface FFFall {
  name: string
  /** FF-Alter = vollendetes Alter am 1.1.2027. */
  alter: number
  rente: number
  bis: number
  zve: number
  zveRente: number
  monatsbeitrag: number
  /** Marktrendite vor Fondskosten (%), FF bekommt rendite − ter. */
  rendite: number
  ter: number
  /** AVD-Effektivkosten (%), FF bekommt kosten − ter. */
  kosten: number
  spb: number
  basiszins: number
  teilkapital: number
  renditeAuszahlung: number
  kinder: number[]
  verwendung: 'avd' | 'konsum'
  startkapital: number
  bonus: boolean
}

export const FF_START: FFFall = {
  name: 'Startwerte des FF-Rechners',
  alter: 35,
  rente: 67,
  bis: 85,
  zve: 50_000,
  zveRente: 20_000,
  monatsbeitrag: 150,
  rendite: 6.2,
  ter: 0.2,
  kosten: 0.4,
  spb: 1000,
  basiszins: 0,
  teilkapital: 0,
  renditeAuszahlung: 3.2,
  kinder: [],
  verwendung: 'avd',
  startkapital: 0,
  bonus: true,
}

/** Eingabe im FF-kompatiblen Modus für einen FF-Fall. */
export function ffEingabe(f: FFFall): Eingabe {
  return eingabe((e) => {
    e.person.geburtsdatum = `${2027 - f.alter - 1}-06-15`
    e.person.vertragsbeginn = '2027-01'
    e.person.auszahlungAbAlter = f.rente
    e.person.auszahlplanBisAlter = f.bis
    e.einkommen.phasen = [{ abJahr: 2027, art: 'zve', betrag: f.zve, steigerung: 0 }]
    e.einkommen.steuerersparnisVerwendung = f.verwendung
    e.kinder.liste = f.kinder.map((j) => kind(`${j}-03-10`))
    e.avd.beitragsphasen = [{ abJahr: 2027, monatsbeitrag: f.monatsbeitrag }]
    e.avd.startkapital = f.startkapital
    e.avd.berufseinsteigerbonus = f.bonus
    e.avd.kosten.modus = 'effektiv'
    e.avd.kosten.effektivkosten = f.kosten
    e.etf.ter = f.ter
    e.etf.sparerPauschbetrag = f.spb
    e.etf.basiszins = f.basiszins
    e.auszahlung.teilkapitalProzent = f.teilkapital
    e.auszahlung.ruhestand.phasen = [{ abAlter: f.rente, zve: f.zveRente }]
    e.auszahlung.ruhestand.inHeutigerKaufkraft = false
    e.annahmen.renditeAnspar = f.rendite
    e.annahmen.renditeAuszahlung = f.renditeAuszahlung
    e.ffKompatibel = true
  })
}

/** Eingabe für die Rechner von Finanzfluss (Prozentwerte als Prozentzahl). */
export function ffInput(f: FFFall) {
  return {
    age: f.alter,
    retirementAge: f.rente,
    zveSavingsPhase: f.zve,
    zveRetirement: f.zveRente,
    savingsRate: f.monatsbeitrag * 12,
    etfReturnRate: f.rendite - f.ter,
    avDepotCosts: Math.max(0, f.kosten - f.ter),
    exemptionOrder: f.spb,
    taxSavingsMode: f.verwendung === 'avd' ? ('avDepot' as const) : ('consume' as const),
    baseRate: f.basiszins,
    oneTimePayout: f.teilkapital,
    payoutReturnRate: f.renditeAuszahlung - f.ter,
    payoutUntilAge: f.bis,
    childBirthYears: f.kinder,
    currentYear: 2027,
  }
}

/** "163.602€" / "512,25€" → Zahl. */
export const euroParsen = (s: string): number => Number(s.replace(/[€\s]/g, '').replace(/\./g, '').replace(',', '.'))

/** Prüft rekursiv, dass alle Zahlen im Ergebnis endlich sind. */
export function alleZahlenEndlich(x: unknown, pfad = 'ergebnis'): string[] {
  if (typeof x === 'number') return Number.isFinite(x) ? [] : [pfad]
  if (Array.isArray(x)) return x.flatMap((v, i) => alleZahlenEndlich(v, `${pfad}[${i}]`))
  if (x && typeof x === 'object') return Object.entries(x).flatMap(([k, v]) => alleZahlenEndlich(v, `${pfad}.${k}`))
  return []
}

export const summe = <T>(xs: readonly T[], f: (x: T) => number): number => xs.reduce((s, x) => s + f(x), 0)

export const ersteZeile = (r: Ergebnis) => r.auszahlung[0]!
export const letzteZeile = (r: Ergebnis) => r.auszahlung[r.auszahlung.length - 1]!
