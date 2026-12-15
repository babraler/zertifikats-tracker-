/** (b) Netto-Auszahlung je Monat, Kalenderjahr für Kalenderjahr: AVD und ETF-Sparplan. */
import type { Ergebnis } from '../../model/ergebnis'
import { euro, euroMitVorzeichen } from '../format'
import { alterTicks, ratenVerlauf, zeitachse, type RatenJahr, type Wertart } from './daten'
import { entzerren } from './skala'
import { ZeitDiagramm, type TooltipInhalt, type Zeichenflaeche } from './ZeitDiagramm'

interface Props {
  ergebnis: Ergebnis
  geburtsdatum: string
  art: Wertart
}

/** Treppenlinie: je Jahr ein waagerechtes Stück, senkrecht zum nächsten Jahr verbunden. */
function treppe(jahre: readonly RatenJahr[], f: Zeichenflaeche, wert: (j: RatenJahr) => number): string {
  let d = ''
  for (const j of jahre) {
    const y = f.y(wert(j)).toFixed(1)
    d += d ? `V${y}H${f.x(j.x1).toFixed(1)}` : `M${f.x(j.x0).toFixed(1)},${y}H${f.x(j.x1).toFixed(1)}`
  }
  return d
}

function monateText(n: number): string {
  return n === 1 ? '1 Monat' : `${n} Monate`
}

export function AuszahlungsDiagramm({ ergebnis, geburtsdatum, art }: Props) {
  const t = zeitachse(ergebnis, geburtsdatum)
  const jahre = ratenVerlauf(ergebnis, t, art)
  if (!jahre.length) return null
  const real = art === 'real'
  const yMax = Math.max(1, ...jahre.map((j) => Math.max(j.avd, j.etf)))
  const erstes = jahre[0]
  const letztes = jahre[jahre.length - 1]

  const tooltip = (i: number): TooltipInhalt => {
    const j = jahre[i]
    const zeilen: TooltipInhalt['zeilen'] = [
      { klasse: 'serie--avd', form: 'linie', name: 'AVD je Monat', wert: euro(j.avd) },
      { klasse: 'serie--etf', form: 'linie', name: 'ETF-Sparplan je Monat', wert: euro(j.etf) },
      { klasse: '', form: 'linie', name: 'AVD gegenüber ETF', wert: euroMitVorzeichen(j.avd - j.etf), ohneSchluessel: true },
    ]
    const hinweise: string[] = []
    if (j.monate < 12) hinweise.push(`${monateText(j.monate)} Auszahlung in diesem Jahr`)
    if (j.avdTeilkapital > 0 || j.etfTeilkapital > 0) {
      hinweise.push(`dazu einmalig Teilkapital: AVD ${euro(j.avdTeilkapital)}, ETF ${euro(j.etfTeilkapital)}`)
    }
    return { kopf: `${j.jahr}, mit ${j.alter}`, zeilen, fuss: hinweise.length ? hinweise.join('; ') : undefined }
  }

  const zusammenfassung =
    `Im ersten Auszahlungsjahr mit ${erstes.alter}: AVD ${euro(erstes.avd)}, ETF-Sparplan ${euro(erstes.etf)} netto je Monat. ` +
    `Im letzten Jahr mit ${letztes.alter}: AVD ${euro(letztes.avd)}, ETF-Sparplan ${euro(letztes.etf)}.`

  const teilkapitalText =
    erstes.avdTeilkapital > 0 || erstes.etfTeilkapital > 0
      ? ` Ohne das einmalige Teilkapital zu Beginn (netto AVD ${euro(erstes.avdTeilkapital)}, ETF ${euro(erstes.etfTeilkapital)}).`
      : ''

  return (
    <ZeitDiagramm
      id="diagramm-auszahlung"
      titel="Netto-Auszahlung je Monat"
      untertitel={`${real ? 'In heutiger Kaufkraft' : 'Nominal'}, nach Steuern, Durchschnitt je Kalenderjahr.${teilkapitalText}`}
      legende={[
        { name: 'AVD', klasse: 'serie--avd', form: 'linie' },
        { name: 'ETF-Sparplan', klasse: 'serie--etf', form: 'linie' },
      ]}
      zusammenfassung={zusammenfassung}
      tabelle={{
        titel: `Netto-Auszahlung je Monat${real ? ' in heutiger Kaufkraft' : ' (nominal)'}`,
        kopf: ['Jahr', 'Alter', 'Monate', 'AVD je Monat', 'ETF je Monat', 'Unterschied'],
        zeilen: jahre.map((j) => [
          String(j.jahr),
          String(j.alter),
          String(j.monate),
          euro(j.avd),
          euro(j.etf),
          euroMitVorzeichen(j.avd - j.etf),
        ]),
      }}
      xBereich={[t.auszahlung, t.ende]}
      xTicks={(b) => alterTicks(t, t.auszahlung, t.ende, b)}
      xZeilen={['Alter', 'Jahr']}
      yMax={yMax}
      yTitel={real ? 'Euro je Monat (heutige Kaufkraft)' : 'Euro je Monat (nominal)'}
      punkte={jahre.map((j) => (j.x0 + j.x1) / 2)}
      stil="linie"
      zeichne={(f) => {
        const aktiv = f.aktiv !== null ? jahre[f.aktiv] : null
        const [ya, ye] = entzerren(f.y(erstes.avd) - 10, f.y(erstes.etf) - 10, 15)
        const lx = f.x(erstes.x0) + 4
        return (
          <g>
            <path class="linie serie--etf" d={treppe(jahre, f, (j) => j.etf)} />
            <path class="linie serie--avd" d={treppe(jahre, f, (j) => j.avd)} />
            {f.breite >= 360 ? (
              <g class="direktlabel" aria-hidden="true">
                <text x={lx} y={Math.max(f.oben + 10, ya)} dy="0.32em">
                  AVD {euro(erstes.avd)}
                </text>
                <text x={lx} y={Math.max(f.oben + 10, ye)} dy="0.32em">
                  ETF {euro(erstes.etf)}
                </text>
              </g>
            ) : null}
            {aktiv ? (
              <g>
                <line class="hover-stueck serie--etf" x1={f.x(aktiv.x0)} x2={f.x(aktiv.x1)} y1={f.y(aktiv.etf)} y2={f.y(aktiv.etf)} />
                <line class="hover-stueck serie--avd" x1={f.x(aktiv.x0)} x2={f.x(aktiv.x1)} y1={f.y(aktiv.avd)} y2={f.y(aktiv.avd)} />
                <circle class="punkt punkt--aktiv serie--etf" cx={f.x((aktiv.x0 + aktiv.x1) / 2)} cy={f.y(aktiv.etf)} r={5} />
                <circle class="punkt punkt--aktiv serie--avd" cx={f.x((aktiv.x0 + aktiv.x1) / 2)} cy={f.y(aktiv.avd)} r={5} />
              </g>
            ) : null}
          </g>
        )
      }}
      tooltip={tooltip}
    />
  )
}
