/**
 * AVD-Checker – Eingabemodell. Vertrag zwischen Oberfläche und Rechenkern.
 *
 * Konventionen
 * - Prozentwerte als Prozentzahl: 6.2 bedeutet 6,2 %.
 * - Geldbeträge in Euro, Jahresbeträge nominal, sofern nicht anders angegeben.
 * - Kalenderjahre als Zahl, Monate als 'JJJJ-MM', Tage als 'JJJJ-MM-TT'.
 * - Neue Felder immer mit Standardwert in `standardEingabe()` ergänzen und
 *   `EINGABE_VERSION` erhöhen, wenn sich die Bedeutung eines Feldes ändert
 *   (Migration in `migriere()`).
 */
import { z } from 'zod'

export const EINGABE_VERSION = 1

const Monat = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Format JJJJ-MM')
const Datum = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'Format JJJJ-MM-TT')
const Jahr = z.number().int().min(2026).max(2100)
const Prozent = (min: number, max: number) => z.number().min(min).max(max)
const Euro = (max = 10_000_000) => z.number().min(0).max(max)
const Kirchensteuer = z.union([z.literal(0), z.literal(8), z.literal(9)])
const Veranlagung = z.enum(['einzeln', 'zusammen'])

export const EinkommensPhaseSchema = z.object({
  /** Gilt ab diesem Kalenderjahr bis zum Beginn der nächsten Phase. */
  abJahr: Jahr,
  /**
   * 'brutto': Bruttojahresgehalt (Arbeitnehmer, gesetzlich versichert) – das zvE wird geschätzt.
   * 'zve': zu versteuerndes Einkommen direkt, z. B. aus dem letzten Steuerbescheid.
   */
  art: z.enum(['brutto', 'zve']),
  /** €/Jahr im ersten Jahr der Phase (nominal). */
  betrag: Euro(),
  /** Steigerung in % p. a. ab dem zweiten Jahr der Phase. */
  steigerung: Prozent(-10, 20),
})

export const BeitragsPhaseSchema = z.object({
  /** Gilt ab diesem Kalenderjahr bis zum Beginn der nächsten Phase. */
  abJahr: Jahr,
  /** Eigenbeitrag in €/Monat, alle AV-Verträge zusammen (0 = Beitragspause). */
  monatsbeitrag: Euro(1140),
})

export const KindergeldEndeSchema = z.discriminatedUnion('art', [
  /** Globaler Standard aus `kinder.kindergeldBisAlter`. */
  z.object({ art: z.literal('standard') }),
  /** Kindergeld bis einschließlich des Monats, in dem das Kind dieses Alter erreicht. */
  z.object({ art: z.literal('alter'), alter: z.number().int().min(1).max(27) }),
  /** Letzter Monat mit Kindergeld. */
  z.object({ art: z.literal('monat'), monat: Monat }),
  /** Ohne Altersgrenze (z. B. Behinderung vor dem 25. Geburtstag eingetreten). */
  z.object({ art: z.literal('unbegrenzt') }),
])

export const KindSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().max(40),
  /** 'JJJJ-MM-TT'; für geplante Kinder genügt 'JJJJ-MM' (gerechnet wird dann mit dem 15. des Monats). */
  geburt: z.union([Datum, Monat]),
  kindergeldBis: KindergeldEndeSchema,
  /** Die Kinderzulage gibt es nur für Kinder, deren Kindergeld mir festgesetzt ist. */
  zulageAn: z.enum(['ich', 'anderer']),
})

export const RuhestandsPhaseSchema = z.object({
  /** Gilt ab diesem Alter (ganze Jahre) bis zur nächsten Phase. */
  abAlter: z.number().int().min(50).max(100),
  /** zvE ohne AVD- und ETF-Auszahlungen in €/Jahr (gesetzliche Rente, Mieten …). */
  zve: Euro(),
})

