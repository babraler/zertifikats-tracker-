/**
 * Prüft den Entwurf mit dem Eingabeschema und liefert Fehler je Feldpfad.
 * Gerechnet wird nur mit einer gültigen Eingabe.
 */
import { EingabeSchema, type Eingabe } from '../../model/eingabe'
import { zahl } from '../format'

export interface Fehler {
  code: string
  min?: number
  max?: number
  inklusive?: boolean
  /** 'int' oder 'number' bei invalid_type. */
  erwartet?: string
  /** 'number' | 'string' | 'array' … bei too_small / too_big. */
  art?: string
  /** 'datum' | 'monat' bei Formatfehlern. */
  format?: 'datum' | 'monat'
  /** Fertiger Text (Regeln der Oberfläche). */
  text?: string
}

export type FehlerListe = ReadonlyMap<string, Fehler>

export interface Pruefung {
  /** Die geprüfte Eingabe – oder null, solange etwas ungültig ist. */
  gueltig: Eingabe | null
  fehler: FehlerListe
}

export function pfadSchluessel(pfad: readonly PropertyKey[]): string {
  return pfad.map(String).join('.')
}

interface IssueLike {
  code: string
  path: readonly PropertyKey[]
  minimum?: number | bigint
  maximum?: number | bigint
  inclusive?: boolean
  expected?: string
  origin?: string
  pattern?: string
  errors?: readonly (readonly IssueLike[])[]
}

const MONAT_MUSTER = '^\\d{4}-(0[1-9]|1[0-2])$'

function formatAus(pattern: string | undefined): 'datum' | 'monat' | undefined {
  if (!pattern) return undefined
  return pattern.includes(MONAT_MUSTER) ? 'monat' : 'datum'
}

function ausIssue(i: IssueLike): Fehler {
  switch (i.code) {
    case 'too_small':
    case 'too_big':
      return {
        code: i.code,
        art: i.origin,
        min: i.minimum === undefined ? undefined : Number(i.minimum),
        max: i.maximum === undefined ? undefined : Number(i.maximum),
        inklusive: i.inclusive,
      }
    case 'invalid_type':
      return { code: i.code, erwartet: i.expected }
    case 'invalid_format':
      return { code: i.code, format: formatAus(i.pattern) }
    case 'invalid_union': {
      const formatFehler = i.errors?.flat().some((e) => e.code === 'invalid_format')
      return formatFehler ? { code: 'invalid_format', format: 'datum' } : { code: 'invalid_value' }
    }
    default:
      return { code: i.code }
  }
}

/** Deutscher Fehlertext für ein Feld; `einheit` wird an Grenzwerte angehängt („Höchstens 3 %“). */
export function meldung(f: Fehler, einheit = '', nachkomma = 2): string {
  if (f.text) return f.text
  const mitEinheit = (n: number | undefined) => `${zahl(n, nachkomma)}${einheit ? ` ${einheit}` : ''}`
  switch (f.code) {
    case 'invalid_type':
      return f.erwartet === 'int' ? 'Bitte eine ganze Zahl eingeben.' : 'Bitte eine Zahl eingeben.'
    case 'too_small':
      if (f.art === 'string') return 'Bitte ausfüllen.'
      if (f.art === 'array') return `Mindestens ${f.min} Eintrag nötig.`
      return f.inklusive === false ? `Muss größer als ${mitEinheit(f.min)} sein.` : `Mindestens ${mitEinheit(f.min)}.`
    case 'too_big':
      if (f.art === 'string') return `Höchstens ${f.max} Zeichen.`
      if (f.art === 'array') return `Höchstens ${f.max} Einträge.`
      return f.inklusive === false ? `Muss kleiner als ${mitEinheit(f.max)} sein.` : `Höchstens ${mitEinheit(f.max)}.`
    case 'invalid_format':
      return f.format === 'monat' ? 'Bitte Monat und Jahr angeben.' : 'Bitte ein vollständiges Datum eingeben.'
    case 'invalid_value':
      return 'Bitte eine der Möglichkeiten wählen.'
    default:
      return 'Diese Eingabe ist ungültig.'
  }
}

/** Phasen gelten „bis zum Beginn der nächsten Phase“ – sie müssen also aufsteigend sortiert sein. */
function aufsteigend<T>(
  liste: readonly T[],
  wert: (t: T) => number,
  basis: string,
  feld: string,
  text: string,
  fehler: Map<string, Fehler>,
) {
  for (let i = 1; i < liste.length; i++) {
    const vorher = wert(liste[i - 1])
    const jetzt = wert(liste[i])
    if (Number.isFinite(vorher) && Number.isFinite(jetzt) && jetzt <= vorher) {
      const k = `${basis}.${i}.${feld}`
      if (!fehler.has(k)) fehler.set(k, { code: 'reihenfolge', text })
    }
  }
}

export function pruefe(entwurf: Eingabe): Pruefung {
  const fehler = new Map<string, Fehler>()
  const r = EingabeSchema.safeParse(entwurf)
  if (!r.success) {
    for (const issue of r.error.issues as readonly IssueLike[]) {
      const k = pfadSchluessel(issue.path)
      if (!fehler.has(k)) fehler.set(k, ausIssue(issue))
    }
  }
  const jahrText = 'Muss nach dem Startjahr der vorherigen Phase liegen.'
  aufsteigend(entwurf.einkommen.phasen, (p) => p.abJahr, 'einkommen.phasen', 'abJahr', jahrText, fehler)
  aufsteigend(entwurf.avd.beitragsphasen, (p) => p.abJahr, 'avd.beitragsphasen', 'abJahr', jahrText, fehler)
  aufsteigend(
    entwurf.auszahlung.ruhestand.phasen,
    (p) => p.abAlter,
    'auszahlung.ruhestand.phasen',
    'abAlter',
    'Muss höher sein als das Alter der vorherigen Phase.',
    fehler,
  )
  return { gueltig: r.success && fehler.size === 0 ? r.data : null, fehler }
}
