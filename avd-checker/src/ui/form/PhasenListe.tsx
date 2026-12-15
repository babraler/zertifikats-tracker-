/**
 * Liste von Phasen (Einkommen, Beiträge, Ruhestand). Phasen sind eine echte Abfolge,
 * daher eine nummerierte Liste; jede Phase gilt bis zum Beginn der nächsten.
 */
import type { ComponentChildren } from 'preact'
import { Icon } from '../components/Icon'

interface PhasenListeProps<T> {
  /** Überschrift der Liste, z. B. „Einkommensphasen“. */
  titel: string
  hilfe?: ComponentChildren
  eintraege: readonly T[]
  max: number
  /** Titel einer Phase, z. B. „ab 2032“. */
  phasenTitel: (eintrag: T, index: number) => string
  /** Die Felder einer Phase. */
  felder: (eintrag: T, index: number) => ComponentChildren
  onNeu: () => void
  onEntfernen: (index: number) => void
  neuText: string
}

export function PhasenListe<T>({
  titel,
  hilfe,
  eintraege,
  max,
  phasenTitel,
  felder,
  onNeu,
  onEntfernen,
  neuText,
}: PhasenListeProps<T>) {
  return (
    <div class="phasen feld feld--voll">
      <h3 class="phasen__titel">{titel}</h3>
      {hilfe ? <p class="feld__hilfe phasen__hilfe">{hilfe}</p> : null}
      <ol class="phasen__liste">
        {eintraege.map((e, i) => (
          <li class="phase" key={i}>
            <div class="phase__kopf">
              <span class="phase__titel">
                Phase {i + 1}
                <span class="phase__zeitraum"> {phasenTitel(e, i)}</span>
              </span>
              {eintraege.length > 1 ? (
                <button
                  type="button"
                  class="symbolknopf"
                  onClick={() => onEntfernen(i)}
                  aria-label={`Phase ${i + 1} entfernen`}
                  title={`Phase ${i + 1} entfernen`}
                >
                  <Icon name="papierkorb" />
                </button>
              ) : null}
            </div>
            <div class="felder">{felder(e, i)}</div>
          </li>
        ))}
      </ol>
      {eintraege.length < max ? (
        <button type="button" class="knopf knopf--zweit" onClick={onNeu}>
          <Icon name="plus" />
          {neuText}
        </button>
      ) : null}
    </div>
  )
}
