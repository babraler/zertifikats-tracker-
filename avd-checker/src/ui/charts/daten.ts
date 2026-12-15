/**
 * Aufbereitung der Ergebnisreihen für die Diagramme.
 * Zeit läuft als Kommazahl in Jahren: 2027,0 = 1. Januar 2027, 2027,5 = 1. Juli 2027.
 * Realwerte = Nominalwert ÷ Preisindex des jeweiligen Jahres.
 */
import type { Ergebnis, JahrAnspar, JahrAuszahlung } from '../../model/ergebnis'

export type Wertart = 'real' | 'nominal'

/** 'JJJJ-MM' → Beginn dieses Monats als Zeitpunkt. */
export function monatZuX(jjjjMm: string): number {
  const m = /^(\d{4})-(\d{2})$/.exec(jjjjMm)
  return m ? Number(m[1]) + (Number(m[2]) - 1) / 12 : NaN
}

/** 'JJJJ-MM-TT' → Zeitpunkt der Geburt. */
export function geburtZuX(datum: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datum)
  return m ? Number(m[1]) + (Number(m[2]) - 1) / 12 + (Number(m[3]) - 1) / 365.25 : NaN
}

export interface Zeitachse {
  geburt: number
  start: number
  auszahlung: number
  /** Ende des letzten Auszahlungsmonats. */
  ende: number
  alterBeiAuszahlung: number
}

export function zeitachse(e: Ergebnis, geburtsdatum: string): Zeitachse {
  const geburt = geburtZuX(geburtsdatum)
  const auszahlung = monatZuX(e.meta.auszahlungsbeginn)
  return {
    geburt,
    start: monatZuX(e.meta.beginn),
    auszahlung,
    ende: monatZuX(e.meta.auszahlungsende) + 1 / 12,
    alterBeiAuszahlung: Math.floor(auszahlung - geburt + 1e-6),
  }
}

export function alterBei(t: Zeitachse, x: number): number {
  return Math.floor(x - t.geburt + 1e-6)
}

/** Achsenmarken an runden Geburtstagen (alle 5 oder 10 Jahre), zweizeilig: Alter und Jahr. */
export function alterTicks(t: Zeitachse, von: number, bis: number, breitePx: number): { x: number; oben: string; unten: string }[] {
  const jahre = bis - von
  const platz = breitePx / Math.max(1, jahre)
  const schritt = platz * 5 >= 44 ? 5 : 10
  const ticks: { x: number; oben: string; unten: string }[] = []
  const erstes = Math.ceil((von - t.geburt) / schritt) * schritt
  for (let a = erstes; t.geburt + a <= bis + 1e-6; a += schritt) {
    const x = t.geburt + a
    if (x < von - 1e-6) continue
    ticks.push({ x, oben: String(a), unten: String(Math.floor(x + 1e-6)) })
  }
  return ticks
}

function teile(wert: number, preisindex: number, art: Wertart): number {
  return art === 'real' && preisindex > 0 ? wert / preisindex : wert
}

// ---------------------------------------------------------------- Kapital

export interface KapitalPunkt {
  x: number
  /** Stand zum Ende dieses Kalenderjahres (bzw. zu Auszahlungsbeginn). */
  jahr: number
  alter: number
  avd: number
  etf: number
  /** Summe des eigenen Geldes bis hierher (nur Ansparphase, sonst null). */
  eigen: number | null
  art: 'start' | 'anspar' | 'beginn' | 'auszahlung'
}

export function kapitalVerlauf(e: Ergebnis, t: Zeitachse, art: Wertart): KapitalPunkt[] {
  const punkte: KapitalPunkt[] = []
  let eigen = 0
  const erste = e.anspar[0]
  if (erste) {
    punkte.push({ x: t.start, jahr: erste.jahr, alter: alterBei(t, t.start), avd: 0, etf: 0, eigen: 0, art: 'start' })
  }
  for (const z of e.anspar) {
    eigen += teile(z.eigenbeitrag, z.preisindex, art)
    const x = Math.min(z.jahr + 1, t.auszahlung)
    if (x >= t.auszahlung - 1e-6) continue // Stand zu Auszahlungsbeginn folgt aus den Kennzahlen
    punkte.push({
      x,
      jahr: z.jahr,
      alter: z.alter,
      avd: teile(z.avdKapital, z.preisindex, art),
      etf: teile(z.etfKapital, z.preisindex, art),
      eigen,
      art: 'anspar',
    })
  }
  const real = art === 'real'
  punkte.push({
    x: t.auszahlung,
    jahr: Math.floor(t.auszahlung + 1e-6),
    alter: t.alterBeiAuszahlung,
    avd: real ? e.avd.kapitalRentenbeginnReal : e.avd.kapitalRentenbeginn,
    etf: real ? e.etf.kapitalRentenbeginnReal : e.etf.kapitalRentenbeginn,
    eigen,
    art: 'beginn',
  })
  for (const z of e.auszahlung) {
    const x = Math.min(z.jahr + 1, t.ende)
    if (x <= t.auszahlung + 1e-6) continue
    punkte.push({
      x,
      jahr: z.jahr,
      alter: z.alter,
      avd: teile(z.avdKapital, z.preisindex, art),
      etf: teile(z.etfKapital, z.preisindex, art),
      eigen: null,
      art: 'auszahlung',
    })
  }
  return punkte
}

