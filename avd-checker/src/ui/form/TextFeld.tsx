import type { ComponentChildren } from 'preact'
import { feldId } from '../state/sektionen'
import { beschreibung, FeldRahmen, type Breite } from './FeldRahmen'
import { useFehlerText } from './kontext'

interface TextFeldProps {
  pfad: string
  label: ComponentChildren
  wert: string
  onWert: (s: string) => void
  hilfe?: ComponentChildren
  breite?: Breite
  maxLaenge?: number
  platzhalter?: string
}

export function TextFeld({ pfad, label, wert, onWert, hilfe, breite = 'voll', maxLaenge, platzhalter }: TextFeldProps) {
  const id = feldId(pfad)
  const fehler = useFehlerText(pfad)
  return (
    <FeldRahmen id={id} label={label} hilfe={hilfe} fehler={fehler} breite={breite}>
      <div class="eingabe">
        <input
          id={id}
          class="eingabe__feld"
          type="text"
          autocomplete="off"
          value={wert}
          maxLength={maxLaenge}
          placeholder={platzhalter}
          aria-invalid={fehler ? 'true' : undefined}
          aria-describedby={beschreibung(id, fehler, hilfe)}
          onInput={(ev) => onWert(ev.currentTarget.value)}
        />
      </div>
    </FeldRahmen>
  )
}

interface DatumFeldProps {
  pfad: string
  label: ComponentChildren
  /** 'JJJJ-MM-TT' */
  wert: string
  onWert: (s: string) => void
  hilfe?: ComponentChildren
  breite?: Breite
  min?: string
  max?: string
}

/** Datumsfeld (type=date liefert immer 'JJJJ-MM-TT', angezeigt im Format des Browsers). */
export function DatumFeld({ pfad, label, wert, onWert, hilfe, breite = 'halb', min, max }: DatumFeldProps) {
  const id = feldId(pfad)
  const fehler = useFehlerText(pfad)
  return (
    <FeldRahmen id={id} label={label} hilfe={hilfe} fehler={fehler} breite={breite}>
      <div class="eingabe">
        <input
          id={id}
          class="eingabe__feld eingabe__feld--datum"
          type="date"
          value={wert}
          min={min}
          max={max}
          aria-invalid={fehler ? 'true' : undefined}
          aria-describedby={beschreibung(id, fehler, hilfe)}
          onInput={(ev) => onWert(ev.currentTarget.value)}
          onChange={(ev) => onWert(ev.currentTarget.value)}
        />
      </div>
    </FeldRahmen>
  )
}
