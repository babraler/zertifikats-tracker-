/**
 * Spalten der Jahrestabelle. Geldspalten werden in heutiger Kaufkraft durch den
 * Preisindex des Jahres geteilt; Quoten, Indizes und Zähler bleiben, wie sie sind.
 */
import type { Ergebnis, JahrAnspar, JahrAuszahlung } from '../../model/ergebnis'
import type { Wertart } from '../charts/daten'
import { euro, prozent, zahl } from '../format'

export type SpaltenArt = 'jahr' | 'ganz' | 'geld' | 'prozent' | 'index'

export interface Spalte<Z> {
  id: string
  titel: string
  art: SpaltenArt
  /** Auch in der einfachen Ansicht sichtbar. */
  einfach?: boolean
  /** Bezug für Kopfzeilen-Gruppen und Farbmarken. */
  gruppe?: 'avd' | 'etf'
  wert: (z: Z, i: number, e: Ergebnis) => number | null
}

export const ANSPAR_SPALTEN: readonly Spalte<JahrAnspar>[] = [
  { id: 'jahr', titel: 'Jahr', art: 'jahr', einfach: true, wert: (z) => z.jahr },
  { id: 'alter', titel: 'Alter', art: 'ganz', einfach: true, wert: (z) => z.alter },
  { id: 'monate', titel: 'Beitragsmonate', art: 'ganz', wert: (z) => z.monate },
  { id: 'brutto', titel: 'Brutto', art: 'geld', wert: (z) => z.brutto },
  { id: 'zve', titel: 'zvE', art: 'geld', wert: (z) => z.zve },
  { id: 'grenzsteuersatz', titel: 'Grenzsteuersatz', art: 'prozent', wert: (z) => z.grenzsteuersatz },
  { id: 'kinder', titel: 'Kinder mit Zulage', art: 'ganz', wert: (z) => z.kinderMitZulage },
  { id: 'eigenbeitrag', titel: 'Eigenes Geld', art: 'geld', einfach: true, wert: (z) => z.eigenbeitrag },
  { id: 'reinvestiert', titel: 'Erstattung eingezahlt', art: 'geld', gruppe: 'avd', wert: (z) => z.reinvestiert },
  { id: 'gefoerdert', titel: 'Geförderter Beitrag', art: 'geld', gruppe: 'avd', wert: (z) => z.gefoerderterBeitrag },
  { id: 'grundzulage', titel: 'Grundzulage', art: 'geld', gruppe: 'avd', wert: (z) => z.zulagen.grund },
  { id: 'bonus', titel: 'Bonus', art: 'geld', gruppe: 'avd', wert: (z) => z.zulagen.bonus },
  { id: 'kinderzulage', titel: 'Kinderzulage', art: 'geld', gruppe: 'avd', wert: (z) => z.zulagen.kinder },
  { id: 'zulagen', titel: 'Zulagen', art: 'geld', gruppe: 'avd', einfach: true, wert: (z) => z.zulagen.summe },
  { id: 'steuerersparnis', titel: 'Steuerersparnis', art: 'geld', gruppe: 'avd', einfach: true, wert: (z) => z.steuerersparnis },
  { id: 'avdKosten', titel: 'AVD-Kosten', art: 'geld', gruppe: 'avd', wert: (z) => z.avdKosten },
  { id: 'avdGefoerdert', titel: 'AVD gefördert', art: 'geld', gruppe: 'avd', wert: (z) => z.avdKapitalGefoerdert },
  { id: 'avdUngefoerdert', titel: 'AVD ungefördert', art: 'geld', gruppe: 'avd', wert: (z) => z.avdKapitalUngefoerdert },
  { id: 'avdKapital', titel: 'AVD-Kapital', art: 'geld', gruppe: 'avd', einfach: true, wert: (z) => z.avdKapital },
  { id: 'etfEinzahlung', titel: 'ETF-Einzahlung', art: 'geld', gruppe: 'etf', wert: (z) => z.etfEinzahlung },
  { id: 'vorabpauschale', titel: 'Vorabpauschale', art: 'geld', gruppe: 'etf', wert: (z) => z.etfVorabpauschale },
  { id: 'etfSteuer', titel: 'ETF-Steuer', art: 'geld', gruppe: 'etf', wert: (z) => z.etfSteuer },
  { id: 'etfKosten', titel: 'ETF-Kosten', art: 'geld', gruppe: 'etf', wert: (z) => z.etfKosten },
  { id: 'etfKapital', titel: 'ETF-Kapital', art: 'geld', gruppe: 'etf', einfach: true, wert: (z) => z.etfKapital },
  { id: 'preisindex', titel: 'Preisindex', art: 'index', wert: (z) => z.preisindex },
]

