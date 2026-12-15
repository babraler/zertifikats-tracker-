/**
 * Formularabschnitte: welcher Abschnitt welches Feld zeigt, was nur im Expertenmodus
 * sichtbar ist und welche verborgenen Einstellungen vom Standard abweichen.
 */
import type { Eingabe } from '../../model/eingabe'

export type SektionId =
  | 'person'
  | 'einkommen'
  | 'kinder'
  | 'beitraege'
  | 'kosten'
  | 'etf'
  | 'auszahlung'
  | 'annahmen'
  | 'experte'

export const SEKTIONEN: readonly { id: SektionId; titel: string }[] = [
  { id: 'person', titel: 'Person & Zeitrahmen' },
  { id: 'einkommen', titel: 'Einkommen & Steuern' },
  { id: 'kinder', titel: 'Kinder' },
  { id: 'beitraege', titel: 'AVD-Beiträge' },
  { id: 'kosten', titel: 'Kosten AVD' },
  { id: 'etf', titel: 'ETF-Vergleich' },
  { id: 'auszahlung', titel: 'Auszahlung' },
  { id: 'annahmen', titel: 'Annahmen' },
  { id: 'experte', titel: 'Experte' },
]

/** Felder, die schon der einfache Modus zeigt (Pfadschlüssel wie in der Fehlerliste). */
const EINFACH = new Set([
  'person.geburtsdatum',
  'person.auszahlungAbAlter',
  'einkommen.phasen.0.betrag',
  'einkommen.phasen.0.steigerung',
  'einkommen.kirchensteuer',
  'avd.beitragsphasen.0.monatsbeitrag',
  'avd.kosten.effektivkosten',
  'etf.ter',
  'etf.ausfuehrungEuro',
  'etf.depotgebuehrJahr',
  'auszahlung.modell',
  'auszahlung.ruhestand.phasen.0.zve',
  'annahmen.renditeAnspar',
  'annahmen.inflation',
])

export interface FeldOrt {
  sektion: SektionId | null
  experte: boolean
}

/** Wo steht das Feld mit diesem Pfad? (null = Profilname, im Profilbereich) */
export function feldOrt(schluessel: string): FeldOrt {
  const experte = !EINFACH.has(schluessel) && !schluessel.startsWith('kinder.')
  const [kopf, zweit] = schluessel.split('.')
  let sektion: SektionId | null
  switch (kopf) {
    case 'person':
      sektion = 'person'
      break
    case 'einkommen':
      sektion = 'einkommen'
      break
    case 'kinder':
      sektion = 'kinder'
      break
    case 'avd':
      sektion = zweit === 'kosten' ? 'kosten' : 'beitraege'
      break
    case 'etf':
      sektion = 'etf'
      break
    case 'auszahlung':
      sektion = 'auszahlung'
      break
    case 'annahmen':
      sektion = 'annahmen'
      break
    case 'darstellung':
    case 'ffKompatibel':
      sektion = 'experte'
      break
    default:
      sektion = null
  }
  return { sektion, experte }
}

/** Element-ID eines Eingabefelds aus seinem Pfadschlüssel. */
export function feldId(schluessel: string): string {
  return `feld-${schluessel.replace(/[^a-zA-Z0-9]+/g, '-')}`
}

/** Titel, Wert und optional: nur prüfen, wenn die Einstellung überhaupt wirkt. */
type Einstellung = readonly [titel: string, wert: (e: Eingabe) => unknown, wirkt?: (e: Eingabe) => boolean]

const p0 = <T,>(liste: readonly T[]) => liste[0]

