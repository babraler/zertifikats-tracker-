/**
 * Einkommensteuer (§ 32a EStG), Solidaritätszuschlag, Kirchensteuer, Abgeltungsteuer.
 *
 * - Tarif 2026 exakt wie im Programmablaufplan (zvE und Steuer auf volle Euro abgerundet), gerechnet in
 *   ganzen Zahlen, damit es keine Rundungsfehler gibt. Identisch mit `germanIncomeTax` von Finanzfluss.
 * - Fortschreibung: ESt_t(x) = f_t · ESt_2026(x / f_t); die Soli-Freigrenze wächst mit f_t.
 * - Splitting: 2 · ESt(zvE / 2), doppelte Soli-Freigrenze.
 * - Kirchensteuer: Satz × ESt (ohne Kinderfreibeträge, ohne Sonderausgabenabzug der KiSt).
 */
import { EST_TARIF_2026 as T, KAPITAL } from '../model/recht'

export interface SteuerMerkmale {
  /** Splittingtarif (Zusammenveranlagung). */
  splitting: boolean
  /** Kirchensteuersatz als Anteil: 0, 0,08 oder 0,09. */
  kist: number
  /** Fortschreibungsfaktor der Tarif-Eckwerte gegenüber 2026 (1 = Tarif 2026). */
  f: number
}

export const MERKMALE_FF: SteuerMerkmale = { splitting: false, kist: 0, f: 1 }

// Ganzzahlige Koeffizienten (Skala 1e10) für die Zonen 2 und 3: ESt = (a·y + b)·y + c mit y = k / 10.000.
const Z2A = Math.round(T.zone2.a * 100)
const Z2B = Math.round(T.zone2.b * 1e6)
const Z3A = Math.round(T.zone3.a * 100)
const Z3B = Math.round(T.zone3.b * 1e6)
const Z3C = Math.round(T.zone3.c * 1e10)
const Z4S = Math.round(T.zone4.satz * 100)
const Z4A = Math.round(T.zone4.abzug * 100)
const Z5S = Math.round(T.zone5.satz * 100)
const Z5A = Math.round(T.zone5.abzug * 100)

/** Einkommensteuer nach dem Grundtarif 2026. */
export function est2026(zve: number): number {
  const x = Math.floor(Math.max(0, zve))
  if (x <= T.grundfreibetrag) return 0
  if (x <= T.zone2Bis) {
    const k = x - T.grundfreibetrag
    return Math.floor((Z2A * k * k + Z2B * k) / 1e10)
  }
  if (x <= T.zone3Bis) {
    const k = x - T.zone2Bis
    return Math.floor((Z3A * k * k + Z3B * k + Z3C) / 1e10)
  }
  if (x <= T.zone4Bis) return Math.floor((Z4S * x - Z4A) / 100)
  return Math.floor((Z5S * x - Z5A) / 100)
}

/** Grenzsteuersatz des Grundtarifs 2026 (Ableitung der Tarifformel, ohne Rundung). */
export function grenzsatz2026(zve: number): number {
  const x = Math.max(0, zve)
  if (x <= T.grundfreibetrag) return 0
  if (x <= T.zone2Bis) return (2 * T.zone2.a * ((x - T.grundfreibetrag) / 1e4) + T.zone2.b) / 1e4
  if (x <= T.zone3Bis) return (2 * T.zone3.a * ((x - T.zone2Bis) / 1e4) + T.zone3.b) / 1e4
  if (x <= T.zone4Bis) return T.zone4.satz
  return T.zone5.satz
}

/** Einkommensteuer mit Fortschreibung und ggf. Splitting. */
export function einkommensteuer(zve: number, m: SteuerMerkmale): number {
  return m.splitting ? 2 * m.f * est2026(zve / (2 * m.f)) : m.f * est2026(zve / m.f)
}

const abrunden2 = (n: number): number => Math.floor(n * 100) / 100

/** Solidaritätszuschlag mit Freigrenze und Milderungszone (auf Cent abgerundet). */
export function soli(est: number, freigrenze: number): number {
  if (est <= freigrenze) return 0
  return Math.min(abrunden2(est * KAPITAL.soliSatz), abrunden2((est - freigrenze) * T.soliMilderung))
}

const soliFreigrenze = (m: SteuerMerkmale): number => T.soliFreigrenze * m.f * (m.splitting ? 2 : 1)

/** Steuer auf das zvE: ESt + Soli + KiSt. */
export function steuer(zve: number, m: SteuerMerkmale): number {
  const est = einkommensteuer(zve, m)
  return est + soli(est, soliFreigrenze(m)) + m.kist * est
}

/** Steuer auf einen zusätzlichen Betrag (Differenzmethode). */
export const mehrsteuer = (betrag: number, zve: number, m: SteuerMerkmale): number =>
  steuer(zve + betrag, m) - steuer(zve, m)

/** Grenzsteuersatz (ESt + Soli + KiSt) als Anteil. */
export function grenzsteuersatz(zve: number, m: SteuerMerkmale): number {
  const basis = m.splitting ? zve / (2 * m.f) : zve / m.f
  const estGrenz = grenzsatz2026(basis)
  const est = einkommensteuer(zve, m)
  const fg = soliFreigrenze(m)
  let soliGrenz = 0
  if (est > fg) soliGrenz = T.soliMilderung * (est - fg) < KAPITAL.soliSatz * est ? T.soliMilderung : KAPITAL.soliSatz
  return estGrenz * (1 + soliGrenz + m.kist)
}

/**
 * Abgeltungsteuersatz inkl. Soli und ggf. KiSt (§ 32d Abs. 1 EStG: die KiSt mindert die Bemessungsgrundlage).
 * Ohne KiSt 26,375 %, mit 8 % 27,82 %, mit 9 % 27,99 %.
 */
export function abgeltungsteuersatz(kist: number): number {
  const s = KAPITAL.abgeltungsteuersatz
  if (kist === 0) return Math.round(s * (1 + KAPITAL.soliSatz) * 1e8) / 1e8
  return (s / (1 + s * kist)) * (1 + KAPITAL.soliSatz + kist)
}

/**
 * Steuer auf steuerpflichtige Kapitalerträge (nach Teilfreistellung und Sparerpauschbetrag):
 * Abgeltungsteuer oder – mit Günstigerprüfung (§ 32d Abs. 6) – der persönliche Steuersatz, wenn niedriger.
 */
export function kapitalertragsteuer(
  steuerpflichtig: number,
  zve: number,
  m: SteuerMerkmale,
  satz: number,
  guenstigerpruefung: boolean,
): number {
  if (steuerpflichtig <= 0) return 0
  const abgeltung = steuerpflichtig * satz
  return guenstigerpruefung ? Math.min(abgeltung, mehrsteuer(steuerpflichtig, zve, m)) : abgeltung
}
