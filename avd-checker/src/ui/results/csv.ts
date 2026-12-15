/**
 * CSV-Export der Jahrestabelle: Semikolon als Trenner, Dezimalkomma, keine Tausenderpunkte,
 * UTF-8 mit BOM (damit Excel Umlaute richtig liest).
 */
import type { Ergebnis } from '../../model/ergebnis'
import type { Wertart } from '../charts/daten'
import { type Spalte, type SpaltenArt, zellwert } from './spalten'

function zahlCsv(art: SpaltenArt, v: number | null): string {
  if (v === null) return ''
  switch (art) {
    case 'jahr':
    case 'ganz':
      return String(Math.round(v))
    case 'geld':
      return v.toFixed(2).replace('.', ',')
    case 'prozent':
      return (v * 100).toFixed(2).replace('.', ',')
    case 'index':
      return v.toFixed(4).replace('.', ',')
  }
}

function feld(text: string): string {
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function kopf(s: { titel: string; art: SpaltenArt }, art: Wertart): string {
  if (s.art === 'geld') return `${s.titel} (Euro${art === 'real' ? ', heutige Kaufkraft' : ', nominal'})`
  if (s.art === 'prozent') return `${s.titel} (%)`
  return s.titel
}

export function csvText<Z extends { preisindex: number }>(
  spalten: readonly Spalte<Z>[],
  zeilen: readonly Z[],
  e: Ergebnis,
  art: Wertart,
): string {
  const linien = [spalten.map((s) => feld(kopf(s, art))).join(';')]
  zeilen.forEach((z, i) => {
    linien.push(spalten.map((s) => feld(zahlCsv(s.art, zellwert(s, z, i, e, art)))).join(';'))
  })
  return `﻿${linien.join('\r\n')}\r\n`
}
