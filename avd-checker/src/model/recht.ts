/**
 * Rechtsparameter – die einzige Stelle für gesetzliche Werte.
 * Jeder Wert mit Quelle. Pflege nach dem Pflegekalender in docs/KONZEPT.md Kap. 11.
 * Werte, die noch nicht feststehen, sind mit OFFEN markiert.
 */

export const RECHTSSTAND =
  'Rechtsstand 15.12.2026: Altersvorsorgereformgesetz (BGBl. 2026 I Nr. 156), Einkommensteuertarif 2026, Sozialversicherungswerte 2026'

/** Förderung ab dem Beitragsjahr 2027 (§§ 10a, 83–86 EStG n. F.). */
export const FOERDERUNG = {
  abJahr: 2027,
  /** § 84: 50 % der Beiträge bis 360 € … */
  grundzulageStufe1Bis: 360,
  grundzulageStufe1Satz: 0.5,
  /** … und 25 % der Beiträge von 360,01 € bis 1.800 € → höchstens 540 €. */
  grundzulageStufe2Bis: 1800,
  grundzulageStufe2Satz: 0.25,
  /** § 84: einmalig 200 €, wenn zu Beginn des Beitragsjahres das 25. Lebensjahr nicht vollendet ist. */
  berufseinsteigerbonus: 200,
  bonusAlterGrenze: 25,
  /** § 85: je Kind 100 % der Beiträge, höchstens 300 €. */
  kinderzulageSatz: 1.0,
  kinderzulageMax: 300,
  /** § 86: Zulagen nur bei mindestens 120 € Eigenbeitrag im Jahr (keine anteilige Kürzung). */
  mindesteigenbeitrag: 120,
  /** § 10a Abs. 1: Sonderausgabenabzug bis 1.800 € zuzüglich Zulagen. */
  sonderausgabenHoechstbetrag: 1800,
  /** AltZertG § 1 Abs. 1 Nr. 5: Einzahlung je Vertrag höchstens 6.840 € im Jahr. */
  einzahlungsgrenzeJeVertrag: 6840,
  /** § 82 Abs. 5: höchstens zwei geförderte Verträge. */
  maxVertraege: 2,
} as const

/** Vertragsregeln für die Auszahlung (AltZertG § 1 Abs. 1 Nr. 2a, 4b; § 7b). */
export const AUSZAHLUNG = {
  fruehestensAlter: 65,
  fruehestensAlterMitGesetzlicherRente: 62,
  spaetestensAlter: 70,
  auszahlplanMindestensBisAlter: 85,
  teilkapitalMaxAnteil: 0.3,
  auszahlplanMindestQuote: 0.8,
  neufestsetzungMaxJahre: 3,
  /** § 22 Nr. 5: Ertrag aus ungeförderten Beiträgen nur zur Hälfte, wenn … */
  halbeinkuenfteMindestLaufzeitJahre: 12,
  halbeinkuenfteAbAlter: 62,
} as const

/** Kapitalerträge (§§ 20, 32d EStG; §§ 18, 20 InvStG). */
export const KAPITAL = {
  abgeltungsteuersatz: 0.25,
  soliSatz: 0.055,
  /** § 18 InvStG: Basisertrag = Wert zu Jahresbeginn × Basiszins × 70 %. */
  basisertragFaktor: 0.7,
  /** Basiszins 2026 (BMF-Schreiben Januar 2026). OFFEN: Wert 2027 erscheint im Januar 2027. */
  basiszins2026: 0.032,
  sparerPauschbetragEinzeln: 1000,
  sparerPauschbetragZusammen: 2000,
} as const

/** Einkommensteuertarif 2026 (§ 32a EStG). OFFEN: Tarif 2027. */
export const EST_TARIF_2026 = {
  jahr: 2026,
  grundfreibetrag: 12_348,
  zone2Bis: 17_799,
  zone2: { a: 914.51, b: 1400 },
  zone3Bis: 69_878,
  zone3: { a: 173.1, b: 2397, c: 1034.87 },
  zone4Bis: 277_825,
  zone4: { satz: 0.42, abzug: 11_135.63 },
  zone5: { satz: 0.45, abzug: 19_470.38 },
  /** Solidaritätszuschlag: Freigrenze (ESt, Einzelveranlagung) und Milderungszone. */
  soliFreigrenze: 20_350,
  soliMilderung: 0.119,
} as const

/** Für die Schätzung des zvE aus dem Bruttogehalt (gesetzlich versicherte Arbeitnehmer). Werte 2026. OFFEN: Werte 2027. */
export const BRUTTO_ZU_ZVE_2026 = {
  werbungskostenPauschbetrag: 1230,
  sonderausgabenPauschbetrag: 36,
  bbgRente: 101_400,
  bbgKranken: 69_750,
  rvSatzArbeitnehmer: 0.093,
  avSatzArbeitnehmer: 0.013,
  kvSatzArbeitnehmer: 0.073,
  kvZusatzbeitragDurchschnitt: 0.029,
  /** Abschlag für den Krankengeldanteil (§ 10 Abs. 1 Nr. 3 Buchst. a S. 4 EStG). */
  kvKrankengeldAbschlag: 0.04,
  pvSatzArbeitnehmer: 0.018,
  pvKinderlosenzuschlag: 0.006,
  pvKinderlosenzuschlagAbAlter: 23,
  /** Abschlag je Kind unter 25 ab dem 2. bis zum 5. Kind. */
  pvAbschlagJeKind: 0.0025,
  /** Höchstbetrag für sonstige Vorsorgeaufwendungen (§ 10 Abs. 4 EStG). */
  hoechstbetragSonstigeVorsorge: 1900,
} as const