/** Netto je Monat ohne das einmalige Teilkapital (es steckt im ersten Jahr der Jahressumme). */
function jeMonat(netto: number, monate: number, teilkapital: number): number | null {
  return monate > 0 ? (netto - teilkapital) / monate : null
}

export const AUSZAHL_SPALTEN: readonly Spalte<JahrAuszahlung>[] = [
  { id: 'jahr', titel: 'Jahr', art: 'jahr', einfach: true, wert: (z) => z.jahr },
  { id: 'alter', titel: 'Alter', art: 'ganz', einfach: true, wert: (z) => z.alter },
  { id: 'monate', titel: 'Monate', art: 'ganz', einfach: true, wert: (z) => z.monate },
  { id: 'zveRuhestand', titel: 'zvE im Ruhestand', art: 'geld', wert: (z) => z.zveRuhestand },
  { id: 'avdBrutto', titel: 'AVD brutto', art: 'geld', gruppe: 'avd', wert: (z) => z.avdBrutto },
  { id: 'avdSteuer', titel: 'AVD-Steuer', art: 'geld', gruppe: 'avd', wert: (z) => z.avdSteuer },
  { id: 'avdNetto', titel: 'AVD netto im Jahr', art: 'geld', gruppe: 'avd', wert: (z) => z.avdNetto },
  {
    id: 'avdMonat',
    titel: 'AVD netto je Monat',
    art: 'geld',
    gruppe: 'avd',
    einfach: true,
    wert: (z, i, e) => jeMonat(z.avdNetto, z.monate, i === 0 ? e.avd.teilkapitalNetto : 0),
  },
  { id: 'avdKosten', titel: 'AVD-Kosten', art: 'geld', gruppe: 'avd', wert: (z) => z.avdKosten },
  { id: 'avdKapital', titel: 'AVD-Restkapital', art: 'geld', gruppe: 'avd', einfach: true, wert: (z) => z.avdKapital },
  { id: 'etfBrutto', titel: 'ETF brutto', art: 'geld', gruppe: 'etf', wert: (z) => z.etfBrutto },
  { id: 'etfSteuer', titel: 'ETF-Steuer', art: 'geld', gruppe: 'etf', wert: (z) => z.etfSteuer },
  { id: 'etfNetto', titel: 'ETF netto im Jahr', art: 'geld', gruppe: 'etf', wert: (z) => z.etfNetto },
  {
    id: 'etfMonat',
    titel: 'ETF netto je Monat',
    art: 'geld',
    gruppe: 'etf',
    einfach: true,
    wert: (z, i, e) => jeMonat(z.etfNetto, z.monate, i === 0 ? e.etf.teilkapitalNetto : 0),
  },
  { id: 'etfKosten', titel: 'ETF-Kosten', art: 'geld', gruppe: 'etf', wert: (z) => z.etfKosten },
  { id: 'etfKapital', titel: 'ETF-Restkapital', art: 'geld', gruppe: 'etf', einfach: true, wert: (z) => z.etfKapital },
  { id: 'preisindex', titel: 'Preisindex', art: 'index', wert: (z) => z.preisindex },
]

/** Wert einer Zelle in der gewählten Darstellung (Geld ggf. in heutiger Kaufkraft). */
export function zellwert<Z extends { preisindex: number }>(
  s: Spalte<Z>,
  z: Z,
  i: number,
  e: Ergebnis,
  art: Wertart,
): number | null {
  const v = s.wert(z, i, e)
  if (v === null || !Number.isFinite(v)) return null
  return s.art === 'geld' && art === 'real' && z.preisindex > 0 ? v / z.preisindex : v
}

export function zelltext(art: SpaltenArt, v: number | null): string {
  if (v === null) return '–'
  switch (art) {
    case 'jahr':
      return String(v)
    case 'ganz':
      return zahl(v)
    case 'geld':
      return euro(v)
    case 'prozent':
      return prozent(v, 1)
    case 'index':
      return zahl(v, 3)
  }
}