export const EingabeSchema = z.object({
  version: z.literal(EINGABE_VERSION),
  profilName: z.string().max(60),

  person: z.object({
    geburtsdatum: Datum,
    /** Erster Beitragsmonat, frühestens 2027-01. */
    vertragsbeginn: Monat,
    /** Auszahlung beginnt im Monat nach diesem Geburtstag. 62–70; unter 65 nur mit früherer gesetzlicher Altersleistung. */
    auszahlungAbAlter: z.number().int().min(62).max(70),
    fruehereGesetzlicheRente: z.boolean(),
    /** Ende des Auszahlplans (mindestens 85). */
    auszahlplanBisAlter: z.number().int().min(85).max(100),
  }),

  einkommen: z.object({
    phasen: z.array(EinkommensPhaseSchema).min(1).max(20),
    /** Nur bei Brutto: weitere Abzüge in €/Jahr über die Pauschbeträge hinaus (z. B. höhere Werbungskosten). */
    weitereAbzuege: Euro(1_000_000),
    kirchensteuer: Kirchensteuer,
    veranlagung: Veranlagung,
    /** Tarif-Eckwerte: eingefroren (wie FF), mit der Inflation oder mit eigenem Satz fortschreiben. */
    tarifFortschreibung: z.enum(['eingefroren', 'inflation', 'eigene']),
    tarifFortschreibungProzent: Prozent(0, 10),
    /** Zulagen und Steuererstattung: 'sofort' = Ende des Beitragsjahres (wie FF), 'folgejahr' = 1. Juli des Folgejahres. */
    erstattung: z.enum(['sofort', 'folgejahr']),
    /** Steuerersparnis aus der Günstigerprüfung: ins AVD einzahlen oder ausgeben (wird nur ausgewiesen). */
    steuerersparnisVerwendung: z.enum(['avd', 'konsum']),
  }),

  kinder: z.object({
    /** Globaler Standard für das Kindergeld-Ende (18; 25 bei Ausbildung/Studium). */
    kindergeldBisAlter: z.number().int().min(18).max(25),
    liste: z.array(KindSchema).max(12),
  }),

  avd: z.object({
    beitragsphasen: z.array(BeitragsPhaseSchema).min(1).max(20),
    /** Erhöhung des Beitrags in % p. a. (ab dem zweiten Jahr einer Beitragsphase). */
    dynamik: Prozent(0, 10),
    /** 'monatlich' = Beitrag zum Monatsanfang, 'jaehrlich' = ganzer Jahresbeitrag am Jahresende (wie FF). */
    zahlweise: z.enum(['monatlich', 'jaehrlich']),
    /** Anzahl geförderter Verträge (Einzahlung je Vertrag bis 6.840 €/Jahr; Förderung insgesamt auf 1.800 €). */
    vertraege: z.union([z.literal(1), z.literal(2)]),
    startkapital: Euro(),
    /** Berufseinsteigerbonus beantragen (gibt es nur, wenn das Alter passt). */
    berufseinsteigerbonus: z.boolean(),
    /** Unmittelbar zulageberechtigt (z. B. rentenversicherungspflichtig). Nein = Beiträge ohne Förderung. */
    foerderberechtigt: z.boolean(),
    kosten: z.object({
      /** 'effektiv' = eine Zahl inkl. Fondskosten (Produktinformationsblatt), 'einzeln' = Einzelkosten. */
      modus: z.enum(['effektiv', 'einzeln']),
      effektivkosten: Prozent(0, 3),
      ter: Prozent(0, 3),
      depotkosten: Prozent(0, 3),
      fixkostenJahr: Euro(1000),
      /** % je Einzahlung inkl. Zulagen. */
      ausgabeaufschlag: Prozent(0, 10),
      /** Abschluss-/Vertriebskosten gesamt, gleichmäßig auf die Ansparmonate verteilt. */
      abschlusskostenEuro: Euro(20_000),
    }),
  }),

  etf: z.object({
    ter: Prozent(0, 3),
    /** Kosten je Sparplan-Ausführung: fester Betrag und/oder Prozent der Rate. */
    ausfuehrungEuro: Euro(50),
    ausfuehrungProzent: Prozent(0, 5),
    depotgebuehrJahr: Euro(1000),
    /** Kosten je Verkauf in der Auszahlphase in % des Verkaufsbetrags. */
    verkaufskostenProzent: Prozent(0, 5),
    teilfreistellung: z.union([z.literal(30), z.literal(15), z.literal(0)]),
    /** Basiszins für die Vorabpauschale in % (für alle künftigen Jahre). */
    basiszins: Prozent(0, 10),
    /** Sparerpauschbetrag, der für dieses Depot zur Verfügung steht. */
    sparerPauschbetrag: Euro(2000),
    guenstigerpruefung: z.boolean(),
  }),

  auszahlung: z.object({
    /** Bis zu 30 % des Kapitals als Einmalbetrag zu Beginn. */
    teilkapitalProzent: Prozent(0, 30),
    /** 'konstant' = gleichbleibende Rate bis zum Ende (wie FF), 'auszahlplan' = gesetzlicher Auszahlplan (AltZertG). */
    modell: z.enum(['konstant', 'auszahlplan']),
    auszahlplan: z.object({
      /** Monatsrate = Quote × Restkapital ÷ Restmonate (gesetzlich mindestens 80 %). */
      quote: Prozent(80, 100),
      /** Neufestsetzung der Rate alle 1, 2 oder 3 Jahre. */
      neufestsetzungJahre: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      /** Erträge zusätzlich zur Rate auszahlen. */
      ertraegeGesondert: z.boolean(),
    }),
    /** ETF-Entnahme nach demselben Modell wie das AVD oder als konstante Rate. */
    etfModell: z.enum(['wieAvd', 'konstant']),
    ruhestand: z.object({
      phasen: z.array(RuhestandsPhaseSchema).min(1).max(10),
      /** true: zvE-Beträge in heutiger Kaufkraft (werden mit der Inflation hochgerechnet); false: nominal (wie FF). */
      inHeutigerKaufkraft: z.boolean(),
      kirchensteuer: Kirchensteuer,
      veranlagung: Veranlagung,
    }),
  }),

  annahmen: z.object({
    /** Marktrendite vor Fondskosten in der Ansparphase, % p. a. */
    renditeAnspar: Prozent(-5, 15),
    /** Marktrendite vor Fondskosten in der Auszahlphase, % p. a. */
    renditeAuszahlung: Prozent(-5, 15),
    /** Eigene Marktrendite für den ETF (Ansparphase); null = wie AVD. */
    etfRenditeAbweichend: Prozent(-5, 15).nullable(),
    inflation: Prozent(0, 10),
    /** Bezugsjahr für „heutige Kaufkraft". */
    basisjahr: z.number().int().min(2025).max(2100),
    /** Was-wäre-wenn: gesetzliche Förderbeträge (1.800 €, 540 €, 300 € …) steigen um x % p. a. */
    foerderbetraegeDynamik: Prozent(0, 5),
  }),

  darstellung: z.object({
    werte: z.enum(['real', 'nominal', 'beides']),
    detail: z.enum(['einfach', 'experte']),
  }),

  /** Alle Abweichungen vom Finanzfluss-Rechner abschalten (Vergleichs- und Prüfmodus). */
  ffKompatibel: z.boolean(),
})

