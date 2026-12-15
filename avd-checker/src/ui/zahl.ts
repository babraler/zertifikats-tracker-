/** Zahleneingaben in deutscher Schreibweise lesen und für Eingabefelder formatieren. */

/**
 * Liest „1.234,5“, „1234,5“, „1234.5“ oder „0,4“. Ein Komma ist immer das Dezimalzeichen;
 * Punkte gelten nur dann als Tausendertrenner, wenn sie wie „55.000“ gruppieren.
 * Leere oder ungültige Eingaben ergeben NaN (die Prüfung meldet dann „Bitte eine Zahl eingeben“).
 */
export function leseZahl(text: string): number {
  let s = text.trim().replace(/[\s  €%]/g, '').replace(/−/g, '-')
  if (s === '' || s === '-' || s === '+') return NaN
  if (s.includes(',')) {
    s = s.replace(/\./g, '')
    if (s.indexOf(',') !== s.lastIndexOf(',')) return NaN
    s = s.replace(',', '.')
  } else if (/^[-+]?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '')
  }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN
  return Number(s)
}

export interface FeldFormat {
  /** Höchstens so viele Nachkommastellen anzeigen. */
  nachkomma?: number
  /** Tausenderpunkte (nicht bei Jahreszahlen). */
  gruppieren?: boolean
}

const cache = new Map<string, Intl.NumberFormat>()

export function zahlFuerFeld(n: number, { nachkomma = 2, gruppieren = true }: FeldFormat = {}): string {
  if (!Number.isFinite(n)) return ''
  const k = `${nachkomma}|${gruppieren}`
  let f = cache.get(k)
  if (!f) {
    f = new Intl.NumberFormat('de-DE', { maximumFractionDigits: nachkomma, useGrouping: gruppieren })
    cache.set(k, f)
  }
  return f.format(n)
}
