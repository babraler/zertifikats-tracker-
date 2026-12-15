/** (a) Kapital im Zeitverlauf: AVD und ETF-Sparplan, Anspar- und Auszahlphase. */
import type { Ergebnis } from '../../model/ergebnis'
import { euro, euroMitVorzeichen, monatLang } from '../format'
import { alterTicks, kapitalVerlauf, zeitachse, type KapitalPunkt, type Wertart } from './daten'
import { entzerren } from './skala'
import { ZeitDiagramm, type TooltipInhalt, type Zeichenflaeche } from './ZeitDiagramm'

interface Props {
  ergebnis: Ergebnis
  geburtsdatum: string
  art: Wertart
}

function pfad(punkte: readonly KapitalPunkt[], f: Zeichenflaeche, wert: (p: KapitalPunkt) => number | null): string {
  let d = ''
  for (const p of punkte) {
    const v = wert(p)
    if (v === null) continue
    d += `${d ? 'L' : 'M'}${f.x(p.x).toFixed(1)},${f.y(v).toFixed(1)}`
  }
  return d
}

function zeitpunkt(p: KapitalPunkt, ergebnis: Ergebnis): string {
  if (p.art === 'start') return `Vertragsbeginn ${monatLang(ergebnis.meta.beginn)}`
  if (p.art === 'beginn') return `Auszahlungsbeginn ${monatLang(ergebnis.meta.auszahlungsbeginn)}, mit ${p.alter}`
  return `Ende ${p.jahr}, mit ${p.alter}`
}

export function KapitalDiagramm({ ergebnis, geburtsdatum, art }: Props) {
  const t = zeitachse(ergebnis, geburtsdatum)
  const punkte = kapitalVerlauf(ergebnis, t, art)
  const beginn = punkte.find((p) => p.art === 'beginn')
  const yMax = Math.max(1, ...punkte.map((p) => Math.max(p.avd, p.etf)))
  const xBereich: [number, number] = [t.start, t.ende]
  const real = art === 'real'
  const ende = punkte[punkte.length - 1]
  const alterEnde = ende ? ende.alter : t.alterBeiAuszahlung

  const tooltip = (i: number): TooltipInhalt => {
    const p = punkte[i]
    const zeilen: TooltipInhalt['zeilen'] = [
      { klasse: 'serie--avd', form: 'linie', name: 'AVD', wert: euro(p.avd) },
      { klasse: 'serie--etf', form: 'linie', name: 'ETF-Sparplan', wert: euro(p.etf) },
    ]
    if (p.eigen !== null && p.art !== 'start') {
      zeilen.push({ klasse: 'serie--eigen', form: 'linie', name: 'Eigenes Geld eingezahlt', wert: euro(p.eigen) })
    }
    if (p.art !== 'start') {
      zeilen.push({ klasse: '', form: 'linie', name: 'AVD gegenüber ETF', wert: euroMitVorzeichen(p.avd - p.etf), ohneSchluessel: true })
    }
    return { kopf: zeitpunkt(p, ergebnis), zeilen, fuss: p.art === 'auszahlung' ? 'Restkapital nach den Auszahlungen dieses Jahres' : undefined }
  }

  const zusammenfassung = beginn
    ? `Kapital zu Auszahlungsbeginn mit ${beginn.alter}: AVD ${euro(beginn.avd)}, ETF-Sparplan ${euro(beginn.etf)}, ` +
      `eigenes Geld ${euro(beginn.eigen)}. Danach sinkt das Kapital durch die Auszahlungen bis zum Alter von ${alterEnde}.`
    : ''

  return (
    <ZeitDiagramm
      id="diagramm-kapital"
      titel="Kapital im Zeitverlauf"
      untertitel={`${real ? 'In heutiger Kaufkraft' : 'Nominal, ohne Inflationsbereinigung'}. Bis zur gestrichelten Linie wird angespart, danach ausgezahlt.`}
      legende={[
        { name: 'AVD', klasse: 'serie--avd', form: 'linie' },
        { name: 'ETF-Sparplan', klasse: 'serie--etf', form: 'linie' },
        { name: 'Eigenes Geld eingezahlt', klasse: 'serie--eigen', form: 'linie' },
      ]}
      zusammenfassung={zusammenfassung}
      tabelle={{
        titel: `Kapital je Jahr${real ? ' in heutiger Kaufkraft' : ' (nominal)'}`,
        kopf: ['Zeitpunkt', 'Alter', 'AVD', 'ETF-Sparplan', 'Eigenes Geld'],
        zeilen: punkte
          .filter((p) => p.art !== 'start')
          .map((p) => [
            p.art === 'beginn' ? `Auszahlungsbeginn ${monatLang(ergebnis.meta.auszahlungsbeginn)}` : `Ende ${p.jahr}`,
            String(p.alter),
            euro(p.avd),
            euro(p.etf),
            p.eigen === null ? '–' : euro(p.eigen),
          ]),
      }}
      xBereich={xBereich}
      xTicks={(b) => alterTicks(t, t.start, t.ende, b)}
      xZeilen={['Alter', 'Jahr']}
      yMax={yMax}
      yTitel={real ? 'Euro (heutige Kaufkraft)' : 'Euro (nominal)'}
      punkte={punkte.map((p) => p.x)}
      referenzen={[{ x: t.auszahlung, label: `Auszahlung ab ${t.alterBeiAuszahlung}` }]}
      stil="linie"
      zeichne={(f) => {
        const aktiv = f.aktiv !== null ? punkte[f.aktiv] : null
        let label: { x: number; avd: number; etf: number } | null = null
        if (beginn && f.breite >= 360) {
          const [ya, ye] = entzerren(f.y(beginn.avd), f.y(beginn.etf))
          label = { x: f.x(beginn.x), avd: ya, etf: ye }
        }
        return (
          <g>
            <path class="linie serie--eigen" d={pfad(punkte, f, (p) => p.eigen)} />
            <path class="linie serie--etf" d={pfad(punkte, f, (p) => p.etf)} />
            <path class="linie serie--avd" d={pfad(punkte, f, (p) => p.avd)} />
            {beginn ? (
              <g>
                <circle class="punkt serie--etf" cx={f.x(beginn.x)} cy={f.y(beginn.etf)} r={4} />
                <circle class="punkt serie--avd" cx={f.x(beginn.x)} cy={f.y(beginn.avd)} r={4} />
              </g>
            ) : null}
            {label && beginn ? (
              <g class="direktlabel" aria-hidden="true">
                <text x={label.x - 10} y={label.avd} dy="0.32em" text-anchor="end">
                  AVD {euro(beginn.avd)}
                </text>
                <text x={label.x - 10} y={label.etf} dy="0.32em" text-anchor="end">
                  ETF {euro(beginn.etf)}
                </text>
              </g>
            ) : null}
            {aktiv ? (
              <g>
                {aktiv.eigen !== null && aktiv.art !== 'start' ? (
                  <circle class="punkt punkt--aktiv serie--eigen" cx={f.x(aktiv.x)} cy={f.y(aktiv.eigen)} r={4} />
                ) : null}
                <circle class="punkt punkt--aktiv serie--etf" cx={f.x(aktiv.x)} cy={f.y(aktiv.etf)} r={5} />
                <circle class="punkt punkt--aktiv serie--avd" cx={f.x(aktiv.x)} cy={f.y(aktiv.avd)} r={5} />
              </g>
            ) : null}
          </g>
        )
      }}
      tooltip={tooltip}
    />
  )
}
