/**
 * Monat und Jahr als zwei Felder ('JJJJ-MM'). Robuster als type=month,
 * das Safari und Firefox am Desktop nur als Textfeld anbieten.
 */
import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { MONATSNAMEN } from '../format'
import { feldId } from '../state/sektionen'
import { beschreibung, FeldFehler, type Breite } from './FeldRahmen'
import { useFehlerText } from './kontext'

interface MonatFeldProps {
  pfad: string
  label: ComponentChildren
  /** 'JJJJ-MM' */
  wert: string
  onWert: (s: string) => void
  hilfe?: ComponentChildren
  breite?: Breite
}

function zerlege(wert: string): { monat: string; jahr: string } {
  const m = /^(\d{4})-(\d{2})/.exec(wert)
  return m ? { monat: m[2], jahr: m[1] } : { monat: '', jahr: '' }
}

export function MonatFeld({ pfad, label, wert, onWert, hilfe, breite = 'voll' }: MonatFeldProps) {
  const id = feldId(pfad)
  const fehler = useFehlerText(pfad)
  const [teile, setTeile] = useState(() => zerlege(wert))

  useEffect(() => {
    const z = zerlege(wert)
    if (z.monat && z.jahr) setTeile(z)
  }, [wert])

  const melde = (monat: string, jahr: string) => {
    setTeile({ monat, jahr })
    onWert(`${jahr.trim()}-${monat}`)
  }
  const beschr = beschreibung(id, fehler, hilfe)

  return (
    <fieldset class={`feld feld--${breite} feld--gruppe${fehler ? ' feld--fehler' : ''}`}>
      <legend class="feld__label">{label}</legend>
      <div class="monat">
        <label class="sr-only" for={`${id}-monat`}>
          Monat
        </label>
        <select
          id={`${id}-monat`}
          class="eingabe__feld eingabe__feld--auswahl monat__monat"
          value={teile.monat}
          aria-invalid={fehler ? 'true' : undefined}
          aria-describedby={beschr}
          onChange={(ev) => melde(ev.currentTarget.value, teile.jahr)}
        >
          <option value="" disabled>
            Monat
          </option>
          {MONATSNAMEN.map((name, i) => (
            <option key={name} value={String(i + 1).padStart(2, '0')}>
              {name}
            </option>
          ))}
        </select>
        <label class="sr-only" for={id}>
          Jahr
        </label>
        <input
          id={id}
          class="eingabe__feld eingabe__feld--zahl monat__jahr"
          type="text"
          inputMode="numeric"
          autocomplete="off"
          maxLength={4}
          placeholder="JJJJ"
          value={teile.jahr}
          aria-invalid={fehler ? 'true' : undefined}
          aria-describedby={beschr}
          onInput={(ev) => melde(teile.monat, ev.currentTarget.value)}
        />
      </div>
      {fehler ? <FeldFehler id={id} text={fehler} /> : null}
      {hilfe ? (
        <p class="feld__hilfe" id={`${id}-hilfe`}>
          {hilfe}
        </p>
      ) : null}
    </fieldset>
  )
}
