/**
 * Monatliche Simulation von AVD und ETF-Sparplan mit gleichem eigenem Geld.
 *
 * Ablauf je Monat:
 *  Monatsanfang  – Januar: Steuer auf die Vorabpauschale des Vorjahres · Startkapital · fällige Gutschriften
 *                  (zu Auszahlungsbeginn alle offenen) · Monatsbeitrag · Auszahlungsbeginn · Auszahlungen
 *  Monatsmitte   – Wertentwicklung nach laufenden Kosten
 *  Monatsende    – gesondert ausgezahlte Erträge · Abschluss-, Fix- und Depotkosten · Jahresbeitrag (jährliche
 *                  Zahlweise) · Abschluss des Beitragsjahres (Zulagen, Günstigerprüfung, Töpfe) ·
 *                  Dezember: Vorabpauschale · Jahreszeilen und Jahressteuern der Auszahlphase
 */
import type { Eingabe } from '../model/eingabe'
import type { Ergebnis, JahrAnspar, JahrAuszahlung, Kennzahlen, Zulagen } from '../model/ergebnis'
import { FOERDERUNG, RECHTSSTAND } from '../model/recht'
import { AvdKonto } from './avd'
import { Ratenplan, annuitaetVorschuessig, konstanteRate } from './auszahlung'
import { EtfDepot, type Verkauf } from './etf'
import { type Diagnose, erstelleHinweise, neueDiagnose } from './hinweise'
import { Zahlungsstrom, internerZinsfuss } from './kennzahlen'
import { type Plan, erstellePlan } from './plan'
import type { Schalter } from './schalter'
import { grenzsteuersatz, kapitalertragsteuer, mehrsteuer, steuer } from './steuer'
import { type MonatIndex, alterAmJahresende, formatMonat, jahrVon, monatImJahr } from './zeitachse'
import { KEINE_ZULAGEN, steuerersparnis, zulagen } from './zulagen'

interface Beitragsjahr {
  jahr: number
  /** Förderung in diesem Jahr möglich (förderberechtigt, ab 2027). */
  foerderbar: boolean
  /** Geplante Eigenbeiträge nach der Einzahlungsgrenze (bestimmt den Platz für Erstattungen). */
  eigenGeplant: number
  eigen: number
  erstattungBeitrag: number
  /** Vorläufig geförderter Anteil (brutto). */
  inP: number
}

interface Gutschrift {
  faellig: MonatIndex
  zulagen: number
  erstattung: number
}

type Zeile<T> = { -readonly [K in keyof T]: T[K] }

/** Werte je Produkt in der Auszahlphase. */
class Auszahlreihe {
  readonly brutto: Float64Array
  readonly steuer: Float64Array
  tk = 0
  tkSteuer = 0
  /** Für die eigene Auszahlung: steuerpflichtige Summe (AVD) bzw. Kapitalertrags-Topf (ETF) des Kalenderjahres. */
  jahrBasis = 0
  ratenplan: Ratenplan | null = null
  /** FF-Jahresrate und Teilkapital. */
  ffRate = 0
  tkBetrag = 0

  constructor(n: number) {
    this.brutto = new Float64Array(n)
    this.steuer = new Float64Array(n)
  }
}

export function simuliere(e: Eingabe, s: Schalter): Ergebnis {
  return new Lauf(erstellePlan(e, s)).ausfuehren()
}

const leereZulagen = (): Zulagen => ({ grund: 0, bonus: 0, kinder: 0, summe: 0 })

class Lauf {
  private readonly avd = new AvdKonto()
  private readonly etf: EtfDepot
  /** Anzahl der Auszahlungsmonate. */
  private readonly n: number
  /** Steuerpflichtiger Anteil der Fondserträge (1 − Teilfreistellung). */
  private readonly stpfl: number

  private readonly beitragsjahre = new Map<number, Beitragsjahr>()
  private gutschriften: Gutschrift[] = []
  private bonusGewaehrt = false
  private vpOffen = 0
  private spbRest = 0
  private wertJahresbeginnEtf = 0

  // Summen
  private eigenGesamt = 0
  private etfEinzahlungGesamt = 0
  private vpGesamt = 0
  private readonly zulagenGesamt = leereZulagen()
  private ersparnisGesamt = 0
  private erstattungAusgezahlt = 0
  private steuernAnsparEtf = 0
  private kostenAvd = { anspar: 0, auszahlung: 0 }
  private kostenEtf = { anspar: 0, auszahlung: 0 }
  private kapitalAvd0 = 0
  private kapitalEtf0 = 0

  // Für Hinweise
  readonly diagnose: Diagnose = neueDiagnose()

  private readonly cfAvd = new Zahlungsstrom()
  private readonly cfEtf = new Zahlungsstrom()

  private readonly anspar = new Map<number, Zeile<JahrAnspar>>()
  private readonly auszahlung = new Map<number, Zeile<JahrAuszahlung>>()
  private letzteAnsparZeile: Zeile<JahrAnspar> | null = null

  private readonly avdReihe: Auszahlreihe
  private readonly etfReihe: Auszahlreihe
  // FF-Auszahlung: feste Anteile zu Auszahlungsbeginn
  private ff = { sf: 0, uf: 0, ugf: 0, gf: 0, halb: false }
  private avdNachZahlung = 0
  private etfNachZahlung = 0

