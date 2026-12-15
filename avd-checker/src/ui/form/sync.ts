/**
 * Abhängige Werte mitführen, solange sie noch „im Gleichschritt“ sind:
 * - Kirchensteuer und Veranlagung im Ruhestand folgen der Ansparphase (KONZEPT 4.4: „wie Ansparphase“),
 * - die erste Ruhestandsphase beginnt mit der Auszahlung,
 * - erste Einkommens- und Beitragsphase beginnen mit dem Vertragsbeginn.
 * Hat die Person die Werte im Expertenmodus getrennt eingestellt, bleibt alles, wie es ist.
 */
import type { Eingabe } from '../../model/eingabe'

export function setzeKirchensteuer(d: Eingabe, v: 0 | 8 | 9): void {
  if (d.auszahlung.ruhestand.kirchensteuer === d.einkommen.kirchensteuer) d.auszahlung.ruhestand.kirchensteuer = v
  d.einkommen.kirchensteuer = v
}

export function setzeVeranlagung(d: Eingabe, v: 'einzeln' | 'zusammen'): void {
  if (d.auszahlung.ruhestand.veranlagung === d.einkommen.veranlagung) d.auszahlung.ruhestand.veranlagung = v
  d.einkommen.veranlagung = v
}

export function setzeAuszahlungsalter(d: Eingabe, v: number): void {
  const phasen = d.auszahlung.ruhestand.phasen
  const gueltig = Number.isInteger(v) && v >= 50 && v <= 100
  if (gueltig && phasen.length === 1 && phasen[0].abAlter === d.person.auszahlungAbAlter) phasen[0].abAlter = v
  d.person.auszahlungAbAlter = v
}

function jahrAus(monat: string): number | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monat)
  return m ? Number(m[1]) : null
}

export function setzeVertragsbeginn(d: Eingabe, v: string): void {
  const alt = jahrAus(d.person.vertragsbeginn)
  const neu = jahrAus(v)
  if (alt !== null && neu !== null && neu >= 2026 && neu <= 2100) {
    const e0 = d.einkommen.phasen[0]
    if (e0 && e0.abJahr === alt) e0.abJahr = neu
    const b0 = d.avd.beitragsphasen[0]
    if (b0 && b0.abJahr === alt) b0.abJahr = neu
  }
  d.person.vertragsbeginn = v
}
