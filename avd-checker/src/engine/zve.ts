/**
 * Schätzung des zu versteuernden Einkommens aus dem Bruttogehalt (gesetzlich versicherte Arbeitnehmer).
 *
 * zvE = Brutto − Werbungskosten-Pauschbetrag − Sonderausgaben-Pauschbetrag − RV-Beitrag (AN)
 *       − sonstige Vorsorgeaufwendungen − weitere Abzüge,   mindestens 0.
 *
 * Basisvorsorge (KV/PV) = [(KV 7,3 % + ½ Zusatzbeitrag) × (1 − 4 % Krankengeldanteil) + PV-Satz] × min(Brutto, BBG KV)
 * Sonstige Vorsorge     = max(Basisvorsorge, min(1.900 €, Basisvorsorge + AV 1,3 % × min(Brutto, BBG RV) + Krankengeldanteil))
 * PV-Satz (AN)          = 1,8 % + 0,6 % Kinderlosenzuschlag (ab 23, kein Kind) − 0,25 % je Kind unter 25 vom 2. bis 5. Kind
 *
 * Euro-Grenzen (Pauschbeträge, BBG, Höchstbetrag) werden mit demselben Faktor fortgeschrieben wie der Tarif.
 */
import { BRUTTO_ZU_ZVE_2026 as B } from '../model/recht'

export interface BruttoKontext {
  /** Alter am Jahresende. */
  alter: number
  /** Kinder, die bis zu diesem Jahr geboren sind (für den Kinderlosenzuschlag). */
  kinderGeboren: number
  /** Davon unter 25 Jahre (für den Beitragsabschlag ab dem 2. Kind). */
  kinderUnter25: number
  /** Fortschreibungsfaktor der Euro-Grenzen (1 = Werte 2026). */
  f: number
}

export function pvSatzArbeitnehmer(k: Pick<BruttoKontext, 'alter' | 'kinderGeboren' | 'kinderUnter25'>): number {
  const zuschlag = k.alter >= B.pvKinderlosenzuschlagAbAlter && k.kinderGeboren === 0 ? B.pvKinderlosenzuschlag : 0
  const abschlag = B.pvAbschlagJeKind * Math.max(0, Math.min(k.kinderUnter25, 5) - 1)
  return B.pvSatzArbeitnehmer + zuschlag - abschlag
}

export function bruttoZuZve(brutto: number, weitereAbzuege: number, k: BruttoKontext): number {
  const rvBasis = Math.min(brutto, B.bbgRente * k.f)
  const kvBasis = Math.min(brutto, B.bbgKranken * k.f)
  const kvSatz = B.kvSatzArbeitnehmer + B.kvZusatzbeitragDurchschnitt / 2
  const basisvorsorge = (kvSatz * (1 - B.kvKrankengeldAbschlag) + pvSatzArbeitnehmer(k)) * kvBasis
  const krankengeldAnteil = kvSatz * B.kvKrankengeldAbschlag * kvBasis
  const arbeitslosen = B.avSatzArbeitnehmer * rvBasis
  const sonstige = Math.max(
    basisvorsorge,
    Math.min(B.hoechstbetragSonstigeVorsorge * k.f, basisvorsorge + arbeitslosen + krankengeldAnteil),
  )
  const zve =
    brutto -
    B.werbungskostenPauschbetrag * k.f -
    B.sonderausgabenPauschbetrag * k.f -
    B.rvSatzArbeitnehmer * rvBasis -
    sonstige -
    weitereAbzuege
  return Math.max(0, zve)
}