  constructor(private readonly p: Plan) {
    this.n = p.auszahlEnde - p.auszahlBeginn + 1
    this.stpfl = 1 - p.etf.teilfreistellung
    const m0 = monatImJahr(p.startMonat)
    this.etf = new EtfDepot(1)
    // Anteilspreis am 1.1. des Startjahres (für die Vorabpauschale im ersten Jahr).
    this.etf.kursJahresbeginn = Math.pow(p.etf.faktorAnspar, -m0)
    this.avdReihe = new Auszahlreihe(this.n)
    this.etfReihe = new Auszahlreihe(this.n)
  }

  ausfuehren(): Ergebnis {
    const p = this.p
    for (let m = p.startMonat; m <= p.auszahlEnde; m++) {
      const y = jahrVon(m)
      const mo = monatImJahr(m)
      const anspar = m < p.auszahlBeginn
      if (mo === 0 || m === p.startMonat) this.jahresbeginn(y, m, mo === 0)

      // Monatsanfang
      if (mo === 0 && m !== p.startMonat) this.vpSteuer(y, m)
      if (m === p.startMonat) this.startkapital(m)
      this.gutschriftenBuchen(m)
      if (anspar && !p.jaehrlich) this.beitragZahlen(m, p.beitragMonat(m), m - p.startMonat)
      if (m === p.auszahlBeginn) this.auszahlungsbeginn(m)
      if (!anspar) this.auszahlenMonatsanfang(m)

      // Wertentwicklung
      this.avdNachZahlung = this.avd.kapital
      this.etfNachZahlung = this.etf.wert
      this.wachstum(m, anspar)

      // Monatsende
      if (!anspar && !p.auszahlungFF && p.ertraegeGesondert) this.ertraegeAuszahlen(m)
      this.gebuehren(m, anspar)
      if (anspar && (mo === 11 || m === p.auszahlBeginn - 1)) {
        if (p.jaehrlich) this.beitragZahlen(m, this.jahresbeitrag(y), m - p.startMonat + 1)
        this.beitragsjahrAbschluss(y, m)
      }
      if (mo === 11) this.vorabpauschale(y, anspar)
      if (mo === 11 || m === p.auszahlEnde || m === p.auszahlBeginn - 1) this.jahresende(y, m, anspar)
    }
    return this.ergebnis()
  }

  // ---------------------------------------------------------------- Hilfen

  private bj(jahr: number): Beitragsjahr {
    let b = this.beitragsjahre.get(jahr)
    if (!b) {
      const p = this.p
      const geplant = this.jahresbeitrag(jahr)
      b = {
        jahr,
        foerderbar: p.foerderberechtigt && jahr >= FOERDERUNG.abJahr,
        eigenGeplant: Math.min(geplant, p.einzahlungsgrenze(jahr)),
        eigen: 0,
        erstattungBeitrag: 0,
        inP: 0,
      }
      this.beitragsjahre.set(jahr, b)
    }
    return b
  }

  private jahresbeitrag(jahr: number): number {
    const p = this.p
    let summe = 0
    const von = Math.max(p.startMonat, jahr * 12)
    const bis = Math.min(jahr * 12 + 11, p.auszahlBeginn - 1)
    for (let m = von; m <= bis; m++) summe += p.beitragMonat(m)
    return summe
  }

  private ansparZeile(jahr: number): Zeile<JahrAnspar> {
    let z = this.anspar.get(jahr)
    if (!z) {
      const p = this.p
      const zve = p.zveAnspar(jahr)
      let monate = 0
      const von = Math.max(p.startMonat, jahr * 12)
      const bis = Math.min(jahr * 12 + 11, p.auszahlBeginn - 1)
      for (let m = von; m <= bis; m++) if (p.beitragMonat(m) > 0) monate++
      z = {
        jahr,
        alter: alterAmJahresende(p.geburt, jahr),
        monate,
        brutto: p.bruttoAnspar(jahr),
        zve,
        grenzsteuersatz: grenzsteuersatz(zve, p.merkmaleAnspar(jahr)),
        kinderMitZulage: 0,
        eigenbeitrag: 0,
        reinvestiert: 0,
        gefoerderterBeitrag: 0,
        zulagen: leereZulagen(),
        steuerersparnis: 0,
        avdKapital: 0,
        avdKapitalGefoerdert: 0,
        avdKapitalUngefoerdert: 0,
        avdKosten: 0,
        etfEinzahlung: 0,
        etfKapital: 0,
        etfVorabpauschale: 0,
        etfSteuer: 0,
        etfKosten: 0,
        preisindex: p.preisindex(jahr),
      }
      this.anspar.set(jahr, z)
      this.letzteAnsparZeile = z
    }
    return z
  }

  private auszahlZeile(jahr: number): Zeile<JahrAuszahlung> {
    let z = this.auszahlung.get(jahr)
    if (!z) {
      const p = this.p
      const von = Math.max(p.auszahlBeginn, jahr * 12)
      const bis = Math.min(jahr * 12 + 11, p.auszahlEnde)
      z = {
        jahr,
        alter: alterAmJahresende(p.geburt, jahr),
        monate: Math.max(0, bis - von + 1),
        zveRuhestand: p.zveRuhestand(jahr),
        avdBrutto: 0,
        avdSteuer: 0,
        avdNetto: 0,
        avdKapital: 0,
        avdKosten: 0,
        etfBrutto: 0,
        etfSteuer: 0,
        etfNetto: 0,
        etfKapital: 0,
        etfKosten: 0,
        preisindex: p.preisindex(jahr),
      }
      this.auszahlung.set(jahr, z)
    }
    return z
  }

