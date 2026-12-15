/** Förderung im AVD: Summen der Ansparphase, Förderquote und Anteile als schmaler Balken. */
import type { Ergebnis } from '../../model/ergebnis'
import { FOERDER_TEILE } from '../charts/daten'
import { euro, prozent } from '../format'

interface Props {
  ergebnis: Ergebnis
}

export function Foerderung({ ergebnis }: Props) {
  const k = ergebnis.avd
  const werte: Record<(typeof FOERDER_TEILE)[number]['schluessel'], number> = {
    grund: k.zulagen.grund,
    bonus: k.zulagen.bonus,
    kinder: k.zulagen.kinder,
    steuer: Math.max(0, k.steuerersparnis),
  }
  const summe = werte.grund + werte.bonus + werte.kinder + werte.steuer
  const teile = FOERDER_TEILE.filter((t) => werte[t.schluessel] > 0.5)

  return (
    <section class="block foerderung" aria-labelledby="foerderung-titel">
      <div class="block__kopf">
        <h2 class="block__titel" id="foerderung-titel">
          Förderung im AVD
        </h2>
        <p class="block__text">
          {summe > 0 ? (
            <>
              Zusammen <strong>{euro(summe)}</strong> auf {euro(k.eigenbeitraege)} eigenes Geld: eine Förderquote von{' '}
              <strong>{prozent(k.foerderquote, 0)}</strong>. Summen über die Ansparphase, nominal.
            </>
          ) : (
            'Mit diesen Angaben gibt es keine Förderung.'
          )}
        </p>
      </div>
      {summe > 0 ? (
        <div class="anteile" aria-hidden="true">
          {teile.map((t) => (
            <span
              key={t.schluessel}
              class={`anteile__stueck flaeche ${t.klasse}`}
              style={{ flexGrow: String(werte[t.schluessel]) }}
            />
          ))}
        </div>
      ) : null}
      <dl class="foerderung__liste">
        {FOERDER_TEILE.map((t) => (
          <div class="foerderung__posten" key={t.schluessel}>
            <dt>
              <span class={`schluessel schluessel--flaeche ${t.klasse}`} aria-hidden="true" />
              {t.name}
            </dt>
            <dd>
              {euro(werte[t.schluessel])}
              {summe > 0 && werte[t.schluessel] > 0.5 ? (
                <span class="foerderung__anteil"> {prozent(werte[t.schluessel] / summe, 0)}</span>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
      {k.erstattungAusgezahlt > 0 ? (
        <p class="block__fuss">
          Davon flossen {euro(k.erstattungAusgezahlt)} Steuererstattung nicht ins AVD, sondern direkt an dich. Sie
          zählen zur Förderung, aber nicht zu den Auszahlungen im Alter.
        </p>
      ) : null}
    </section>
  )
}
