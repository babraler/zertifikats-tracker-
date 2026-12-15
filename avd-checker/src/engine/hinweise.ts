/**
 * Hinweise zur Eingabe und zum Ergebnis (stabile Codes, fertige deutsche Texte).
 */
import type { Hinweis } from '../model/ergebnis'
import { AUSZAHLUNG, FOERDERUNG, RECHTSSTAND } from '../model/recht'
import { kindergeldZeitraum } from './kinder'
import type { Plan } from './plan'
import { monatIndex, parseDatum, parseMonat } from './zeitachse'

/** Beobachtungen der Simulation, aus denen Hinweise entstehen. */
export interface Diagnose {
  /** Beitragsjahre mit Beitrag, aber unter dem Mindesteigenbeitrag. */
  jahreUnter120: number[]
  /** Beitragsjahre mit mehr als 1.800 € eigenem Beitrag. */
  jahreUeber1800: number[]
  /** Eigenes Geld, das wegen der Einzahlungsgrenze in keines der beiden Produkte floss. */
  nichtAngelegt: number
  /** Steuererstattung, die durch die Anrechnung der Kinderzulage wegfällt. */
  kinderzulageErsetzt: number
  kinderzulageSumme: number
}

export const neueDiagnose = (): Diagnose => ({
  jahreUnter120: [],
  jahreUeber1800: [],
  nichtAngelegt: 0,
  kinderzulageErsetzt: 0,
  kinderzulageSumme: 0,
})

const euro = (x: number): string =>
  `${Math.round(x).toLocaleString('de-DE', { maximumFractionDigits: 0 })} €`

function jahresliste(jahre: number[]): string {
  if (jahre.length <= 3) return jahre.join(', ')
  return `${jahre[0]}–${jahre[jahre.length - 1]} (${jahre.length} Jahre)`
}

export function erstelleHinweise(p: Plan, d: Diagnose): Hinweis[] {
  const e = p.e
  const s = p.s
  const h: Hinweis[] = []
  const info = (code: string, text: string): void => void h.push({ stufe: 'info', code, text })
  const warnung = (code: string, text: string): void => void h.push({ stufe: 'warnung', code, text })

  if (p.auszahlBeginn <= p.startMonat) {
    warnung('keine-ansparphase', 'Der Auszahlungsbeginn liegt nicht nach dem Vertragsbeginn – es gibt keine Ansparphase.')
  }
  if (s.zahlungen && parseMonat(e.person.vertragsbeginn) < monatIndex(FOERDERUNG.abJahr, 1)) {
    warnung(
      'vertragsbeginn-vor-2027',
      'Das Altersvorsorgedepot gibt es erst ab 1.1.2027. Beiträge davor sind nicht gefördert und zählen nur als ungeförderte Einzahlungen.',
    )
  }
  if (e.person.auszahlungAbAlter < AUSZAHLUNG.fruehestensAlter && !e.person.fruehereGesetzlicheRente) {
    warnung(
      'auszahlung-vor-65',
      `Eine Auszahlung vor ${AUSZAHLUNG.fruehestensAlter} ist nur möglich, wenn du vorher eine gesetzliche Altersrente beziehst (frühestens mit ${AUSZAHLUNG.fruehestensAlterMitGesetzlicherRente}).`,
    )
  }
  if (!p.foerderberechtigt) {
    info(
      'nicht-foerderberechtigt',
      'Ohne Förderberechtigung gibt es weder Zulagen noch Sonderausgabenabzug. Alle Beiträge sind ungefördert; im Alter wird nur der Ertrag besteuert.',
    )
  }
  if (d.jahreUnter120.length > 0) {
    warnung(
      'beitrag-unter-120',
      `In ${jahresliste(d.jahreUnter120)} liegt der Jahresbeitrag unter ${euro(FOERDERUNG.mindesteigenbeitrag)}. Dann gibt es keine Zulagen und keinen Sonderausgabenabzug.`,
    )
  }
  if (d.jahreUeber1800.length > 0) {
    info(
      'ueber-1800',
      `Gefördert werden höchstens ${euro(FOERDERUNG.grundzulageStufe2Bis)} im Jahr. Eigene Beiträge darüber (${jahresliste(d.jahreUeber1800)}) sind ungefördert: Im Alter wird nur ihr Ertrag besteuert, ab 62 und nach 12 Jahren Laufzeit zur Hälfte.`,
    )
  }
  if (d.nichtAngelegt > 0.005) {
    warnung(
      'ueber-einzahlungsgrenze',
      `Je Vertrag sind höchstens ${euro(FOERDERUNG.einzahlungsgrenzeJeVertrag)} Einzahlung im Jahr erlaubt. ${euro(d.nichtAngelegt)} eigenes Geld wurden deshalb nicht angelegt – weder im AVD noch im ETF-Vergleich.`,
    )
  }

  // Kinder
  const kinder = e.kinder.liste
  if (s.kinder) {
    const nach18 = kinder.some((k) => {
      if (k.zulageAn !== 'ich') return false
      const z = kindergeldZeitraum(k, e.kinder.kindergeldBisAlter)
      const g = parseDatum(k.geburt)
      return z.bis > monatIndex(g.jahr + 18, g.monat)
    })
    if (nach18) {
      info(
        'kindergeld-nach-18',
        'Kindergeld (und damit Kinderzulage) nach dem 18. Geburtstag gibt es nur während Ausbildung, Studium oder Übergangszeiten, längstens bis 25.',
      )
    }
  }
  if (kinder.some((k) => k.zulageAn === 'anderer')) {
    info(
      'zulage-anderer-elternteil',
      'Für Kinder, deren Kinderzulage der andere Elternteil erhält, ist hier keine Kinderzulage gerechnet.',
    )
  }
  if (d.kinderzulageErsetzt > 0.5) {
    info(
      'kinderzulage-ersetzt-steuerersparnis',
      `Die Kinderzulage wird bei der Günstigerprüfung angerechnet. Ein Teil davon ersetzt nur die Steuerersparnis, die du sonst bekämst: insgesamt ${euro(d.kinderzulageErsetzt)} von ${euro(d.kinderzulageSumme)} Kinderzulage.`,
    )
  }

  if (s.steuermerkmale && e.einkommen.veranlagung === 'zusammen' && e.einkommen.phasen.some((x) => x.art === 'brutto')) {
    warnung(
      'brutto-zusammen',
      'Bei Zusammenveranlagung wird aus dem Brutto nur dein eigenes zvE geschätzt. Gib besser das gemeinsame zvE ein.',
    )
  }

  info('rechtsstand-offen', `${RECHTSSTAND}. Einzelheiten (z. B. Kosten der Anbieter, Basiszins) stehen noch nicht fest.`)
  return h
}
