/** Aufklappbarer Formularabschnitt (details/summary) mit Kurzfassung der aktuellen Werte. */
import type { ComponentChildren } from 'preact'
import { Icon } from '../components/Icon'
import type { SektionId } from '../state/sektionen'

interface AbschnittProps {
  id: SektionId
  titel: string
  /** Kurzfassung der wichtigsten Werte, sichtbar auch im zugeklappten Zustand. */
  vorschau: string
  offen: boolean
  onToggle: (offen: boolean) => void
  fehlerAnzahl: number
  /** Im einfachen Modus verborgene Einstellungen, die vom Standard abweichen. */
  verborgen?: readonly string[]
  onExperte?: () => void
  children: ComponentChildren
}

export function Abschnitt({
  id,
  titel,
  vorschau,
  offen,
  onToggle,
  fehlerAnzahl,
  verborgen = [],
  onExperte,
  children,
}: AbschnittProps) {
  return (
    <details
      class={`abschnitt${fehlerAnzahl ? ' abschnitt--fehler' : ''}`}
      id={`abschnitt-${id}`}
      open={offen}
      onToggle={(ev) => onToggle((ev.currentTarget as HTMLDetailsElement).open)}
    >
      <summary class="abschnitt__kopf">
        <span class="abschnitt__titelzeile">
          <h2 class="abschnitt__titel">{titel}</h2>
          {fehlerAnzahl > 0 ? (
            <span class="marke marke--fehler">
              <Icon name="fehler" groesse={14} />
              {fehlerAnzahl === 1 ? '1 Fehler' : `${fehlerAnzahl} Fehler`}
            </span>
          ) : null}
        </span>
        <span class="abschnitt__vorschau">{vorschau}</span>
        <Icon name="chevron" class="abschnitt__pfeil" />
      </summary>
      <div class="abschnitt__inhalt">
        <div class="felder">{children}</div>
        {verborgen.length > 0 ? (
          <p class="abschnitt__verborgen">
            <Icon name="info" groesse={16} />
            <span>
              Im Expertenmodus geändert und mitgerechnet: {verborgen.join(', ')}.{' '}
              {onExperte ? (
                <button type="button" class="textknopf" onClick={onExperte}>
                  Expertenmodus öffnen
                </button>
              ) : null}
            </span>
          </p>
        ) : null}
      </div>
    </details>
  )
}
