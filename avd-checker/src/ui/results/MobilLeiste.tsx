/**
 * Schmale Leiste am unteren Rand (nur schmale Bildschirme): zeigt die beiden Monatsbeträge,
 * solange das Ergebnis selbst noch unterhalb des sichtbaren Bereichs liegt.
 */
import { useEffect, useState } from 'preact/hooks'
import { euro } from '../format'

interface Props {
  avd: number
  etf: number
  ungueltig: boolean
}

export function MobilLeiste({ avd, etf, ungueltig }: Props) {
  const [sichtbar, setSichtbar] = useState(false)
  useEffect(() => {
    const ziel = document.getElementById('ergebnis')
    if (!ziel || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => {
      setSichtbar(!e.isIntersecting && e.boundingClientRect.top > 0)
    })
    io.observe(ziel)
    return () => io.disconnect()
  }, [])

  return (
    <div class={`mobilleiste${sichtbar ? ' ist-sichtbar' : ''}`} aria-hidden={!sichtbar}>
      <p class="mobilleiste__text">
        {ungueltig ? (
          'Einige Angaben sind ungültig.'
        ) : (
          <>
            <span class="schluessel schluessel--flaeche serie--avd" aria-hidden="true" />
            AVD <strong>{euro(avd)}</strong>
            <span class="mobilleiste__trenner" />
            <span class="schluessel schluessel--flaeche serie--etf" aria-hidden="true" />
            ETF <strong>{euro(etf)}</strong>
            <span class="mobilleiste__einheit"> im Monat</span>
          </>
        )}
      </p>
      <a class="knopf knopf--haupt mobilleiste__knopf" href="#ergebnis" tabIndex={sichtbar ? 0 : -1}>
        Zum Ergebnis
      </a>
    </div>
  )
}