  /** Zeile, der eine Buchung im Monat m zugeordnet wird (Auszahlungsbeginn zählt zur Ansparphase). */
  private kostenBuchen(m: MonatIndex, avd: number, etf: number, ansparphase: boolean): void {
    if (ansparphase) {
      const z = m < this.p.auszahlBeginn ? this.ansparZeile(jahrVon(m)) : this.letzteAnsparZeile
      this.kostenAvd.anspar += avd
      this.kostenEtf.anspar += etf
      if (z) {
        z.avdKosten += avd
        z.etfKosten += etf
      }
    } else {
      const z = this.auszahlZeile(jahrVon(m))
      this.kostenAvd.auszahlung += avd
      this.kostenEtf.auszahlung += etf
      z.avdKosten += avd
      z.etfKosten += etf
    }
  }

  /** Anteil des Jahres, in dem der Vertrag besteht (für Jahresgebühren). */
  private jahresanteil(jahr: number): number {
    const von = Math.max(this.p.startMonat, jahr * 12)
    const bis = Math.min(jahr * 12 + 11, this.p.auszahlEnde)
    return Math.max(0, bis - von + 1) / 12
  }

  // ---------------------------------------------------------------- Ereignisse

  private jahresbeginn(jahr: number, m: MonatIndex, januar: boolean): void {
    if (januar) this.etf.jahresbeginn()
    this.spbRest = this.p.etf.spb
    this.wertJahresbeginnEtf = this.etf.wert
    if (m < this.p.auszahlBeginn) {
      this.bj(jahr)
      this.ansparZeile(jahr)
    }
  }

  /** Steuer auf die Vorabpauschale des Vorjahres (eigene Rechenweise), im Januar. */
  private vpSteuer(jahr: number, m: MonatIndex): void {
    const p = this.p
    const vp = this.vpOffen
    this.vpOffen = 0
    if (vp <= 0) return
    const ertrag = vp * this.stpfl
    if (m >= p.auszahlBeginn && !p.auszahlungFF) {
      // Auszahlphase: Teil der Jahressteuer auf Kapitalerträge, aus den Auszahlungen bezahlt.
      this.etfReihe.jahrBasis += ertrag
      return
    }
    const steuerpflichtig = Math.max(0, ertrag - this.spbRest)
    this.spbRest = Math.max(0, this.spbRest - ertrag)
    const anspar = m < p.auszahlBeginn
    const tax = kapitalertragsteuer(
      steuerpflichtig,
      anspar ? p.zveAnspar(jahr) : p.zveRuhestand(jahr),
      anspar ? p.merkmaleAnspar(jahr) : p.merkmaleRuhestand(jahr),
      anspar ? p.satzAnspar : p.satzRuhestand,
      p.etf.guenstigerpruefung,
    )
    if (tax <= 0) return
    this.etf.entnehmen(tax)
    this.steuernAnsparEtf += tax
    const z = anspar ? this.ansparZeile(jahr) : this.letzteAnsparZeile
    if (z) z.etfSteuer += tax
  }

  private startkapital(m: MonatIndex): void {
    const p = this.p
    const betrag = p.startkapital
    if (betrag <= 0) return
    this.eigenGesamt += betrag
    const z = m < p.auszahlBeginn ? this.ansparZeile(jahrVon(m)) : this.letzteAnsparZeile
    if (z) {
      z.eigenbeitrag += betrag
      z.etfEinzahlung += betrag
    }
    const aa = p.avd.ausgabeaufschlag
    if (p.startkapitalGefoerdert) this.avd.gefoerdertGutschreiben(betrag, aa)
    else this.avd.einzahlen(0, betrag, aa)
    this.etfKaufen(betrag, m)
    this.kostenBuchen(m, betrag * aa, 0, true)
    this.cfAvd.buchen(0, -betrag)
    this.cfEtf.buchen(0, -betrag)
  }

  private etfKaufen(betrag: number, m: MonatIndex): void {
    const p = this.p
    const kosten = Math.min(betrag, p.etf.ausfuehrungEuro + p.etf.ausfuehrungProzent * betrag)
    this.etf.kaufen(betrag - kosten, betrag, m)
    this.etfEinzahlungGesamt += betrag
    this.kostenBuchen(m, 0, kosten, true)
  }

  /** Beitrag in die Töpfe: vorläufig gefördert bis zur Förderhöchstgrenze des Jahres, Rest ungefördert. */
  private zuordnen(jahr: number, betrag: number, m: MonatIndex): void {
    const b = this.bj(jahr)
    let inP = 0
    if (b.foerderbar) {
      const grenze = FOERDERUNG.grundzulageStufe2Bis * this.p.g(jahr)
      inP = Math.min(betrag, Math.max(0, grenze - b.inP))
      b.inP += inP
    }
    const aa = this.p.avd.ausgabeaufschlag
    this.avd.einzahlen(inP, betrag - inP, aa)
    this.kostenBuchen(m, betrag * aa, 0, true)
  }

