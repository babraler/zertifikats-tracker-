/** Rückmeldung nach Profilaktionen (angelegt, gelöscht, importiert, Fehler beim Import …). */
import { useEffect } from 'preact/hooks'
import type { Meldung } from '../state/appZustand'
import { Icon } from './Icon'

export function MeldungsZeile({ meldung, schliessen }: { meldung: Meldung | null; schliessen: () => void }) {
  useEffect(() => {
    if (!meldung || meldung.art === 'fehler') return
    const t = setTimeout(schliessen, 7000)
    return () => clearTimeout(t)
  }, [meldung])

  return (
    <div class="meldungen" role="status" aria-live="polite">
      {meldung ? (
        <div class={`meldung meldung--${meldung.art}`}>
          <Icon name={meldung.art === 'fehler' ? 'fehler' : meldung.art === 'ok' ? 'haken' : 'info'} class="meldung__icon" />
          <p class="meldung__text">{meldung.text}</p>
          <button type="button" class="symbolknopf" onClick={schliessen} aria-label="Meldung schließen">
            <Icon name="schliessen" />
          </button>
        </div>
      ) : null}
    </div>
  )
}
