/** Jahrestabelle mit Reitern Ansparphase/Auszahlphase und CSV-Download. */
import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import type { Ergebnis } from '../../model/ergebnis'
import type { Wertart } from '../charts/daten'
import { Icon } from '../components/Icon'
import { dateiTeil, herunterladen } from '../state/profile'
import { csvText } from './csv'
import { ANSPAR_SPALTEN, AUSZAHL_SPALTEN, type Spalte, zelltext, zellwert } from './spalten'

type Reiter = 'anspar' | 'auszahlung'

const REITER: readonly { id: Reiter; titel: string }[] = [
  { id: 'anspar', titel: 'Ansparphase' },
  { id: 'auszahlung', titel: 'Auszahlphase' },
]

interface Props {
  ergebnis: Ergebnis
  art: Wertart
  experte: boolean
  profilName: string
  /** Umschalter heutige Kaufkraft / nominal. */
  steuerung?: ComponentChildren
}

function Tabelle<Z extends { preisindex: number; jahr: number }>({
  spalten,
  zeilen,
  ergebnis,
  art,
  titel,
}: {
  spalten: readonly Spalte<Z>[]
  zeilen: readonly Z[]
  ergebnis: Ergebnis
  art: Wertart
  titel: string
}) {
  return (
    <div class="tabelle-rahmen tabelle-rahmen--jahre" tabIndex={0} role="region" aria-label={titel}>
      <table class="tabelle tabelle--jahre">
        <caption class="sr-only">{titel}</caption>
        <thead>
          <tr>
            {spalten.map((s, i) => (
              <th key={s.id} scope="col" class={`${i === 0 ? 'text' : 'zahl'}${s.gruppe ? ` gruppe--${s.gruppe}` : ''}`}>
                {s.titel}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z, zi) => (
            <tr key={z.jahr}>
              {spalten.map((s, i) => {
                const text = zelltext(s.art, zellwert(s, z, zi, ergebnis, art))
                return i === 0 ? (
                  <th key={s.id} scope="row" class="text">
                    {text}
                  </th>
                ) : (
                  <td key={s.id} class="zahl">
                    {text}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function JahresTabelle({ ergebnis, art, experte, profilName, steuerung }: Props) {
  const [reiter, setReiter] = useState<Reiter>('anspar')
  const [alle, setAlle] = useState(experte)
  useEffect(() => setAlle(experte), [experte])

  const ansparSpalten = alle ? ANSPAR_SPALTEN : ANSPAR_SPALTEN.filter((s) => s.einfach)
  const auszahlSpalten = alle ? AUSZAHL_SPALTEN : AUSZAHL_SPALTEN.filter((s) => s.einfach)
  const real = art === 'real'
  const artText = real ? 'in heutiger Kaufkraft' : 'nominal'

  const exportieren = () => {
    const text =
      reiter === 'anspar'
        ? csvText(ANSPAR_SPALTEN, ergebnis.anspar, ergebnis, art)
        : csvText(AUSZAHL_SPALTEN, ergebnis.auszahlung, ergebnis, art)
    const name = `avd-checker-${dateiTeil(profilName)}-${reiter === 'anspar' ? 'ansparphase' : 'auszahlphase'}-${real ? 'heutige-kaufkraft' : 'nominal'}.csv`
    herunterladen(name, text, 'text/csv;charset=utf-8')
  }

  const tasten = (ev: KeyboardEvent) => {
    if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft' && ev.key !== 'Home' && ev.key !== 'End') return
    ev.preventDefault()
    const i = REITER.findIndex((r) => r.id === reiter)
    const n =
      ev.key === 'Home' ? 0 : ev.key === 'End' ? REITER.length - 1 : (i + (ev.key === 'ArrowRight' ? 1 : -1) + REITER.length) % REITER.length
    setReiter(REITER[n].id)
    document.getElementById(`reiter-${REITER[n].id}`)?.focus()
  }

  return (
    <section class="block jahre" aria-labelledby="jahre-titel">
      <div class="block__kopf block__kopf--steuerung">
        <h2 class="block__titel" id="jahre-titel">
          Jahr für Jahr
        </h2>
        {steuerung}
        <p class="block__text">Alle Beträge {artText}. Die CSV-Datei enthält immer alle Spalten.</p>
      </div>
      <div class="jahre__leiste">
        <div class="reiter" role="tablist" aria-label="Phase">
          {REITER.map((r) => (
            <button
              key={r.id}
              type="button"
              role="tab"
              id={`reiter-${r.id}`}
              class="reiter__knopf"
              aria-selected={reiter === r.id}
              aria-controls={`reiterflaeche-${r.id}`}
              tabIndex={reiter === r.id ? 0 : -1}
              onClick={() => setReiter(r.id)}
              onKeyDown={tasten}
            >
              {r.titel}
            </button>
          ))}
        </div>
        <div class="jahre__aktionen">
          <label class="kontrolle">
            <input type="checkbox" checked={alle} onChange={(ev) => setAlle((ev.currentTarget as HTMLInputElement).checked)} />
            Alle Spalten
          </label>
          <button type="button" class="knopf knopf--zweit" onClick={exportieren}>
            <Icon name="download" />
            {reiter === 'anspar' ? 'Ansparphase' : 'Auszahlphase'} als CSV
          </button>
        </div>
      </div>
      <div
        role="tabpanel"
        id="reiterflaeche-anspar"
        class="reiterflaeche"
        aria-labelledby="reiter-anspar"
        hidden={reiter !== 'anspar'}
      >
        <h3 class="nur-druck">Ansparphase</h3>
        <Tabelle
          spalten={ansparSpalten}
          zeilen={ergebnis.anspar}
          ergebnis={ergebnis}
          art={art}
          titel={`Ansparphase, Beträge ${artText}`}
        />
      </div>
      <div
        role="tabpanel"
        id="reiterflaeche-auszahlung"
        class="reiterflaeche"
        aria-labelledby="reiter-auszahlung"
        hidden={reiter !== 'auszahlung'}
      >
        <h3 class="nur-druck">Auszahlphase</h3>
        <Tabelle
          spalten={auszahlSpalten}
          zeilen={ergebnis.auszahlung}
          ergebnis={ergebnis}
          art={art}
          titel={`Auszahlphase, Beträge ${artText}`}
        />
      </div>
    </section>
  )
}