export type Eingabe = z.infer<typeof EingabeSchema>
export type EinkommensPhase = z.infer<typeof EinkommensPhaseSchema>
export type BeitragsPhase = z.infer<typeof BeitragsPhaseSchema>
export type Kind = z.infer<typeof KindSchema>
export type KindergeldEnde = z.infer<typeof KindergeldEndeSchema>
export type RuhestandsPhase = z.infer<typeof RuhestandsPhaseSchema>

/** Startwerte: ledige Person, angelehnt an die Startwerte von Finanzfluss (vgl. docs/KONZEPT.md Kap. 2.3 und 4). */
export function standardEingabe(heute: Date = new Date()): Eingabe {
  const basisjahr = Math.max(2026, heute.getFullYear())
  return {
    version: EINGABE_VERSION,
    profilName: 'Mein Profil',
    person: {
      geburtsdatum: '1992-01-15',
      vertragsbeginn: '2027-01',
      auszahlungAbAlter: 67,
      fruehereGesetzlicheRente: false,
      auszahlplanBisAlter: 85,
    },
    einkommen: {
      phasen: [{ abJahr: 2027, art: 'brutto', betrag: 55_000, steigerung: 2 }],
      weitereAbzuege: 0,
      kirchensteuer: 0,
      veranlagung: 'einzeln',
      tarifFortschreibung: 'inflation',
      tarifFortschreibungProzent: 2,
      erstattung: 'folgejahr',
      steuerersparnisVerwendung: 'avd',
    },
    kinder: { kindergeldBisAlter: 18, liste: [] },
    avd: {
      beitragsphasen: [{ abJahr: 2027, monatsbeitrag: 150 }],
      dynamik: 0,
      zahlweise: 'monatlich',
      vertraege: 1,
      startkapital: 0,
      berufseinsteigerbonus: true,
      foerderberechtigt: true,
      kosten: {
        modus: 'effektiv',
        effektivkosten: 0.4,
        ter: 0.2,
        depotkosten: 0.2,
        fixkostenJahr: 0,
        ausgabeaufschlag: 0,
        abschlusskostenEuro: 0,
      },
    },
    etf: {
      ter: 0.2,
      ausfuehrungEuro: 0,
      ausfuehrungProzent: 0,
      depotgebuehrJahr: 0,
      verkaufskostenProzent: 0,
      teilfreistellung: 30,
      basiszins: 3.2,
      sparerPauschbetrag: 1000,
      guenstigerpruefung: true,
    },
    auszahlung: {
      teilkapitalProzent: 0,
      modell: 'konstant',
      auszahlplan: { quote: 100, neufestsetzungJahre: 1, ertraegeGesondert: false },
      etfModell: 'wieAvd',
      ruhestand: {
        phasen: [{ abAlter: 67, zve: 20_000 }],
        inHeutigerKaufkraft: true,
        kirchensteuer: 0,
        veranlagung: 'einzeln',
      },
    },
    annahmen: {
      renditeAnspar: 6.2,
      renditeAuszahlung: 3.2,
      etfRenditeAbweichend: null,
      inflation: 2,
      basisjahr,
      foerderbetraegeDynamik: 0,
    },
    darstellung: { werte: 'beides', detail: 'einfach' },
    ffKompatibel: false,
  }
}

