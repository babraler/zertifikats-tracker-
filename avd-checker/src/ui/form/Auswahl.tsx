/**
 * Auswahl aus wenigen Möglichkeiten als Radiogruppe: kompakt als Segmente
 * oder als Karten mit einem erklärenden Satz je Möglichkeit.
 */
import type { ComponentChildren } from 'preact'
import { useId } from 'preact/hooks'
import { feldId } from '../state/sektionen'
import { beschreibung, FeldFehler, type Breite } from './FeldRahmen'
import { useFehlerTextOptional } from './kontext'

export interface Option<T> {
  wert: T
  label: ComponentChildren
  beschreibung?: ComponentChildren
}

interface AuswahlProps<T extends string | number> {
  /** Pfadschlüssel (für Fehler und Sprungziel); ohne Pfad nur eine lokale Auswahl. */
  pfad?: string
  label: ComponentChildren
  optionen: readonly Option<T>[]
  wert: T
  onWert: (w: T) => void
  hilfe?: ComponentChildren
  stil?: 'segmente' | 'karten'
  breite?: Breite
  /** Beschriftung nur für Screenreader (z. B. in Werkzeugleisten). */
  labelVersteckt?: boolean
}

export function Auswahl<T extends string | number>({
  pfad,
  label,
  optionen,
  wert,
  onWert,
  hilfe,
  stil = 'segmente',
  breite = 'voll',
  labelVersteckt = false,
}: AuswahlProps<T>) {
  const lokal = useId()
  const id = pfad ? feldId(pfad) : `auswahl-${lokal}`
  const fehler = useFehlerTextOptional(pfad)
  const beschr = beschreibung(id, fehler, hilfe)

  return (
    <fieldset
      class={`feld feld--${breite} feld--gruppe${fehler ? ' feld--fehler' : ''}`}
      aria-describedby={beschr}
    >
      <legend class={labelVersteckt ? 'sr-only' : 'feld__label'}>{label}</legend>
      <div class={stil === 'karten' ? 'karten' : 'segmente'} role="presentation">
        {optionen.map((o, i) => {
          const optId = i === 0 ? id : `${id}-${i}`
          const gewaehlt = o.wert === wert
          return (
            <label key={String(o.wert)} class={`${stil === 'karten' ? 'karte' : 'segment'}${gewaehlt ? ' ist-gewaehlt' : ''}`}>
              <input
                id={optId}
                class={stil === 'karten' ? 'karte__radio' : 'sr-only segment__radio'}
                type="radio"
                name={id}
                value={String(o.wert)}
                checked={gewaehlt}
                aria-describedby={o.beschreibung ? `${optId}-text` : undefined}
                onChange={() => onWert(o.wert)}
              />
              {stil === 'karten' ? (
                <span class="karte__inhalt">
                  <span class="karte__titel">{o.label}</span>
                  {o.beschreibung ? (
                    <span class="karte__text" id={`${optId}-text`}>
                      {o.beschreibung}
                    </span>
                  ) : null}
                </span>
              ) : (
                <span class="segment__text">{o.label}</span>
              )}
            </label>
          )
        })}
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