  private beitragZahlen(m: MonatIndex, geplant: number, zeitpunkt: number): void {
    if (geplant <= 0) return
    const y = jahrVon(m)
    const b = this.bj(y)
    const betrag = Math.min(geplant, Math.max(0, this.p.einzahlungsgrenze(y) - b.eigen))
    this.diagnose.nichtAngelegt += geplant - betrag
    if (betrag <= 0) return
    b.eigen += betrag
    this.eigenGesamt += betrag
    const z = this.ansparZeile(y)
    z.eigenbeitrag += betrag
    z.etfEinzahlung += betrag
    this.zuordnen(y, betrag, m)
    this.etfKaufen(betrag, m)
    this.cfAvd.buchen(zeitpunkt, -betrag)
    this.cfEtf.buchen(zeitpunkt, -betrag)
  }

  private gutschriftenBuchen(m: MonatIndex): void {
    if (this.gutschriften.length === 0) return
    const p = this.p
    const beginn = m === p.auszahlBeginn
    const faellig = this.gutschriften.filter((g) => beginn || g.faellig <= m)
    if (faellig.length === 0) return
    this.gutschriften = this.gutschriften.filter((g) => !(beginn || g.faellig <= m))
    const aa = p.avd.ausgabeaufschlag
    const zeitpunkt = m - p.startMonat
    for (const g of faellig) {
      if (g.zulagen > 0) {
        this.avd.gefoerdertGutschreiben(g.zulagen, aa)
        this.kostenBuchen(m, g.zulagen * aa, 0, true)
      }
      if (g.erstattung <= 0) continue
      if (!p.erstattungInsAvd) {
        this.erstattungAuszahlen(g.erstattung, zeitpunkt)
      } else if (m < p.auszahlBeginn) {
        // Reinvestierte Erstattung = Beitrag des Jahres, in dem sie eingeht (bis zur Einzahlungsgrenze).
        const y = jahrVon(m)
        const b = this.bj(y)
        const platz = Math.max(0, p.einzahlungsgrenze(y) - b.eigenGeplant - b.erstattungBeitrag)
        const r = Math.min(g.erstattung, platz)
        if (r > 0) {
          b.erstattungBeitrag += r
          this.ansparZeile(y).reinvestiert += r
          this.zuordnen(y, r, m)
        }
        this.erstattungAuszahlen(g.erstattung - r, zeitpunkt)
      } else {
        // Nach Beginn der Auszahlung kein Beitrag mehr: ungefördert mit Basis (Vereinfachung).
        this.avd.einzahlen(0, g.erstattung, aa)
        this.kostenBuchen(m, g.erstattung * aa, 0, true)
        if (this.letzteAnsparZeile) this.letzteAnsparZeile.reinvestiert += g.erstattung
      }
    }
  }

  private erstattungAuszahlen(betrag: number, zeitpunkt: number): void {
    if (betrag <= 0) return
    this.erstattungAusgezahlt += betrag
    this.cfAvd.buchen(zeitpunkt, betrag)
  }

  /** Zulagen und Günstigerprüfung für das Beitragsjahr, Zuordnung zu den Töpfen, Gutschriften. */
  private beitragsjahrAbschluss(jahr: number, m: MonatIndex): void {
    const p = this.p
    const b = this.bj(jahr)
    const z = this.ansparZeile(jahr)
    const g = p.g(jahr)
    const zve = p.zveAnspar(jahr)
    const merkmale = p.merkmaleAnspar(jahr)
    const st = (x: number): number => steuer(x, merkmale)
    const beitrag = p.erstattungFF ? b.eigen : b.eigen + b.erstattungBeitrag
    const kinder = p.kinderMitZulage(jahr)
    let anspruch = KEINE_ZULAGEN
    let ersparnis = 0
    if (b.foerderbar) {
      const bonus = p.bonusBeantragt && !this.bonusGewaehrt && p.bonusAlter(jahr)
      anspruch = zulagen(beitrag, g, kinder, bonus)
      if (anspruch.bonus > 0) this.bonusGewaehrt = true
      ersparnis = steuerersparnis(zve, anspruch, p.bonusImAbzug, st)
      if (beitrag > 0 && anspruch.foerderfaehig === 0) this.diagnose.jahreUnter120.push(jahr)
      if (beitrag > FOERDERUNG.grundzulageStufe2Bis * g) this.diagnose.jahreUeber1800.push(jahr)
      if (anspruch.kinder > 0) {
        const ohneKinder = zulagen(beitrag, g, 0, anspruch.bonus > 0)
        this.diagnose.kinderzulageErsetzt += steuerersparnis(zve, ohneKinder, p.bonusImAbzug, st) - ersparnis
        this.diagnose.kinderzulageSumme += anspruch.kinder
      }
    }

    z.gefoerderterBeitrag = anspruch.foerderfaehig
    z.zulagen = { grund: anspruch.grund, bonus: anspruch.bonus, kinder: anspruch.kinder, summe: anspruch.summe }
    z.steuerersparnis = ersparnis
    z.kinderMitZulage = anspruch.kinder > 0 ? kinder : 0
    this.zulagenGesamt.grund += anspruch.grund
    this.zulagenGesamt.bonus += anspruch.bonus
    this.zulagenGesamt.kinder += anspruch.kinder
    this.zulagenGesamt.summe += anspruch.summe
    this.ersparnisGesamt += ersparnis

    const ende = m - p.startMonat + 1
    if (p.erstattungFF) {
      // FF: Erstattung am Jahresende reinvestiert (bis zur Grenze), zählt zum geförderten Topf bis 1.800 €,
      // bringt aber selbst keine Zulagen. Zulagen am Jahresende.
      if (p.erstattungInsAvd) {
        const r = Math.min(ersparnis, Math.max(0, p.einzahlungsgrenze(jahr) - b.eigen))
        if (r > 0) {
          z.reinvestiert += r
          this.zuordnen(jahr, r, m)
        }
        this.erstattungAuszahlen(ersparnis - r, ende)
      } else {
        this.erstattungAuszahlen(ersparnis, ende)
      }
      this.avd.jahresabschluss(anspruch.foerderfaehig > 0)
      if (anspruch.summe > 0) {
        this.avd.gefoerdertGutschreiben(anspruch.summe, p.avd.ausgabeaufschlag)
        this.kostenBuchen(m, anspruch.summe * p.avd.ausgabeaufschlag, 0, true)
      }
      return
    }

    this.avd.jahresabschluss(anspruch.foerderfaehig > 0)
    const imDezember = monatImJahr(m) === 11
    if (p.folgejahr) {
      this.gutschriften.push({ faellig: (jahr + 1) * 12 + 6, zulagen: anspruch.summe, erstattung: ersparnis })
    } else {
      if (anspruch.summe > 0) {
        if (imDezember) {
          this.avd.gefoerdertGutschreiben(anspruch.summe, p.avd.ausgabeaufschlag)
          this.kostenBuchen(m, anspruch.summe * p.avd.ausgabeaufschlag, 0, true)
        } else {
          this.gutschriften.push({ faellig: p.auszahlBeginn, zulagen: anspruch.summe, erstattung: 0 })
        }
      }
      // Erstattung am Jahresende = Beitrag des Folgejahres (steht erst nach der Steuerberechnung fest).
      if (ersparnis > 0) this.gutschriften.push({ faellig: (jahr + 1) * 12, zulagen: 0, erstattung: ersparnis })
    }
  }

