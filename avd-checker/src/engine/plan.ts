/**
 * Rechenplan: übersetzt Eingabe und Schalter in konkrete Parameter und Jahresfunktionen.
 * Hier steht jede Abweichung zwischen Finanzfluss-Rechenweise (Schalter aus) und eigener Rechenweise (an).
 */
import type { Eingabe } from '../model/eingabe'
import { AUSZAHLUNG, FOERDERUNG } from '../model/recht'
import { geburtsjahr, kindergeldImJahr, kindergeldZeitraum, kinderzulageFF } from './kinder'
import type { Schalter } from './schalter'
import { MERKMALE_FF, type SteuerMerkmale, abgeltungsteuersatz } from './steuer'
import {
  type Datum,
  type MonatIndex,
  aktivePhase,
  alterAm,
  alterAmJahresende,
  jahrVon,
  monatIndex,
  parseDatum,
  parseMonat,
  preisindex,
} from './zeitachse'
import { bruttoZuZve } from './zve'

/** Einzahlungsgrenze bei Finanzfluss: zwei Verträge × 6.840 €. */
const FF_EINZAHLUNGSGRENZE = FOERDERUNG.einzahlungsgrenzeJeVertrag * FOERDERUNG.maxVertraege
/** Teilfreistellung bei Finanzfluss (fest 30 %). */
const FF_TEILFREISTELLUNG = 0.3
/** Erstes Jahr, für das Finanzfluss rechnet. */
const FF_ERSTES_JAHR = FOERDERUNG.abJahr

export type Modell = 'konstant' | 'auszahlplan'

export interface ProduktRendite {
  /** Monatlicher Wachstumsfaktor nach Kosten. */
  faktorAnspar: number
  faktorAuszahlung: number
  /** Monatlicher Faktor der Marktrendite (für den Kostenausweis). */
  marktAnspar: number
  marktAuszahlung: number
  /** Jahresrendite nach Kosten in der Auszahlphase (für die FF-Jahresrate). */
  renditeAuszahlungJahr: number
}

export interface Plan {
  e: Eingabe
  s: Schalter
  geburt: Datum
  startMonat: MonatIndex
  auszahlBeginn: MonatIndex
  auszahlEnde: MonatIndex

  zveAnspar(jahr: number): number
  bruttoAnspar(jahr: number): number | null
  merkmaleAnspar(jahr: number): SteuerMerkmale
  zveRuhestand(jahr: number): number
  merkmaleRuhestand(jahr: number): SteuerMerkmale
  satzAnspar: number
  satzRuhestand: number
  /** Faktor für die gesetzlichen Förderbeträge. */
  g(jahr: number): number
  preisindex(jahr: number): number

  /** Geplanter Eigenbeitrag im Monat (vor der Einzahlungsgrenze). */
  beitragMonat(m: MonatIndex): number
  jaehrlich: boolean
  folgejahr: boolean
  /** FF-Semantik: Erstattung im selben Jahr, ohne eigene Zulagen, im geförderten Topf bis 1.800 €. */
  erstattungFF: boolean
  erstattungInsAvd: boolean
  einzahlungsgrenze(jahr: number): number
  startkapital: number
  startkapitalGefoerdert: boolean
  foerderberechtigt: boolean
  kinderMitZulage(jahr: number): number
  /** Altersbedingung für den Bonus im Jahr (ob er schon gezahlt wurde, prüft die Simulation). */
  bonusAlter(jahr: number): boolean
  bonusBeantragt: boolean
  bonusImAbzug: boolean

  avd: ProduktRendite & {
    fixkostenJahr: number
    ausgabeaufschlag: number
    abschlussJeMonat: number
  }
  etf: ProduktRendite & {
    ausfuehrungEuro: number
    ausfuehrungProzent: number
    depotgebuehrJahr: number
    verkaufskosten: number
    teilfreistellung: number
    basiszins: number
    spb: number
    guenstigerpruefung: boolean
    vpEigen: boolean
  }

  auszahlungFF: boolean
  teilkapital: number
  modellAvd: Modell
  modellEtf: Modell
  quote: number
  neufestsetzungMonate: number
  ertraegeGesondert: boolean
  /** Halbierung des Ertrags aus ungeförderten Beiträgen für eine Auszahlung im Monat m. */
  halbeinkuenfte(m: MonatIndex): boolean
}

