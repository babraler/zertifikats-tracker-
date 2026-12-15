/** (c) Förderung je Beitragsjahr, gestapelt: Grundzulage, Bonus, Kinderzulage, Steuerersparnis. */
import type { Ergebnis } from '../../model/ergebnis'
import { euro, prozent } from '../format'
import { FOERDER_TEILE, foerderVerlauf, vorhandeneTeile, type FoerderJahr, type Wertart } from './daten'
import { ZeitDiagramm, type TooltipInhalt, type XTick, type Zeichenflaeche } from './ZeitDiagramm'

interface Props {
  ergebnis: Ergebnis
  art: Wertart
}

const LUECKE = 2
const RADIUS = 4

/** Rechteck mit abgerundeten oberen Ecken (Datenende), unten gerade (Grundlinie). */
function obenRund(x: number, y: number, b: number, h: number): string {
  const r = Math.min(RADIUS, b / 2, h)
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + b - r}Q${x + b},${y} ${x + b},${y + r}V${y + h}Z`
}

function ticks(jahre: readonly FoerderJahr[], zeichenBreite: number): XTick[] {
  const proJahr = zeichenBreite / Math.max(1, jahre.length)
  const schritt = proJahr * 5 >= 44 ? 5 : 10
  return jahre
    .filter((j) => j.alter % schritt === 0)
    .map((j) => ({ x: j.jahr + 0.5, oben: String(j.alter), unten: String(j.jahr) }))
}

function Saeule({ j, f, teile, aktiv }: { j: FoerderJahr; f: Zeichenflaeche; teile: readonly string[]; aktiv: boolean }) {
  const proJahr = f.x(1) - f.x(0)
  const b = Math.max(2, Math.min(24, proJahr * 0.68))
  const x = f.x(j.jahr + 0.5) - b / 2
  const stuecke: { schluessel: string; y: number; h: number }[] = []
  let summe = 0
  for (const s of teile) {
    const v = j[s as keyof FoerderJahr] as number
    if (v <= 0) continue
    const unten = f.y(summe)
    summe += v
    const oben = f.y(summe)
    stuecke.push({ schluessel: s, y: oben, h: unten - oben - (stuecke.length ? LUECKE : 0) })
  }
  const sichtbar = stuecke.filter((s) => s.h >= 0.75)
  return (
    <g class={aktiv ? 'saeule saeule--aktiv' : 'saeule'}>
      {sichtbar.map((s, i) => {
        const klasse = FOERDER_TEILE.find((t) => t.schluessel === s.schluessel)?.klasse ?? ''
        return i === sichtbar.length - 1 ? (
          <path key={s.schluessel} class={`flaeche ${klasse}`} d={obenRund(x, s.y, b, s.h)} />
        ) : (
          <rect key={s.schluessel} class={`flaeche ${klasse}`} x={x} y={s.y} width={b} height={s.h} />
        )
      })}
    </g>
  )
}

export function FoerderDiagramm({ ergebnis, art }: Props) {
  const jahre = foerderVerlauf(ergebnis, art)
  const teile = vorhandeneTeile(jahre)
  if (!jahre.length || !teile.length) return null
  const real = art === 'real'
  const yMax = Math.max(1, ...jahre.map((j) => j.summe))
  const summen = Object.fromEntries(teile.map((s) => [s, jahre.reduce((a, j) => a + j[s], 0)])) as Record<string, number>
  const gesamt = jahre.reduce((a, j) => a + j.summe, 0)
  const definitionen = FOERDER_TEILE.filter((t) => teile.includes(t.schluessel))

  const tooltip = (i: number): TooltipInhalt => {
    const j = jahre[i]
    const zeilen: TooltipInhalt['zeilen'] = definitionen
      .filter((d) => j[d.schluessel] > 0.005)
      .reverse()
      .map((d) => ({ klasse: d.klasse, form: 'flaeche' as const, name: d.name, wert: euro(j[d.schluessel]) }))
    zeilen.push({ klasse: '', form: 'flaeche', name: 'Förderung zusammen', wert: euro(j.summe), ohneSchluessel: true })
    return {
      kopf: `Beitragsjahr ${j.jahr}, mit ${j.alter}`,
      zeilen,
      fuss: j.eigen > 0 ? `Eigenes Geld ${euro(j.eigen)}, Förderquote ${prozent(j.summe / j.eigen, 0)}` : undefined,
    }
  }

  const zusammenfassung =
    `Förderung über die ganze Ansparphase zusammen ${euro(gesamt)}: ` +
    definitionen.map((d) => `${d.name} ${euro(summen[d.schluessel])}`).join(', ') +
    '.'

  return (
    <ZeitDiagramm
      id="diagramm-foerderung"
      titel="Förderung je Jahr"
      untertitel={`${real ? 'In heutiger Kaufkraft' : 'Nominal'}. Zulagen und Steuerersparnis gehören zum Beitragsjahr, auch wenn sie später gutgeschrieben werden.`}
      legende={definitionen.map((d) => ({ name: d.name, klasse: d.klasse, form: 'flaeche' as const }))}
      zusammenfassung={zusammenfassung}
      tabelle={{
        titel: `Förderung je Jahr${real ? ' in heutiger Kaufkraft' : ' (nominal)'}`,
        kopf: ['Jahr', 'Alter', ...definitionen.map((d) => d.name), 'Zusammen'],
        zeilen: jahre.map((j) => [
          String(j.jahr),
          String(j.alter),
          ...definitionen.map((d) => euro(j[d.schluessel])),
          euro(j.summe),
        ]),
      }}
      xBereich={[jahre[0].jahr, jahre[jahre.length - 1].jahr + 1]}
      xTicks={(b) => ticks(jahre, b)}
      xZeilen={['Alter', 'Jahr']}
      yMax={yMax}
      yTitel={real ? 'Euro je Jahr (heutige Kaufkraft)' : 'Euro je Jahr (nominal)'}
      punkte={jahre.map((j) => j.jahr + 0.5)}
      stil="band"
      bandBreite={1}
      zeichne={(f) => (
        <g>
          {jahre.map((j, i) => (
            <Saeule key={j.jahr} j={j} f={f} teile={teile} aktiv={f.aktiv === i} />
          ))}
        </g>
      )}
      tooltip={tooltip}
    />
  )
}