  private auszahlungsbeginn(m: MonatIndex): void {
    const p = this.p
    this.kapitalAvd0 = this.avd.kapital
    this.kapitalEtf0 = this.etf.wert
    const z = this.letzteAnsparZeile
    if (z) this.schnappschussAnspar(z)
    const n = this.n
    const A = this.avdReihe
    const E = this.etfReihe
    A.tkBetrag = p.teilkapital * this.kapitalAvd0
    E.tkBetrag = p.teilkapital * this.kapitalEtf0
    if (p.auszahlungFF) {
      const K = this.kapitalAvd0
      const Ke = this.kapitalEtf0
      this.ff = {
        sf: K > 0 ? (this.avd.G + this.avd.P) / K : 0,
        uf: K > 0 ? this.avd.U / K : 0,
        ugf: this.avd.U > 0 ? Math.max(0, this.avd.U - this.avd.uBasis) / this.avd.U : 0,
        gf: Ke > 0 ? Math.max(0, Ke - this.etfEinzahlungGesamt - this.vpGesamt) / Ke : 0,
        halb: p.halbeinkuenfte(m),
      }
      const jahre = Math.round(n / 12)
      A.ffRate = annuitaetVorschuessig(p.avd.renditeAuszahlungJahr, jahre, K - A.tkBetrag)
      E.ffRate = annuitaetVorschuessig(p.etf.renditeAuszahlungJahr, jahre, Ke - E.tkBetrag)
      return
    }
    const gebuehrAvd = (k: number): number => this.jahresgebuehr(m + k, p.avd.fixkostenJahr)
    const gebuehrEtf = (k: number): number => this.jahresgebuehr(m + k, p.etf.depotgebuehrJahr)
    const letzterAvd = this.gebuehrLetzterMonat(p.avd.fixkostenJahr)
    const letzterEtf = this.gebuehrLetzterMonat(p.etf.depotgebuehrJahr)
    const rateAvd =
      p.modellAvd === 'konstant'
        ? konstanteRate(this.kapitalAvd0 - A.tkBetrag, p.avd.faktorAuszahlung, n, gebuehrAvd, letzterAvd)
        : 0
    const rateEtf =
      p.modellEtf === 'konstant'
        ? konstanteRate(this.kapitalEtf0 - E.tkBetrag, p.etf.faktorAuszahlung, n, gebuehrEtf, letzterEtf)
        : 0
    A.ratenplan = new Ratenplan(p.modellAvd, n, rateAvd, p.quote, p.neufestsetzungMonate)
    E.ratenplan = new Ratenplan(p.modellEtf, n, rateEtf, p.quote, p.neufestsetzungMonate)
  }

  /** Jahresgebühr am Ende von Monat m (Dezember, anteilig), nicht im letzten Auszahlungsmonat. */
  private jahresgebuehr(m: MonatIndex, betrag: number): number {
    if (betrag <= 0 || monatImJahr(m) !== 11 || m >= this.p.auszahlEnde) return 0
    return betrag * this.jahresanteil(jahrVon(m))
  }

  /** Jahresgebühr des letzten (Teil-)Jahres, fällig zu Beginn des letzten Auszahlungsmonats. */
  private gebuehrLetzterMonat(betrag: number): number {
    return betrag > 0 ? betrag * this.jahresanteil(jahrVon(this.p.auszahlEnde)) : 0
  }