type Ergebnis<T> = { ok: true; eingabe: T } | { ok: false; fehler: string }

/** Liest ein (evtl. älteres oder unvollständiges) Profil: Migration, fehlende Felder aus den Standardwerten, Prüfung. */
export function parseEingabe(roh: unknown, heute: Date = new Date()): Ergebnis<Eingabe> {
  const gemischt = tiefMischen(standardEingabe(heute), migriere(roh))
  const r = EingabeSchema.safeParse(gemischt)
  return r.success ? { ok: true, eingabe: r.data } : { ok: false, fehler: z.prettifyError(r.error) }
}

/** Hebt ältere Profilversionen auf die aktuelle Version. Bisher gibt es nur Version 1. */
function migriere(roh: unknown): unknown {
  if (!istObjekt(roh)) return {}
  return { ...roh, version: EINGABE_VERSION }
}

function istObjekt(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x)
}

/** Objekte rekursiv mischen; Arrays und Einzelwerte aus `oben` ersetzen die Basis vollständig. */
function tiefMischen(basis: unknown, oben: unknown): unknown {
  if (oben === undefined) return basis
  if (istObjekt(basis) && istObjekt(oben)) {
    const out: Record<string, unknown> = { ...basis }
    for (const [k, v] of Object.entries(oben)) out[k] = k in basis ? tiefMischen(basis[k], v) : v
    return out
  }
  return oben
}