/** Einstellungen, die der einfache Modus nicht zeigt – je Abschnitt. */
const VERBORGEN: Record<SektionId, readonly Einstellung[]> = {
  person: [
    ['Vertragsbeginn', (e) => e.person.vertragsbeginn],
    ['frühere gesetzliche Rente', (e) => e.person.fruehereGesetzlicheRente],
    ['Ende des Auszahlplans', (e) => e.person.auszahlplanBisAlter],
  ],
  einkommen: [
    ['weitere Einkommensphasen', (e) => e.einkommen.phasen.length > 1],
    ['Eingabe als zvE', (e) => p0(e.einkommen.phasen)?.art],
    ['weitere Abzüge', (e) => e.einkommen.weitereAbzuege],
    ['Veranlagung', (e) => e.einkommen.veranlagung],
    [
      'Tarif-Fortschreibung',
      (e) => [e.einkommen.tarifFortschreibung, e.einkommen.tarifFortschreibung === 'eigene' ? e.einkommen.tarifFortschreibungProzent : 0],
    ],
    ['Zeitpunkt der Erstattung', (e) => e.einkommen.erstattung],
    ['Verwendung der Steuerersparnis', (e) => e.einkommen.steuerersparnisVerwendung],
  ],
  kinder: [],
  beitraege: [
    ['weitere Beitragsphasen', (e) => e.avd.beitragsphasen.length > 1],
    ['Dynamik', (e) => e.avd.dynamik],
    ['Zahlweise', (e) => e.avd.zahlweise],
    ['Anzahl Verträge', (e) => e.avd.vertraege],
    ['Startkapital', (e) => e.avd.startkapital],
    ['Berufseinsteigerbonus', (e) => e.avd.berufseinsteigerbonus],
    ['Förderberechtigung', (e) => e.avd.foerderberechtigt],
  ],
  kosten: [
    [
      'Einzelkosten',
      (e) => {
        const k = e.avd.kosten
        return k.modus === 'einzeln' ? [k.ter, k.depotkosten, k.fixkostenJahr, k.ausgabeaufschlag, k.abschlusskostenEuro] : 'effektiv'
      },
    ],
  ],
  etf: [
    ['Ausführungsgebühr in %', (e) => e.etf.ausfuehrungProzent],
    ['Verkaufskosten', (e) => e.etf.verkaufskostenProzent],
    ['Teilfreistellung', (e) => e.etf.teilfreistellung],
    ['Basiszins', (e) => e.etf.basiszins],
    ['Sparerpauschbetrag', (e) => e.etf.sparerPauschbetrag],
    ['Günstigerprüfung', (e) => e.etf.guenstigerpruefung],
  ],
  auszahlung: [
    ['Teilkapital', (e) => e.auszahlung.teilkapitalProzent],
    ['Details des Auszahlplans', (e) => e.auszahlung.auszahlplan, (e) => e.auszahlung.modell === 'auszahlplan'],
    ['ETF-Entnahme', (e) => e.auszahlung.etfModell],
    ['weitere Ruhestandsphasen', (e) => e.auszahlung.ruhestand.phasen.length > 1],
    ['zvE nominal statt in heutiger Kaufkraft', (e) => e.auszahlung.ruhestand.inHeutigerKaufkraft],
    ['Kirchensteuer im Ruhestand', (e) => e.auszahlung.ruhestand.kirchensteuer === e.einkommen.kirchensteuer],
    ['Veranlagung im Ruhestand', (e) => e.auszahlung.ruhestand.veranlagung],
  ],
  annahmen: [
    ['Rendite in der Auszahlphase', (e) => e.annahmen.renditeAuszahlung],
    ['eigene ETF-Rendite', (e) => e.annahmen.etfRenditeAbweichend],
    ['Basisjahr', (e) => e.annahmen.basisjahr],
    ['Dynamik der Förderbeträge', (e) => e.annahmen.foerderbetraegeDynamik],
  ],
  experte: [['Finanzfluss-kompatibler Modus', (e) => e.ffKompatibel]],
}

/** Titel der im einfachen Modus verborgenen Einstellungen, die vom Standard abweichen. */
export function verborgeneAbweichungen(sektion: SektionId, e: Eingabe, standard: Eingabe): string[] {
  const out: string[] = []
  for (const [titel, wert, wirkt] of VERBORGEN[sektion]) {
    if (wirkt && !wirkt(e)) continue
    let a: string
    let b: string
    try {
      a = JSON.stringify(wert(e))
      b = JSON.stringify(wert(standard))
    } catch {
      continue
    }
    if (a !== b) out.push(titel)
  }
  return out
}
