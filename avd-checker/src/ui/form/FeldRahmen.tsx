/** Beschriftung, Fehler und Hilfetext eines Eingabefelds. */
import type { ComponentChildren } from 'preact'
import { Icon } from '../components/Icon'

export type Breite = 'voll' | 'halb'

interface FeldRahmenProps {
  id: string
  label: ComponentChildren
  /** Zusatz nur für Screenreader, z. B. die Einheit „in Euro pro Jahr“. */
  labelSr?: string
  hilfe?: ComponentChildren
  fehler?: string | null
  breite?: Breite
  children: ComponentChildren
}

/** IDs für aria-describedby: zuerst der Fehler, dann der Hilfetext. */
export function beschreibung(id: string, fehler?: string | null, hilfe?: ComponentChildren): string | undefined {
  const ids = [fehler ? `${id}-fehler` : '', hilfe ? `${id}-hilfe` : ''].filter(Boolean)
  return ids.length ? ids.join(' ') : undefined
}

export function FeldFehler({ id, text }: { id: string; text: string }) {
  return (
    <p class="feld__fehler" id={`${id}-fehler`}>
      <Icon name="fehler" groesse={16} />
      <span>{text}</span>
    </p>
  )
}

export function FeldRahmen({ id, label, labelSr, hilfe, fehler, breite = 'voll', children }: FeldRahmenProps) {
  return (
    <div class={`feld feld--${breite}${fehler ? ' feld--fehler' : ''}`}>
      <label class="feld__label" for={id}>
        {label}
        {labelSr ? <span class="sr-only"> {labelSr}</span> : null}
      </label>
      {children}
      {fehler ? <FeldFehler id={id} text={fehler} /> : null}
      {hilfe ? (
        <p class="feld__hilfe" id={`${id}-hilfe`}>
          {hilfe}
        </p>
      ) : null}
    </div>
  )
}
