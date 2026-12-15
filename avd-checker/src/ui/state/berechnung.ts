/**
 * Ruft den Rechenkern verzögert auf und behält das letzte gültige Ergebnis.
 * Fehler des Rechenkerns werden abgefangen und als Text weitergegeben.
 */
import { useEffect, useRef, useState } from 'preact/hooks'
import { berechne, ffBruecke } from '../../engine'
import type { Eingabe } from '../../model/eingabe'
import type { BrueckenSchritt, Ergebnis } from '../../model/ergebnis'
import { BRUECKEN_VERZOEGERUNG_MS, RECHEN_VERZOEGERUNG_MS } from '../config'

export interface Berechnung {
  /** Letztes erfolgreich berechnetes Ergebnis (bleibt bei Fehlern sichtbar). */
  ergebnis: Ergebnis | null
  /** Eingabe, zu der `ergebnis` gehört. */
  eingabe: Eingabe | null
  /** Fehlermeldung des letzten Rechenversuchs. */
  fehler: string | null
  /** Eine neue Berechnung steht an. */
  rechnet: boolean
  /** Dauer der letzten Berechnung in ms. */
  dauerMs: number | null
}

/** Nur rechenrelevante Teile: Profilname und Darstellung ändern das Ergebnis nicht. */
export function rechenSchluessel(e: Eingabe): string {
  return JSON.stringify({ ...e, profilName: '', darstellung: null })
}

export function fehlertext(e: unknown): string {
  if (e instanceof Error && e.message) return e.message
  if (typeof e === 'string' && e) return e
  return 'Unbekannter Fehler'
}

export function useBerechnung(gueltig: Eingabe | null): Berechnung {
  const [zustand, setZustand] = useState<Berechnung>({
    ergebnis: null,
    eingabe: null,
    fehler: null,
    rechnet: gueltig !== null,
    dauerMs: null,
  })
  const schluessel = gueltig ? rechenSchluessel(gueltig) : null
  const zuletzt = useRef<string | null>(null)
  const aktuell = useRef(gueltig)
  aktuell.current = gueltig
  const erstesMal = useRef(true)

  useEffect(() => {
    if (schluessel === null || schluessel === zuletzt.current) return
    setZustand((z) => (z.rechnet ? z : { ...z, rechnet: true }))
    const warten = erstesMal.current ? 0 : RECHEN_VERZOEGERUNG_MS
    erstesMal.current = false
    const t = setTimeout(() => {
      const eingabe = aktuell.current
      if (!eingabe) return
      zuletzt.current = schluessel
      const start = performance.now()
      try {
        const ergebnis = berechne(eingabe)
        setZustand({ ergebnis, eingabe, fehler: null, rechnet: false, dauerMs: performance.now() - start })
      } catch (err) {
        setZustand((z) => ({ ...z, fehler: fehlertext(err), rechnet: false }))
      }
    }, warten)
    return () => clearTimeout(t)
  }, [schluessel])

  // Ungültige Eingabe: nichts rechnen, aber den Ladezustand beenden.
  useEffect(() => {
    if (schluessel === null) setZustand((z) => (z.rechnet ? { ...z, rechnet: false } : z))
  }, [schluessel])

  return zustand
}

export interface Bruecke {
  schritte: BrueckenSchritt[] | null
  fehler: string | null
  rechnet: boolean
}

/** Überleitung Finanzfluss → eigenes Ergebnis. Rechnet nur, solange `aktiv` (aufgeklappt). */
export function useBruecke(gueltig: Eingabe | null, aktiv: boolean): Bruecke {
  const [zustand, setZustand] = useState<Bruecke>({ schritte: null, fehler: null, rechnet: false })
  const schluessel = gueltig && aktiv ? rechenSchluessel(gueltig) : null
  const zuletzt = useRef<string | null>(null)
  const aktuell = useRef(gueltig)
  aktuell.current = gueltig

  useEffect(() => {
    if (schluessel === null || schluessel === zuletzt.current) return
    setZustand((z) => ({ ...z, rechnet: true }))
    const t = setTimeout(
      () => {
        const eingabe = aktuell.current
        if (!eingabe) return
        zuletzt.current = schluessel
        try {
          setZustand({ schritte: ffBruecke(eingabe), fehler: null, rechnet: false })
        } catch (err) {
          setZustand((z) => ({ ...z, fehler: fehlertext(err), rechnet: false }))
        }
      },
      zustand.schritte ? BRUECKEN_VERZOEGERUNG_MS : 30,
    )
    return () => clearTimeout(t)
  }, [schluessel])

  return zustand
}
