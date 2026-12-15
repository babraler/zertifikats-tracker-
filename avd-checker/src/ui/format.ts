/** Deutsche Zahlen- und Datumsformate für die Oberfläche (Intl, de-DE). */

const MINUS = '−'

const euroGanz = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
const euroCent = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const euroVorzeichen = new Intl.NumberFormat('de-DE', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
  signDisplay: 'exceptZero',
})
const ganz = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 })
const prozentFmt = new Map<number, Intl.NumberFormat>()

/** Echtes Minuszeichen statt Bindestrich (Typografie; Screenreader lesen „minus“). */
function minus(s: string): string {
  return s.replace(/-/g, MINUS)
}

function istZahl(n: number | null | undefined): n is number {
  return typeof n === 'number' && Number.isFinite(n)
}

/** 1.234 € – Geldbeträge ohne Cent (Prognosen über Jahrzehnte haben keine Cent-Genauigkeit). */
export function euro(n: number | null | undefined): string {
  return istZahl(n) ? minus(euroGanz.format(Math.round(n) === 0 ? 0 : n)) : '–'
}

/** 12,34 € – nur für kleine Beträge, bei denen Cent etwas aussagen (z. B. Gebühren). */
export function euroGenau(n: number | null | undefined): string {
  return istZahl(n) ? minus(euroCent.format(n)) : '–'
}

/** +68 € / −24 € */
export function euroMitVorzeichen(n: number | null | undefined): string {
  if (!istZahl(n)) return '–'
  return minus(euroVorzeichen.format(Math.round(n)))
}

/** Unterschied zweier angezeigter Beträge, aus den gerundeten Werten – passt so zu den Zahlen daneben. */
export function euroDifferenz(a: number, b: number): string {
  return euroMitVorzeichen(Math.round(a) - Math.round(b))
}

/** 55.000 */
export function zahl(n: number | null | undefined, nachkomma = 0): string {
  if (!istZahl(n)) return '–'
  if (nachkomma === 0) return minus(ganz.format(n))
  return minus(new Intl.NumberFormat('de-DE', { maximumFractionDigits: nachkomma }).format(n))
}

/** Anteil → Prozent: 0,153 → „15,3 %“. */
export function prozent(anteil: number | null | undefined, nachkomma = 1, vorzeichen = false): string {
  if (!istZahl(anteil)) return '–'
  const schluessel = nachkomma * 10 + (vorzeichen ? 1 : 0)
  let f = prozentFmt.get(schluessel)
  if (!f) {
    f = new Intl.NumberFormat('de-DE', {
      style: 'percent',
      maximumFractionDigits: nachkomma,
      signDisplay: vorzeichen ? 'exceptZero' : 'auto',
    })
    prozentFmt.set(schluessel, f)
  }
  return minus(f.format(anteil))
}

/** Prozentzahl → Text: 6.2 → „6,2 %“ (Eingabe-Konvention: Prozentwerte als Prozentzahl). */
export function prozentZahl(p: number | null | undefined, nachkomma = 2): string {
  return istZahl(p) ? prozent(p / 100, nachkomma) : '–'
}

/** Achsenbeschriftung: volle Zahl mit Tausenderpunkt, ab einer Million „1,2 Mio.“. */
export function achsenZahl(n: number): string {
  if (Math.abs(n) >= 1_000_000) {
    return minus(`${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(n / 1_000_000)} Mio.`)
  }
  return minus(ganz.format(n))
}

const MONATE = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
] as const

export function monatsName(monat1bis12: number): string {
  return MONATE[monat1bis12 - 1] ?? ''
}

export const MONATSNAMEN: readonly string[] = MONATE

/** 'JJJJ-MM' → „Februar 2059“. */
export function monatLang(jjjjMm: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(jjjjMm)
  return m ? `${monatsName(Number(m[2]))} ${m[1]}` : jjjjMm
}

/** 'JJJJ-MM-TT' → „15.01.1992“; 'JJJJ-MM' → „01/2028“. */
export function datumKurz(wert: string): string {
  const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(wert)
  if (t) return `${t[3]}.${t[2]}.${t[1]}`
  const m = /^(\d{4})-(\d{2})$/.exec(wert)
  if (m) return `${m[2]}/${m[1]}`
  return wert
}

/** Heutiges Datum als „15.12.2026“. */
export function heuteText(heute = new Date()): string {
  return new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(heute)
}