  private auszahlenMonatsanfang(m: MonatIndex): void {
    const p = this.p
    const k = m - p.auszahlBeginn
    const y = jahrVon(m)
    const zeile = this.auszahlZeile(y)
    if (k === this.n - 1) {
      // Jahresgebühren des letzten Teiljahres vor der Schlusszahlung.
      const fa = this.gebuehrLetzterMonat(p.avd.fixkostenJahr)
      const fe = this.gebuehrLetzterMonat(p.etf.depotgebuehrJahr)
      if (fa > 0) this.avd.belasten(fa)
      if (fe > 0) this.etf.entnehmen(fe)
      if (fa > 0 || fe > 0) this.kostenBuchen(m, fa, fe, false)
    }
    if (p.auszahlungFF) {
      if (k % 12 === 0) this.ffJahresrate(m, k, zeile)
      return
    }
    const A = this.avdReihe
    const E = this.etfReihe
    const halb = p.halbeinkuenfte(m)
    if (k === 0 && A.tkBetrag > 0) {
      A.tk = A.tkBetrag
      this.avdAuszahlen(A.tk, halb, zeile)
    }
    const rate = A.ratenplan!.rate(k, this.avd.kapital)
    A.brutto[k] += rate
    this.avdAuszahlen(rate, halb, zeile)

    if (k === 0 && E.tkBetrag > 0) E.tk = this.etfVerkaufen(E.tkBetrag, m, zeile)
    const rateE = E.ratenplan!.rate(k, this.etf.wert)
    E.brutto[k] += this.etfVerkaufen(rateE, m, zeile)
  }

  private avdAuszahlen(betrag: number, halb: boolean, zeile: Zeile<JahrAuszahlung>): void {
    if (betrag <= 0) return
    const a = this.avd.auszahlen(betrag)
    this.avdReihe.jahrBasis += a.gefoerdert + a.ertrag * (halb ? 0.5 : 1)
    zeile.avdBrutto += betrag
  }

  /** ETF-Verkauf nach FIFO; liefert die Auszahlung nach Verkaufskosten. */
  private etfVerkaufen(betrag: number, m: MonatIndex, zeile: Zeile<JahrAuszahlung>): number {
    if (betrag <= 0) return 0
    const v: Verkauf = this.etf.verkaufen(betrag)
    const kosten = this.p.etf.verkaufskosten * v.erloes
    this.etfReihe.jahrBasis += (v.erloes - v.basis - kosten) * this.stpfl
    zeile.etfBrutto += v.erloes - kosten
    if (kosten > 0) this.kostenBuchen(m, 0, kosten, false)
    return v.erloes - kosten
  }

  /** FF: vorschüssige Jahresrate zu Beginn jedes Auszahlungsjahres, Steuer mit festen Anteilen. */
  private ffJahresrate(m: MonatIndex, k: number, zeile: Zeile<JahrAuszahlung>): void {
    const p = this.p
    const y = jahrVon(m)
    const letztes = k + 12 >= this.n
    const zr = p.zveRuhestand(y)
    const M = p.merkmaleRuhestand(y)
    const A = this.avdReihe
    const E = this.etfReihe
    const ff = this.ff

    const avdSteuer = (brutto: number): number => {
      const sa = brutto * ff.sf
      const ut = brutto * ff.uf * ff.ugf * (ff.halb ? 0.5 : 1)
      return mehrsteuer(sa, zr, M) + mehrsteuer(ut, zr + sa, M)
    }
    const tk = k === 0 ? A.tkBetrag : 0
    const verfuegbar = Math.max(0, this.avd.kapital - tk)
    const rate = letztes ? verfuegbar : Math.min(A.ffRate, verfuegbar)
    const gesamt = tk + rate
    this.avd.auszahlen(gesamt)
    const steuerGesamt = avdSteuer(gesamt)
    const steuerRate = tk > 0 ? avdSteuer(rate) : steuerGesamt
    A.brutto[k] = rate
    A.steuer[k] = steuerRate
    if (tk > 0) {
      A.tk = tk
      A.tkSteuer = steuerGesamt - steuerRate
    }
    zeile.avdBrutto += gesamt
    zeile.avdSteuer += steuerGesamt

    // ETF
    const tke = k === 0 ? E.tkBetrag : 0
    const verfuegbarE = Math.max(0, this.etf.wert - tke)
    const rateE = letztes ? verfuegbarE : Math.min(E.ffRate, verfuegbarE)
    const vk = p.etf.verkaufskosten
    const spb = this.spbRest
    const etfSteuer = (w: number): number => {
      const steuerpflichtig = Math.max(0, (w * ff.gf - vk * w) * this.stpfl - spb)
      return kapitalertragsteuer(steuerpflichtig, zr, M, p.satzRuhestand, p.etf.guenstigerpruefung)
    }
    const wGesamt = tke + rateE
    this.etf.verkaufen(wGesamt)
    this.spbRest = Math.max(0, spb - Math.max(0, (wGesamt * ff.gf - vk * wGesamt) * this.stpfl))
    const stE = etfSteuer(wGesamt)
    const stRateE = tke > 0 ? etfSteuer(rateE) : stE
    E.brutto[k] = rateE * (1 - vk)
    E.steuer[k] = stRateE
    if (tke > 0) {
      E.tk = tke * (1 - vk)
      E.tkSteuer = stE - stRateE
    }
    zeile.etfBrutto += wGesamt * (1 - vk)
    zeile.etfSteuer += stE
    if (vk > 0) this.kostenBuchen(m, 0, vk * wGesamt, false)
  }