// ---------------------------------------------------------------- Auszahlung je Monat

export interface RatenJahr {
  jahr: number
  alter: number
  x0: number
  x1: number
  monate: number
  avd: number
  etf: number
  /** Teilkapital (netto), das in diesem Jahr zusätzlich ausgezahlt wurde. */
  avdTeilkapital: number
  etfTeilkapital: number
}

/** Netto je Monat und Kalenderjahr, ohne das einmalige Teilkapital (das steckt in den Jahreszeilen des ersten Jahres). */
export function ratenVerlauf(e: Ergebnis, t: Zeitachse, art: Wertart): RatenJahr[] {
  const zeilen = e.auszahlung.filter((z) => z.monate > 0)
  return zeilen.map((z: JahrAuszahlung, i) => {
    const tkAvd = i === 0 ? e.avd.teilkapitalNetto : 0
    const tkEtf = i === 0 ? e.etf.teilkapitalNetto : 0
    return {
      jahr: z.jahr,
      alter: z.alter,
      x0: Math.max(z.jahr, t.auszahlung),
      x1: Math.min(z.jahr + 1, t.ende),
      monate: z.monate,
      avd: teile((z.avdNetto - tkAvd) / z.monate, z.preisindex, art),
      etf: teile((z.etfNetto - tkEtf) / z.monate, z.preisindex, art),
      avdTeilkapital: teile(tkAvd, z.preisindex, art),
      etfTeilkapital: teile(tkEtf, z.preisindex, art),
    }
  })
}

// ---------------------------------------------------------------- Förderung

export interface FoerderJahr {
  jahr: number
  alter: number
  grund: number
  bonus: number
  kinder: number
  steuer: number
  summe: number
  eigen: number
}

export const FOERDER_TEILE = [
  { schluessel: 'grund', name: 'Grundzulage', klasse: 'serie--grund' },
  { schluessel: 'bonus', name: 'Berufseinsteigerbonus', klasse: 'serie--bonus' },
  { schluessel: 'kinder', name: 'Kinderzulage', klasse: 'serie--kinder' },
  { schluessel: 'steuer', name: 'Steuerersparnis', klasse: 'serie--steuer' },
] as const

export type FoerderTeil = (typeof FOERDER_TEILE)[number]['schluessel']

export function foerderVerlauf(e: Ergebnis, art: Wertart): FoerderJahr[] {
  return e.anspar
    .filter((z: JahrAnspar) => z.monate > 0 || z.zulagen.summe > 0 || z.steuerersparnis > 0)
    .map((z) => {
      const grund = teile(z.zulagen.grund, z.preisindex, art)
      const bonus = teile(z.zulagen.bonus, z.preisindex, art)
      const kinder = teile(z.zulagen.kinder, z.preisindex, art)
      const steuer = teile(Math.max(0, z.steuerersparnis), z.preisindex, art)
      return {
        jahr: z.jahr,
        alter: z.alter,
        grund,
        bonus,
        kinder,
        steuer,
        summe: grund + bonus + kinder + steuer,
        eigen: teile(z.eigenbeitrag, z.preisindex, art),
      }
    })
}

/** Welche Förderteile kommen überhaupt vor? (Leere Teile bekommen keinen Legendeneintrag.) */
export function vorhandeneTeile(jahre: readonly FoerderJahr[]): FoerderTeil[] {
  return FOERDER_TEILE.map((t) => t.schluessel).filter((s) => jahre.some((j) => j[s] > 0.005))
}
