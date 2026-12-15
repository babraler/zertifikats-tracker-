import type { ComponentChildren } from 'preact'
import { feldId } from '../state/sektionen'
import { beschreibung, FeldFehler, FeldRahmen, type Breite } from './FeldRahmen'
import { useFehlerText, useFehlerTextOptional } from './kontext'

interface SchalterProps {
  pfad: string
  label: ComponentChildren
  wert: boolean
  onWert: (b: boolean) => void
  hilfe?: ComponentChildren
  breite?: Breite
}

/** Ja/Nein-Einstellung als Kontrollkästchen mit Beschriftung rechts daneben. */
export function Schalter({ pfad, label, wert, onWert, hilfe, breite = 'voll' }: SchalterProps) {
  const id = feldId(pfad)
  const fehler = useFehlerTextOptional(pfad)
  return (
    <div class={`feld feld--${breite} feld--schalter${fehler ? ' feld--fehler' : ''}`}>
      <div class="schalter">
        <input
          id={id}
          class="schalter__box"
          type="checkbox"
          checked={wert}
          aria-describedby={beschreibung(id, fehler, hilfe)}
          onChange={(ev) => onWert(ev.currentTarget.checked)}
        />
        <label class="schalter__label" for={id}>
          {label}
        </label>
      </div>
      {fehler ? <FeldFehler id={id} text={fehler} /> : null}
      {hilfe ? (
        <p class="feld__hilfe" id={`${id}-hilfe`}>
          {hilfe}
        </p>
      ) : null}
    </div>
  )
}

interface ListenAuswahlProps<T extends string> {
  pfad: string
  label: ComponentChildren
  optionen: readonly { wert: T; label: string }[]
  wert: T
  onWert: (w: T) => void
  hilfe?: ComponentChildren
  breite?: Breite
}

/** Auswahlliste für Einstellungen mit mehreren oder langen Möglichkeiten. */
export function ListenAuswahl<T extends string>({ pfad, label, optionen, wert, onWert, hilfe, breite = 'voll' }: ListenAuswahlProps<T>) {
  const id = feldId(pfad)
  const fehler = useFehlerText(pfad)
  return (
    <FeldRahmen id={id} label={label} hilfe={hilfe} fehler={fehler} breite={breite}>
      <div class="eingabe">
        <select
          id={id}
          class="eingabe__feld eingabe__feld--auswahl"
          value={wert}
          aria-invalid={fehler ? 'true' : undefined}
          aria-describedby={beschreibung(id, fehler, hilfe)}
          onChange={(ev) => onWert(ev.currentTarget.value as T)}
        >
          {optionen.map((o) => (
            <option key={o.wert} value={o.wert}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
    </FeldRahmen>
  )
}