  private ertraegeAuszahlen(m: MonatIndex): void {
    const p = this.p
    const k = m - p.auszahlBeginn
    if (k >= this.n - 1) return
    const zeile = this.auszahlZeile(jahrVon(m))
    if (p.modellAvd === 'auszahlplan') {
      const ertrag = this.avd.kapital - this.avdNachZahlung
      if (ertrag > 0) {
        this.avdReihe.brutto[k] += ertrag
        this.avdAuszahlen(ertrag, p.halbeinkuenfte(m), zeile)
      }
    }
    if (p.modellEtf === 'auszahlplan') {
      const ertrag = this.etf.wert - this.etfNachZahlung
      if (ertrag > 0) this.etfReihe.brutto[k] += this.etfVerkaufen(ertrag, m, zeile)
    }
  }

  private wachstum(m: MonatIndex, anspar: boolean): void {
    const p = this.p
    const fA = anspar ? p.avd.faktorAnspar : p.avd.faktorAuszahlung
    const mA = anspar ? p.avd.marktAnspar : p.avd.marktAuszahlung
    const fE = anspar ? p.etf.faktorAnspar : p.etf.faktorAuszahlung
    const mE = anspar ? p.etf.marktAnspar : p.etf.marktAuszahlung
    const kostenAvd = this.avd.kapital * (mA - fA)
    const kostenEtf = this.etf.wert * (mE - fE)
    this.avd.wachsen(fA)
    this.etf.wachsen(fE)
    this.kostenBuchen(m, kostenAvd, kostenEtf, anspar)
  }

  private gebuehren(m: MonatIndex, anspar: boolean): void {
    const p = this.p
    let avd = 0
    let etf = 0
    if (anspar && p.avd.abschlussJeMonat > 0) {
      this.avd.belasten(p.avd.abschlussJeMonat)
      avd += p.avd.abschlussJeMonat
    }
    const fix = this.jahresgebuehr(m, p.avd.fixkostenJahr)
    if (fix > 0) {
      this.avd.belasten(fix)
      avd += fix
    }
    const depot = this.jahresgebuehr(m, p.etf.depotgebuehrJahr)
    if (depot > 0) {
      this.etf.entnehmen(depot)
      etf += depot
    }
    if (avd > 0 || etf > 0) this.kostenBuchen(m, avd, etf, anspar)
  }

  /** Dezember: Vorabpauschale des Jahres. */
  private vorabpauschale(jahr: number, anspar: boolean): void {
    const p = this.p
    if (p.etf.vpEigen) {
      if (!anspar && p.auszahlungFF) return
      const vp = this.etf.vorabpauschale(jahr, p.etf.basiszins)
      this.vpGesamt += vp
      this.vpOffen = vp
      if (anspar) this.ansparZeile(jahr).etfVorabpauschale += vp
      return
    }
    if (!anspar) return
    // FF: VP des ganzen Depots, im selben Jahr mit dem zvE des Jahres versteuert.
    const vp = this.etf.vorabpauschaleFF(jahr, p.etf.basiszins, this.wertJahresbeginnEtf)
    this.vpGesamt += vp
    const z = this.ansparZeile(jahr)
    z.etfVorabpauschale += vp
    const ertrag = vp * this.stpfl
    const steuerpflichtig = Math.max(0, ertrag - this.spbRest)
    this.spbRest = Math.max(0, this.spbRest - ertrag)
    const tax = kapitalertragsteuer(
      steuerpflichtig,
      p.zveAnspar(jahr),
      p.merkmaleAnspar(jahr),
      p.satzAnspar,
      p.etf.guenstigerpruefung,
    )
    if (tax > 0) {
      this.etf.entnehmen(tax)
      this.steuernAnsparEtf += tax
      z.etfSteuer += tax
    }
  }

  private schnappschussAnspar(z: Zeile<JahrAnspar>): void {
    z.avdKapital = this.avd.kapital
    z.avdKapitalGefoerdert = this.avd.G + this.avd.P
    z.avdKapitalUngefoerdert = this.avd.U
    z.etfKapital = this.etf.wert
  }

  private jahresende(jahr: number, m: MonatIndex, anspar: boolean): void {
    const p = this.p
    if (anspar) {
      // Die letzte Ansparzeile erhält ihren Stand zu Auszahlungsbeginn (nach den letzten Gutschriften).
      if (m !== p.auszahlBeginn - 1) this.schnappschussAnspar(this.ansparZeile(jahr))
      return
    }
    const zeile = this.auszahlZeile(jahr)
    if (!p.auszahlungFF) this.jahressteuern(jahr, zeile)
    zeile.avdNetto = zeile.avdBrutto - zeile.avdSteuer
    zeile.etfNetto = zeile.etfBrutto - zeile.etfSteuer
    zeile.avdKapital = this.avd.kapital
    zeile.etfKapital = this.etf.wert
  }

  /** Eigene Auszahlung: Steuern des Kalenderjahres, anteilig nach Bruttobeträgen auf die Monate verteilt. */
  private jahressteuern(jahr: number, zeile: Zeile<JahrAuszahlung>): void {
    const p = this.p
    const zr = p.zveRuhestand(jahr)
    const M = p.merkmaleRuhestand(jahr)
    const A = this.avdReihe
    const E = this.etfReihe
    const steuerAvd = A.jahrBasis > 0 ? mehrsteuer(A.jahrBasis, zr, M) : 0
    const steuerpflichtigEtf = Math.max(0, E.jahrBasis - this.spbRest)
    this.spbRest = Math.max(0, this.spbRest - Math.max(0, E.jahrBasis))
    const steuerEtf = kapitalertragsteuer(steuerpflichtigEtf, zr, M, p.satzRuhestand, p.etf.guenstigerpruefung)
    A.jahrBasis = 0
    E.jahrBasis = 0
    this.verteilen(A, jahr, steuerAvd)
    this.verteilen(E, jahr, steuerEtf)
    zeile.avdSteuer = steuerAvd
    zeile.etfSteuer = steuerEtf
  }

