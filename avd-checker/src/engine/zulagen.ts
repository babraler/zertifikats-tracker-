/**
 * Zulagen (§§ 84–86 EStG) und Günstigerprüfung (§ 10a EStG).
 *
 * Alle Euro-Beträge des Gesetzes werden mit dem Faktor g (Förderbeträge-Dynamik, Standard 1) skaliert.
 * - Unter 120 € Beitrag: keine Zulagen, kein Sonderausgabenabzug.
 * - Förderfähig F = min(Beitrag, 1.800 €).
 * - Grundzulage = 50 % bis 360 € + 25 % von 360 € bis 1.800 € (höchstens 540 €).
 * - Kinderzulage je Kind = min(F, 300 €).
 * - Berufseinsteigerbonus 200 € (die Bedingungen prüft der Aufrufer).
 * - Steuerersparnis = max(0, Steuer(zvE) − Steuer(zvE − Abzug) − angerechnete Zulagen),
 *   Abzug = F + Zulagen (eigenes Modell inkl. Bonus; FF ohne Bonus).
 */
import { FOERDERUNG as F } from '../model/recht'

export interface ZulagenAnspruch {
  grund: number
  bonus: number
  kinder: number
  summe: number
  /** Förderfähiger (geförderter) Beitrag, 0 unter der Mindestgrenze. */
  foerderfaehig: number
}

export const KEINE_ZULAGEN: ZulagenAnspruch = { grund: 0, bonus: 0, kinder: 0, summe: 0, foerderfaehig: 0 }

export function zulagen(beitrag: number, g: number, kinder: number, bonus: boolean): ZulagenAnspruch {
  if (beitrag < F.mindesteigenbeitrag * g) return KEINE_ZULAGEN
  const foerderfaehig = Math.min(beitrag, F.grundzulageStufe2Bis * g)
  const stufe1 = F.grundzulageStufe1Bis * g
  const grund =
    Math.min(beitrag, stufe1) * F.grundzulageStufe1Satz + Math.max(0, foerderfaehig - stufe1) * F.grundzulageStufe2Satz
  const kinderzulage = kinder * Math.min(foerderfaehig * F.kinderzulageSatz, F.kinderzulageMax * g)
  const bonusBetrag = bonus ? F.berufseinsteigerbonus * g : 0
  return { grund, bonus: bonusBetrag, kinder: kinderzulage, summe: grund + kinderzulage + bonusBetrag, foerderfaehig }
}

/**
 * Günstigerprüfung: Steuerersparnis des Sonderausgabenabzugs, soweit sie die Zulagen übersteigt.
 * `bonusImAbzug`: Bonus zählt als Teil der Grundzulage zum Abzug und zur Anrechnung (Gesetz); FF lässt ihn weg.
 */
export function steuerersparnis(
  zve: number,
  z: ZulagenAnspruch,
  bonusImAbzug: boolean,
  steuer: (zve: number) => number,
): number {
  if (z.foerderfaehig <= 0) return 0
  const grund = z.grund + (bonusImAbzug ? z.bonus : 0)
  const abzug = z.foerderfaehig + grund + z.kinder
  return Math.max(0, steuer(zve) - steuer(Math.max(0, zve - abzug)) - grund - z.kinder)
}
