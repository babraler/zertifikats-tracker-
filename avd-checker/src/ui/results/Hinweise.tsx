/** Hinweise des Rechenkerns: Warnungen zuerst, Form und Wort tragen die Stufe, nicht nur die Farbe. */
import type { Hinweis } from '../../model/ergebnis'
import { Icon } from '../components/Icon'

export function Hinweise({ hinweise }: { hinweise: readonly Hinweis[] }) {
  if (!hinweise.length) return null
  const sortiert = [...hinweise].sort((a, b) => (a.stufe === b.stufe ? 0 : a.stufe === 'warnung' ? -1 : 1))
  return (
    <section class="block" aria-labelledby="hinweise-titel">
      <div class="block__kopf">
        <h2 class="block__titel" id="hinweise-titel">
          Hinweise zu deiner Rechnung
        </h2>
      </div>
      <ul class="hinweise">
        {sortiert.map((h) => (
          <li key={h.code} class={`hinweis hinweis--${h.stufe}`}>
            <Icon name={h.stufe === 'warnung' ? 'warnung' : 'info'} class="hinweis__icon" />
            <p class="hinweis__text">
              <span class="hinweis__stufe">{h.stufe === 'warnung' ? 'Achtung: ' : 'Hinweis: '}</span>
              {h.text}
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}
