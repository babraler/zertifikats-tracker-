/**
 * Das Urteil: ein Satz und die beiden Monatsbeträge auf gemeinsamer Nulllinie.
 * Kopfzahl in heutiger Kaufkraft (außer bei „nur nominal“), nominal als Nebenwert.
 */
import type { Ergebnis } from '../../model/ergebnis'
import { euro, prozent } from '../format'

export type Werte = 'real' | 'nominal' | 'beides'

interface Props {
  ergebnis: Ergebnis
  werte: Werte
  auszahlAlter: number
  /** Ergebnis gehört nicht mehr zur aktuellen Eingabe. */
  veraltet: boolean
}

/** Unterschied in Prozent des ETF-Werts; null, wenn der ETF nichts auszahlt. */
export function relativ(avd: number, etf: number): number | null {
  return etf > 0 ? (avd - etf) / etf : null
}

export function urteilSatz(avd: number, etf: number): string {
  const d = avd - etf
  const r = relativ(avd, etf)
  if (Math.abs(d) < 5 || (r !== null && Math.abs(r) < 0.01)) return 'AVD und ETF-Sparplan liegen gleichauf'
  return d > 0 ? `Das AVD bringt dir ${euro(d)} mehr im Monat` : `Der ETF-Sparplan bringt dir ${euro(-d)} mehr im Monat`
}

export function Urteil({ ergebnis, werte, auszahlAlter, veraltet }: Props) {
  const real = werte !== 'nominal'
  // Auf ganze Euro gerundet wie angezeigt, damit Satz, Prozentangabe und Beträge zusammenpassen.
  const avd = Math.round(real ? ergebnis.avd.nettoMonatErstesJahrReal : ergebnis.avd.nettoMonatErstesJahr)
  const etf = Math.round(real ? ergebnis.etf.nettoMonatErstesJahrReal : ergebnis.etf.nettoMonatErstesJahr)
  const r = relativ(avd, etf)
  const max = Math.max(avd, etf, 1)
  const reihen = [
    { name: 'AVD', klasse: 'serie--avd', wert: avd, nominal: ergebnis.avd.nettoMonatErstesJahr },
    { name: 'ETF-Sparplan', klasse: 'serie--etf', wert: etf, nominal: ergebnis.etf.nettoMonatErstesJahr },
  ]
  const satz = urteilSatz(avd, etf)
  const vergleich =
    r === null || Math.abs(avd - etf) < 5
      ? ''
      : ` Das sind ${prozent(Math.abs(r), 0)} ${avd >= etf ? 'mehr' : 'weniger'} als beim ETF-Sparplan.`

  return (
    <section class={`urteil${veraltet ? ' ist-veraltet' : ''}`} id="ergebnis" aria-labelledby="urteil-satz" tabIndex={-1}>
      <div aria-live="polite" aria-atomic="true">
        <h2 class="urteil__satz" id="urteil-satz">
          {satz}
        </h2>
        <p class="urteil__rahmen">
          Netto im ersten Auszahlungsjahr ab {auszahlAlter}, {real ? 'in heutiger Kaufkraft' : 'nominal'}, mit demselben
          eigenen Geld von {euro(ergebnis.avd.eigenbeitraege)} insgesamt.{vergleich}
        </p>
      </div>
      <dl class="urteil__zahlen">
        {reihen.map((z) => (
          <div class="urteil__reihe" key={z.name}>
            <dt class="urteil__name">{z.name}</dt>
            <dd class="urteil__wert">
              <span class="urteil__betrag">{euro(z.wert)}</span>
              <span class="urteil__einheit"> im Monat</span>
              {werte === 'beides' ? <span class="urteil__nominal">nominal {euro(z.nominal)}</span> : null}
              <span class="urteil__spur" aria-hidden="true">
                <span class={`urteil__balken ${z.klasse}`} style={{ width: `${Math.max(0, (z.wert / max) * 100).toFixed(2)}%` }} />
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
