/**
 * Schalter zwischen Finanzfluss-Rechenweise (false) und eigener Rechenweise (true).
 *
 * Der FF-kompatible Modus ist die Simulation mit allen Schaltern aus, das eigene Ergebnis die mit allen an.
 * Die Überleitung (`ffBruecke`) schaltet sie gruppenweise in der Reihenfolge von `GRUPPEN` ein.
 */

export interface Schalter {
  /** Einkommen je Jahr aus den Phasen (FF: festes zvE des ersten Jahres). */
  einkommen: boolean
  /** Beitragsphasen und Dynamik, Einzahlungsgrenze je Vertrag, Startkapital ungefördert, Förderberechtigung (FF: feste Sparrate, Startkapital gefördert, immer berechtigt). */
  beitraege: boolean
  /** Kinderzulage nach Kindergeldmonaten (FF: Kalenderjahr − Geburtsjahr < 18). */
  kinder: boolean
  /** Bonus nach Geburtsdatum und in der Günstigerprüfung (FF: erstes Sparjahr, Alter < 25, nicht im Abzug). */
  bonus: boolean
  /** Kirchensteuer und Splitting, Abgeltungsteuer mit KiSt (FF: Grundtarif, keine KiSt). */
  steuermerkmale: boolean
  /** Tarif-Fortschreibung, Ruhestands-zvE nach Phasen und Kaufkraft, Förderbeträge-Dynamik (FF: alles fest). */
  inflation: boolean
  /** Monatsgenaue Zeitachse, Zahlweise, Gutschrift-Zeitpunkt, Erstattung als Beitrag (FF: Jahresraster). */
  zahlungen: boolean
  /** ETF-Kosten und eigene ETF-Rendite (FF: keine Kosten, gleiche Rendite). */
  etf: boolean
  /** Vorabpauschale je Anteil im Folgejahr, Teilfreistellung und Günstigerprüfung wie eingestellt (FF: Jahresformel, 30 %, immer). */
  kapitalertragsteuer: boolean
  /** AVD-Kosten wie eingegeben inkl. Einzelkosten (FF: Kosten − ETF-TER, mindestens 0). */
  avdKosten: boolean
  /** Monatliche Auszahlung nach Modell, Steuer je Kalenderjahr, FIFO (FF: vorschüssige Jahresrate, feste Anteile). */
  auszahlung: boolean
}

export type SchalterName = keyof Schalter

export const FF_SCHALTER: Schalter = {
  einkommen: false,
  beitraege: false,
  kinder: false,
  bonus: false,
  steuermerkmale: false,
  inflation: false,
  zahlungen: false,
  etf: false,
  kapitalertragsteuer: false,
  avdKosten: false,
  auszahlung: false,
}

export const EIGENE_SCHALTER: Schalter = {
  einkommen: true,
  beitraege: true,
  kinder: true,
  bonus: true,
  steuermerkmale: true,
  inflation: true,
  zahlungen: true,
  etf: true,
  kapitalertragsteuer: true,
  avdKosten: true,
  auszahlung: true,
}

export interface Gruppe {
  id: SchalterName
  titel: string
  erklaerung: string
}

/** Reihenfolge der Überleitung von Finanzfluss zum eigenen Ergebnis. */
export const GRUPPEN: readonly Gruppe[] = [
  {
    id: 'einkommen',
    titel: 'Einkommensverlauf',
    erklaerung: 'Einkommen je Jahr aus deinen Phasen mit Steigerung statt eines festen zvE (Brutto wird je Jahr in ein zvE umgerechnet).',
  },
  {
    id: 'beitraege',
    titel: 'Beiträge, Startkapital, Förderstatus',
    erklaerung:
      'Beitragsphasen und Dynamik statt einer festen Sparrate, Einzahlungsgrenze je Vertrag, Startkapital als ungefördertes eigenes Geld, Förderberechtigung.',
  },
  {
    id: 'kinder',
    titel: 'Kinderzulage nach Kindergeld',
    erklaerung:
      'Kinderzulage für jedes Jahr mit mindestens einem Kindergeldmonat bis zum gewählten Alter statt „Kalenderjahr − Geburtsjahr < 18".',
  },
  {
    id: 'bonus',
    titel: 'Berufseinsteigerbonus',
    erklaerung:
      'Bonus, wenn zu Beginn des Beitragsjahres das 25. Lebensjahr nicht vollendet ist; er zählt als Teil der Grundzulage auch in der Günstigerprüfung.',
  },
  {
    id: 'steuermerkmale',
    titel: 'Kirchensteuer und Veranlagung',
    erklaerung: 'Kirchensteuer und Splittingtarif wie eingestellt, Abgeltungsteuer mit Kirchensteuer – in Anspar- und Auszahlphase.',
  },
  {
    id: 'inflation',
    titel: 'Inflation: Tarif, Ruhestand, Förderbeträge',
    erklaerung:
      'Tarif-Eckwerte werden fortgeschrieben, das zvE im Ruhestand folgt deinen Phasen (ggf. in heutiger Kaufkraft), Förderbeträge mit der gewählten Dynamik.',
  },
  {
    id: 'zahlungen',
    titel: 'Monatsgenaue Zeitachse und Zahlungen',
    erklaerung:
      'Vertragsbeginn und Auszahlungsbeginn monatsgenau, Beiträge in der gewählten Zahlweise, Zulagen und Erstattung zum gewählten Zeitpunkt; eine reinvestierte Erstattung zählt als Beitrag.',
  },
  {
    id: 'etf',
    titel: 'ETF-Kosten und -Rendite',
    erklaerung: 'Ausführungs-, Depot- und Verkaufskosten des ETF-Sparplans und ggf. eine eigene ETF-Rendite.',
  },
  {
    id: 'kapitalertragsteuer',
    titel: 'Vorabpauschale und Teilfreistellung',
    erklaerung:
      'Vorabpauschale je Anteil mit Zwölftelung im Kaufjahr, versteuert im Januar des Folgejahres und auch in der Auszahlphase; Teilfreistellung und Günstigerprüfung wie eingestellt.',
  },
  {
    id: 'avdKosten',
    titel: 'AVD-Kosten im Detail',
    erklaerung: 'AVD-Kosten wie eingegeben statt „Kosten minus ETF-TER"; bei Einzelkosten auch Fix-, Abschluss- und Ausgabekosten.',
  },
  {
    id: 'auszahlung',
    titel: 'Auszahlungsmodell und Besteuerung',
    erklaerung:
      'Monatliche Auszahlung nach dem gewählten Modell, Steuer je Kalenderjahr auf die tatsächlichen Anteile, ETF-Verkäufe nach FIFO.',
  },
]