const pct = (x: number): number => x / 100
const monatlich = (jahresfaktor: number): number => Math.pow(jahresfaktor, 1 / 12)

export function erstellePlan(e: Eingabe, s: Schalter): Plan {
  const geburt = parseDatum(e.person.geburtsdatum)
  const A = e.person.auszahlungAbAlter
  const Z = e.person.auszahlplanBisAlter
  const inflation = pct(e.annahmen.inflation)
  const pi = (jahr: number): number => preisindex(jahr, inflation, e.annahmen.basisjahr)

  // --- Zeitachse ---
  let startMonat: MonatIndex
  let auszahlBeginn: MonatIndex
  let auszahlEnde: MonatIndex
  const vertragsbeginn = parseMonat(e.person.vertragsbeginn)
  if (s.zahlungen) {
    startMonat = vertragsbeginn
    auszahlBeginn = monatIndex(geburt.jahr + A, geburt.monat) + 1
    auszahlEnde = monatIndex(geburt.jahr + Z, geburt.monat)
  } else {
    // FF: Alter am 1.1. des Startjahres, ganze Spar- und Auszahlungsjahre.
    const S = Math.max(FF_ERSTES_JAHR, jahrVon(vertragsbeginn))
    const alterFF = alterAm(geburt, S, 1, 1)
    startMonat = monatIndex(S, 1)
    auszahlBeginn = monatIndex(S + Math.max(0, A - alterFF), 1)
    auszahlEnde = auszahlBeginn + (Z - A) * 12 - 1
  }
  if (startMonat > auszahlBeginn) startMonat = auszahlBeginn
  const startJahr = jahrVon(startMonat)

  // --- Tarif-Fortschreibung und Förderbeträge ---
  const tarifRate = !s.inflation
    ? 0
    : e.einkommen.tarifFortschreibung === 'inflation'
      ? inflation
      : e.einkommen.tarifFortschreibung === 'eigene'
        ? pct(e.einkommen.tarifFortschreibungProzent)
        : 0
  const fTarif = (jahr: number): number => (tarifRate === 0 ? 1 : Math.pow(1 + tarifRate, jahr - 2026))
  const foerderRate = s.inflation ? pct(e.annahmen.foerderbetraegeDynamik) : 0
  const g = (jahr: number): number => (foerderRate === 0 ? 1 : Math.pow(1 + foerderRate, Math.max(0, jahr - FOERDERUNG.abJahr)))

  // --- Einkommen in der Ansparphase ---
  const kinder = e.kinder.liste
  const geborenBis = (jahr: number): number => kinder.filter((k) => geburtsjahr(k) <= jahr).length
  const unter25 = (jahr: number): number =>
    kinder.filter((k) => geburtsjahr(k) <= jahr && jahr - geburtsjahr(k) < 25).length
  const einkommenEigen = (jahr: number): { brutto: number | null; zve: number } => {
    const p = aktivePhase(e.einkommen.phasen, (x) => x.abJahr, jahr)
    const betrag = p.betrag * Math.pow(1 + pct(p.steigerung), Math.max(0, jahr - p.abJahr))
    if (p.art === 'zve') return { brutto: null, zve: betrag }
    const zve = bruttoZuZve(betrag, e.einkommen.weitereAbzuege, {
      alter: alterAmJahresende(geburt, jahr),
      kinderGeboren: geborenBis(jahr),
      kinderUnter25: unter25(jahr),
      f: fTarif(jahr),
    })
    return { brutto: betrag, zve }
  }
  const einkommenCache = new Map<number, { brutto: number | null; zve: number }>()
  const einkommen = (jahr: number): { brutto: number | null; zve: number } => {
    const j = s.einkommen ? jahr : startJahr
    let r = einkommenCache.get(j)
    if (!r) {
      r = einkommenEigen(j)
      einkommenCache.set(j, r)
    }
    return r
  }

  // --- Steuermerkmale ---
  const kistAnspar = s.steuermerkmale ? pct(e.einkommen.kirchensteuer) : 0
  const kistRuhe = s.steuermerkmale ? pct(e.auszahlung.ruhestand.kirchensteuer) : 0
  const splitAnspar = s.steuermerkmale && e.einkommen.veranlagung === 'zusammen'
  const splitRuhe = s.steuermerkmale && e.auszahlung.ruhestand.veranlagung === 'zusammen'
  const merkmale = (split: boolean, kist: number, jahr: number): SteuerMerkmale =>
    !split && kist === 0 && tarifRate === 0 ? MERKMALE_FF : { splitting: split, kist, f: fTarif(jahr) }

  // --- Ruhestand ---
  const phasenRuhe = e.auszahlung.ruhestand.phasen
  const zveRuheFF = aktivePhase(phasenRuhe, (p) => p.abAlter, A).zve
  const zveRuhestand = (jahr: number): number => {
    if (!s.inflation) return zveRuheFF
    const p = aktivePhase(phasenRuhe, (x) => x.abAlter, alterAmJahresende(geburt, jahr))
    return e.auszahlung.ruhestand.inHeutigerKaufkraft ? p.zve * pi(jahr) : p.zve
  }

  // --- Beiträge ---
  const phasenBeitrag = e.avd.beitragsphasen
  const beitragFF = aktivePhase(phasenBeitrag, (p) => p.abJahr, startJahr).monatsbeitrag
  const beitragMonat = (m: MonatIndex): number => {
    if (!s.beitraege) return beitragFF
    const jahr = jahrVon(m)
    const p = aktivePhase(phasenBeitrag, (x) => x.abJahr, jahr)
    return p.monatsbeitrag * Math.pow(1 + pct(e.avd.dynamik), Math.max(0, jahr - p.abJahr))
  }

  // --- Kinder ---
  const eigeneKinder = kinder.filter((k) => k.zulageAn === 'ich')
  const zeitraeume = eigeneKinder.map((k) => kindergeldZeitraum(k, e.kinder.kindergeldBisAlter))
  const kinderMitZulage = (jahr: number): number =>
    s.kinder
      ? zeitraeume.filter((z) => kindergeldImJahr(z, jahr)).length
      : eigeneKinder.filter((k) => kinderzulageFF(k, jahr)).length

  // --- Bonus ---
  const alterFFStart = alterAm(geburt, startJahr, 1, 1)
  const bonusAlter = (jahr: number): boolean =>
    s.bonus
      ? alterAm(geburt, jahr, 1, 1) < FOERDERUNG.bonusAlterGrenze
      : jahr === startJahr && alterFFStart < FOERDERUNG.bonusAlterGrenze

  // --- AVD-Kosten und Rendite ---
  const k = pct(e.avd.kosten.modus === 'effektiv' ? e.avd.kosten.effektivkosten : e.avd.kosten.ter + e.avd.kosten.depotkosten)
  const rA = pct(e.annahmen.renditeAnspar)
  const rP = pct(e.annahmen.renditeAuszahlung)
  const terEtf = pct(e.etf.ter)
  let avdJahrAnspar: number
  let avdJahrAuszahlung: number
  if (s.avdKosten) {
    avdJahrAnspar = rA - k
    avdJahrAuszahlung = rP - k
  } else {
    const kFF = Math.max(0, k - terEtf)
    avdJahrAnspar = rA - terEtf - kFF
    avdJahrAuszahlung = rP - terEtf - kFF
  }
  const einzeln = s.avdKosten && e.avd.kosten.modus === 'einzeln'
  const ansparMonate = auszahlBeginn - startMonat

  // --- ETF ---
  const rEtfAnspar = s.etf ? pct(e.annahmen.etfRenditeAbweichend ?? e.annahmen.renditeAnspar) : rA

  const halbFF = A >= AUSZAHLUNG.halbeinkuenfteAbAlter && ansparMonate >= AUSZAHLUNG.halbeinkuenfteMindestLaufzeitJahre * 12

  return {
    e,
    s,
    geburt,
    startMonat,
    auszahlBeginn,
    auszahlEnde,

    zveAnspar: (jahr) => einkommen(jahr).zve,
    bruttoAnspar: (jahr) => einkommen(jahr).brutto,
    merkmaleAnspar: (jahr) => merkmale(splitAnspar, kistAnspar, jahr),
    zveRuhestand,
    merkmaleRuhestand: (jahr) => merkmale(splitRuhe, kistRuhe, jahr),
    satzAnspar: abgeltungsteuersatz(kistAnspar),
    satzRuhestand: abgeltungsteuersatz(kistRuhe),
    g,
    preisindex: pi,

    beitragMonat,
    jaehrlich: s.zahlungen ? e.avd.zahlweise === 'jaehrlich' : true,
    folgejahr: s.zahlungen ? e.einkommen.erstattung === 'folgejahr' : false,
    erstattungFF: !s.zahlungen,
    erstattungInsAvd: e.einkommen.steuerersparnisVerwendung === 'avd',
    einzahlungsgrenze: (jahr) =>
      s.beitraege ? FOERDERUNG.einzahlungsgrenzeJeVertrag * e.avd.vertraege * g(jahr) : FF_EINZAHLUNGSGRENZE,
    startkapital: e.avd.startkapital,
    startkapitalGefoerdert: !s.beitraege,
    foerderberechtigt: s.beitraege ? e.avd.foerderberechtigt : true,
    kinderMitZulage,
    bonusAlter,
    bonusBeantragt: e.avd.berufseinsteigerbonus,
    bonusImAbzug: s.bonus,

    avd: {
      faktorAnspar: monatlich(1 + avdJahrAnspar),
      faktorAuszahlung: monatlich(1 + avdJahrAuszahlung),
      marktAnspar: monatlich(1 + rA),
      marktAuszahlung: monatlich(1 + rP),
      renditeAuszahlungJahr: avdJahrAuszahlung,
      fixkostenJahr: einzeln ? e.avd.kosten.fixkostenJahr : 0,
      ausgabeaufschlag: einzeln ? pct(e.avd.kosten.ausgabeaufschlag) : 0,
      abschlussJeMonat: einzeln && ansparMonate > 0 ? e.avd.kosten.abschlusskostenEuro / ansparMonate : 0,
    },
    etf: {
      faktorAnspar: monatlich(1 + rEtfAnspar - terEtf),
      faktorAuszahlung: monatlich(1 + rP - terEtf),
      marktAnspar: monatlich(1 + rEtfAnspar),
      marktAuszahlung: monatlich(1 + rP),
      renditeAuszahlungJahr: rP - terEtf,
      ausfuehrungEuro: s.etf ? e.etf.ausfuehrungEuro : 0,
      ausfuehrungProzent: s.etf ? pct(e.etf.ausfuehrungProzent) : 0,
      depotgebuehrJahr: s.etf ? e.etf.depotgebuehrJahr : 0,
      verkaufskosten: s.etf ? pct(e.etf.verkaufskostenProzent) : 0,
      teilfreistellung: s.kapitalertragsteuer ? pct(e.etf.teilfreistellung) : FF_TEILFREISTELLUNG,
      basiszins: pct(e.etf.basiszins),
      spb: e.etf.sparerPauschbetrag,
      guenstigerpruefung: s.kapitalertragsteuer ? e.etf.guenstigerpruefung : true,
      vpEigen: s.kapitalertragsteuer,
    },

    auszahlungFF: !s.auszahlung,
    teilkapital: pct(e.auszahlung.teilkapitalProzent),
    modellAvd: s.auszahlung ? e.auszahlung.modell : 'konstant',
    modellEtf: s.auszahlung && e.auszahlung.etfModell === 'wieAvd' ? e.auszahlung.modell : 'konstant',
    quote: pct(e.auszahlung.auszahlplan.quote),
    neufestsetzungMonate: e.auszahlung.auszahlplan.neufestsetzungJahre * 12,
    ertraegeGesondert: e.auszahlung.auszahlplan.ertraegeGesondert,
    halbeinkuenfte: (m) =>
      !s.auszahlung
        ? halbFF
        : m - startMonat >= AUSZAHLUNG.halbeinkuenfteMindestLaufzeitJahre * 12 &&
          alterAm(geburt, jahrVon(m), (m % 12) + 1, 1) >= AUSZAHLUNG.halbeinkuenfteAbAlter,
  }
}
