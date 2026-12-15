/** Gemeinsamer Zugriff der Formularfelder auf Entwurf, Fehler und Änderungsfunktion. */
import { createContext } from 'preact'
import { useContext } from 'preact/hooks'
import type { Eingabe } from '../../model/eingabe'
import { meldung, type FehlerListe } from '../state/pruefung'

export interface FormularWerte {
  entwurf: Eingabe
  fehler: FehlerListe
  /** Ändert den Entwurf über eine Mutationsfunktion auf einer Kopie. */
  aendere: (aenderung: (e: Eingabe) => void) => void
  experte: boolean
}

export const FormularKontext = createContext<FormularWerte | null>(null)

export function useFormular(): FormularWerte {
  const w = useContext(FormularKontext)
  if (!w) throw new Error('Formularfeld außerhalb des Formulars')
  return w
}

/** Fehlertext für das Feld mit diesem Pfad (oder null). */
export function useFehlerText(pfad: string, einheit = '', nachkomma = 2): string | null {
  const { fehler } = useFormular()
  const f = fehler.get(pfad)
  return f ? meldung(f, einheit, nachkomma) : null
}

/** Wie useFehlerText, aber auch außerhalb des Formulars oder ohne Pfad nutzbar. */
export function useFehlerTextOptional(pfad: string | undefined, einheit = '', nachkomma = 2): string | null {
  const w = useContext(FormularKontext)
  if (!pfad || !w) return null
  const f = w.fehler.get(pfad)
  return f ? meldung(f, einheit, nachkomma) : null
}

/** Anzahl der Fehler unterhalb eines Pfads, z. B. 'kinder.liste.0'. */
export function fehlerUnter(fehler: FehlerListe, praefix: string): number {
  let n = 0
  for (const k of fehler.keys()) if (k === praefix || k.startsWith(`${praefix}.`)) n++
  return n
}
