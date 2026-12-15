/**
 * AVD-Checker – Ergebnismodell. Vertrag zwischen Rechenkern und Oberfläche.
 * Alle Geldbeträge nominal in Euro (ungerundet). Realwert = Nominalwert / preisindex.
 * Quoten und Steuersätze als Anteil (0,25 = 25 %).
 */

export type HinweisStufe = 'info' | 'warnung'

export interface Hinweis {
  stufe: HinweisStufe
  /** Stabiler Schlüssel, z. B. 'beitrag-unter-120'. */
  code: string
  /** Fertiger deutscher Text für die Oberfläche. */
  text: string
}

export interface Zulagen {
  grund: number
  bonus: number
  kinder: number
  summe: number
}

/** Eine Zeile je Kalenderjahr der Ansparphase. */
export interface JahrAnspar {
  jahr: number
  /** Alter am 31.12. dieses Jahres. */
  alter: number
  /** Monate mit Beitragszahlung in diesem Jahr (0–12). */
  monate: number
  /** Bruttogehalt, falls als Brutto eingegeben, sonst null. */
  brutto: number | null
  zve: number
  /** Grenzsteuersatz auf das zvE (ESt + Soli + KiSt), 0–1. */
  grenzsteuersatz: number
  /** Kinder, für die es in diesem Jahr Kinderzulage gibt. */
  kinderMitZulage: number

  /** Eigenes Geld, das in diesem Jahr ins AVD floss. */
  eigenbeitrag: number
  /** Steuererstattung, die in diesem Jahr zusätzlich ins AVD floss. */
  reinvestiert: number
  /** Geförderter Teil der Beiträge dieses Jahres (höchstens 1.800 €). */
  gefoerderterBeitrag: number
  /** Zulagen-Anspruch für dieses Beitragsjahr (Gutschrift je nach Einstellung später). */
  zulagen: Zulagen
  /** Steuerersparnis aus der Günstigerprüfung für dieses Beitragsjahr. */
  steuerersparnis: number
  avdKapital: number
  avdKapitalGefoerdert: number
  avdKapitalUngefoerdert: number
  avdKosten: number

  /** Eigenes Geld, das in diesem Jahr in den ETF-Sparplan floss (= eigenbeitrag). */
  etfEinzahlung: number
  etfKapital: number
  /** Vorabpauschale, die für dieses Jahr anfällt (versteuert Anfang des Folgejahres). */
  etfVorabpauschale: number
  /** In diesem Jahr gezahlte Kapitalertragsteuer (inkl. Soli/KiSt, nach SPB und Günstigerprüfung). */
  etfSteuer: number
  etfKosten: number

  /** Preisniveau relativ zum Basisjahr (1 = heutige Kaufkraft). */
  preisindex: number
}

/** Eine Zeile je Kalenderjahr der Auszahlphase. */
export interface JahrAuszahlung {
  jahr: number
  alter: number
  /** Monate mit Auszahlung in diesem Jahr (0–12). */
  monate: number
  /** zvE ohne AVD-/ETF-Auszahlungen (nominal). */
  zveRuhestand: number

  avdBrutto: number
  avdSteuer: number
  avdNetto: number
  avdKapital: number
  avdKosten: number

  etfBrutto: number
  etfSteuer: number
  etfNetto: number
  etfKapital: number
  etfKosten: number

  preisindex: number
}

export interface Kennzahlen {
  /** Kapital zu Auszahlungsbeginn (vor Teilkapital), nominal und in heutiger Kaufkraft. */
  kapitalRentenbeginn: number
  kapitalRentenbeginnReal: number
  /** Summe des eigenen Geldes (bei beiden Produkten gleich). */
  eigenbeitraege: number
  /** Nur AVD; beim ETF 0. */
  zulagen: Zulagen
  steuerersparnis: number
  /** Steuererstattungen, die nicht reinvestiert wurden (Verwendung 'konsum'). */
  erstattungAusgezahlt: number
  /** (Zulagen + Steuerersparnis) ÷ Eigenbeiträge. */
  foerderquote: number
  steuernAnspar: number
  steuernAuszahlung: number
  kostenAnspar: number
  kostenAuszahlung: number
  /** Netto-Teilkapital zu Beginn der Auszahlung (0, wenn keins). */
  teilkapitalNetto: number
  /** Durchschnittliche Netto-Monatsrate der ersten 12 Auszahlungsmonate (ohne Teilkapital), nominal und real. */
  nettoMonatErstesJahr: number
  nettoMonatErstesJahrReal: number
  /** Durchschnittliche Netto-Monatsrate über die ganze Auszahlphase (ohne Teilkapital), nominal. */
  nettoMonatDurchschnitt: number
  /** Summe aller Netto-Auszahlungen inkl. Teilkapital, nominal und in heutiger Kaufkraft. */
  summeNetto: number
  summeNettoReal: number
  /** Interner Zinsfuß p. a. aus Eigenbeiträgen und Netto-Auszahlungen (nominal); null, wenn nicht bestimmbar. */
  renditeEigenesGeld: number | null
}

export interface Vergleich {
  /** AVD minus ETF: Netto-Monatsrate im ersten Jahr (nominal) und relativ zum ETF. */
  vorsprungMonat: number
  vorsprungProzent: number
  /** AVD minus ETF: Summe der Netto-Auszahlungen in heutiger Kaufkraft. */
  vorsprungSummeReal: number
}

export interface ErgebnisMeta {
  rechtsstand: string
  ffKompatibel: boolean
  /** Erster Beitragsmonat 'JJJJ-MM'. */
  beginn: string
  /** Erster und letzter Auszahlungsmonat 'JJJJ-MM'. */
  auszahlungsbeginn: string
  auszahlungsende: string
  ansparMonate: number
  auszahlMonate: number
}

export interface Ergebnis {
  meta: ErgebnisMeta
  hinweise: Hinweis[]
  anspar: JahrAnspar[]
  auszahlung: JahrAuszahlung[]
  avd: Kennzahlen
  etf: Kennzahlen
  vergleich: Vergleich
}

/** Ein Schritt der Überleitung vom Finanzfluss-Ergebnis zum eigenen Ergebnis. */
export interface BrueckenSchritt {
  id: string
  titel: string
  erklaerung: string
  /** Netto-Monatsrate im ersten Auszahlungsjahr nach diesem Schritt (nominal). */
  avdNettoMonat: number
  etfNettoMonat: number
}