  private verteilen(r: Auszahlreihe, jahr: number, steuerJahr: number): void {
    if (steuerJahr === 0) return
    const p = this.p
    const von = Math.max(0, jahr * 12 - p.auszahlBeginn)
    const bis = Math.min(this.n - 1, jahr * 12 + 11 - p.auszahlBeginn)
    const tkImJahr = von === 0 ? r.tk : 0
    let summe = tkImJahr
    for (let k = von; k <= bis; k++) summe += r.brutto[k]!
    if (summe <= 0) {
      r.steuer[von] = r.steuer[von]! + steuerJahr
      return
    }
    for (let k = von; k <= bis; k++) r.steuer[k] = r.steuer[k]! + (steuerJahr * r.brutto[k]!) / summe
    if (tkImJahr > 0) r.tkSteuer += (steuerJahr * tkImJahr) / summe
  }

  // ---------------------------------------------------------------- Ergebnis

  private kennzahlen(r: Auszahlreihe, cf: Zahlungsstrom, avd: boolean): Kennzahlen {
    const p = this.p
    const n = this.n
    const start = p.auszahlBeginn
    const t0 = start - p.startMonat
    let ersteJahr = 0
    let ersteJahrReal = 0
    let summe = 0
    let summeReal = 0
    const tkNetto = r.tk - r.tkSteuer
    const piStart = p.preisindex(jahrVon(start))
    if (r.tk > 0) cf.buchen(t0, tkNetto)
    for (let k = 0; k < n; k++) {
      const netto = r.brutto[k]! - r.steuer[k]!
      const pi = p.preisindex(jahrVon(start + k))
      if (k < 12) {
        ersteJahr += netto
        ersteJahrReal += netto / pi
      }
      summe += netto
      summeReal += netto / pi
      cf.buchen(t0 + k, netto)
    }
    const kapital = avd ? this.kapitalAvd0 : this.kapitalEtf0
    const zul: Zulagen = avd ? { ...this.zulagenGesamt } : leereZulagen()
    const ersparnis = avd ? this.ersparnisGesamt : 0
    const kosten = avd ? this.kostenAvd : this.kostenEtf
    let steuernAuszahlung = 0
    for (const z of this.auszahlung.values()) steuernAuszahlung += avd ? z.avdSteuer : z.etfSteuer
    return {
      kapitalRentenbeginn: kapital,
      kapitalRentenbeginnReal: kapital / piStart,
      eigenbeitraege: this.eigenGesamt,
      zulagen: zul,
      steuerersparnis: ersparnis,
      erstattungAusgezahlt: avd ? this.erstattungAusgezahlt : 0,
      foerderquote: avd && this.eigenGesamt > 0 ? (zul.summe + ersparnis) / this.eigenGesamt : 0,
      steuernAnspar: avd ? 0 : this.steuernAnsparEtf,
      steuernAuszahlung,
      kostenAnspar: kosten.anspar,
      kostenAuszahlung: kosten.auszahlung,
      teilkapitalNetto: tkNetto,
      nettoMonatErstesJahr: ersteJahr / 12,
      nettoMonatErstesJahrReal: ersteJahrReal / 12,
      nettoMonatDurchschnitt: n > 0 ? summe / n : 0,
      summeNetto: summe + tkNetto,
      summeNettoReal: summeReal + tkNetto / piStart,
      renditeEigenesGeld: internerZinsfuss(cf),
    }
  }

  private ergebnis(): Ergebnis {
    const p = this.p
    const avd = this.kennzahlen(this.avdReihe, this.cfAvd, true)
    const etf = this.kennzahlen(this.etfReihe, this.cfEtf, false)
    const anspar = [...this.anspar.values()].sort((a, b) => a.jahr - b.jahr)
    const auszahlung = [...this.auszahlung.values()].sort((a, b) => a.jahr - b.jahr)
    const vorsprungMonat = avd.nettoMonatErstesJahr - etf.nettoMonatErstesJahr
    return {
      meta: {
        rechtsstand: RECHTSSTAND,
        ffKompatibel: Object.values(p.s).every((v) => !v),
        beginn: formatMonat(p.startMonat),
        auszahlungsbeginn: formatMonat(p.auszahlBeginn),
        auszahlungsende: formatMonat(p.auszahlEnde),
        ansparMonate: p.auszahlBeginn - p.startMonat,
        auszahlMonate: this.n,
      },
      hinweise: erstelleHinweise(p, this.diagnose),
      anspar,
      auszahlung,
      avd,
      etf,
      vergleich: {
        vorsprungMonat,
        vorsprungProzent: etf.nettoMonatErstesJahr !== 0 ? vorsprungMonat / etf.nettoMonatErstesJahr : 0,
        vorsprungSummeReal: avd.summeNettoReal - etf.summeNettoReal,
      },
    }
  }
}
