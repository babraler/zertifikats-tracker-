/**
 * Zahlenfeld mit deutscher Schreibweise („1.234,5“) und Einheit im Feld.
 * Während der Eingabe bleibt der Text unangetastet; ungültige Eingaben werden als NaN
 * weitergegeben, damit die Prüfung den Fehler direkt am Feld meldet.
 */
import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { feldId } from '../state/sektionen'
import { leseZahl, zahlFuerFeld } from '../zahl'
import { beschreibung, FeldRahmen, type Breite } from './FeldRahmen'
import { useFehlerText } from './kontext'

export interface ZahlFeldProps {
  pfad: string
  label: ComponentChildren
  wert: number
  onWert: (n: number) => void
  /** Sichtbare Einheit im Feld, z. B. '€', '%', '€/Monat'. */
  einheit?: string
  /** Einheit für Screenreader, z. B. 'in Euro pro Monat'. */
  einheitSr?: string
  hilfe?: ComponentChildren
  nachkomma?: number
  gruppieren?: boolean
  /** Schrittweite für Pfeil hoch/runter. */
  schritt?: number
  breite?: Breite
  deaktiviert?: boolean
  /** ID eines weiteren erklärenden Textes außerhalb des Felds. */
  beschriebenVon?: string
}

export function ZahlFeld({
  pfad,
  label,
  wert,
  onWert,
  einheit,
  einheitSr,
  hilfe,
  nachkomma = 2,
  gruppieren = true,
  schritt,
  breite = 'halb',
  deaktiviert = false,
  beschriebenVon,
}: ZahlFeldProps) {
  const id = feldId(pfad)
  const fehler = useFehlerText(pfad, einheit ?? '', nachkomma)
  const format = { nachkomma, gruppieren }
  const [text, setText] = useState(() => zahlFuerFeld(wert, format))
  const [fokus, setFokus] = useState(false)

  // Werte von außen (Profilwechsel, Zurücksetzen) übernehmen, solange das Feld nicht bearbeitet wird.
  useEffect(() => {
    if (!fokus && Number.isFinite(wert)) setText(zahlFuerFeld(wert, format))
  }, [wert, fokus])

  const ganzzahlig = nachkomma === 0
  const schritte = (richtung: 1 | -1) => {
    if (!schritt || !Number.isFinite(wert)) return
    const neu = Math.round((wert + richtung * schritt) * 10 ** nachkomma) / 10 ** nachkomma
    onWert(neu)
    setText(zahlFuerFeld(neu, format))
  }

  return (
    <FeldRahmen id={id} label={label} labelSr={einheitSr} hilfe={hilfe} fehler={fehler} breite={breite}>
      <div class={`eingabe${einheit ? ' eingabe--einheit' : ''}`}>
        <input
          id={id}
          class="eingabe__feld eingabe__feld--zahl"
          type="text"
          inputMode={ganzzahlig ? 'numeric' : 'decimal'}
          autocomplete="off"
          spellcheck={false}
          value={text}
          disabled={deaktiviert}
          aria-invalid={fehler ? 'true' : undefined}
          aria-describedby={[beschreibung(id, fehler, hilfe), beschriebenVon].filter(Boolean).join(' ') || undefined}
          onFocus={() => setFokus(true)}
          onBlur={() => {
            setFokus(false)
            if (Number.isFinite(wert)) setText(zahlFuerFeld(wert, format))
          }}
          onInput={(ev) => {
            const t = ev.currentTarget.value
            setText(t)
            onWert(leseZahl(t))
          }}
          onKeyDown={(ev) => {
            if (ev.key === 'ArrowUp') {
              ev.preventDefault()
              schritte(1)
            } else if (ev.key === 'ArrowDown') {
              ev.preventDefault()
              schritte(-1)
            }
          }}
        />
        {einheit ? (
          <span class="eingabe__einheit" aria-hidden="true">
            {einheit}
          </span>
        ) : null}
      </div>
    </FeldRahmen>
  )
}
