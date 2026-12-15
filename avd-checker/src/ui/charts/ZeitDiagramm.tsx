/**
 * Gemeinsamer Rahmen der Zeitdiagramme: Titel, Legende, Achsen, Raster, Bezugslinien,
 * Hover-/Tastatur-Ebene mit Tooltip und der Tabellen-Zwilling als Textalternative.
 * Die Datenzeichen selbst zeichnet das jeweilige Diagramm (`zeichne`).
 */
import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { achsenZahl } from '../format'
import { textBreite, trifft, type Kasten, type Linienzug } from './kollision'
import { achse, linear, type Skala } from './skala'
import { useBreite } from './useBreite'

export interface XTick {
  x: number
  oben: string
  unten?: string
}

export interface Referenz {
  x: number
  label: string
}

export interface LegendenEintrag {
  name: string
  /** CSS-Klasse der Serie, z. B. 'serie--avd'. */
  klasse: string
  form: 'linie' | 'flaeche'
}

export interface TooltipZeile {
  klasse: string
  form: 'linie' | 'flaeche'
  name: string
  wert: string
  /** Summen-/Differenzzeile ohne Farbschlüssel. */
  ohneSchluessel?: boolean
}

export interface TooltipInhalt {
  kopf: string
  zeilen: TooltipZeile[]
  fuss?: string
}

export interface Zeichenflaeche {
  x: Skala
  y: Skala
  breite: number
  hoehe: number
  oben: number
  unten: number
  links: number
  rechts: number
  /** Index des hervorgehobenen Punkts oder null. */
  aktiv: number | null
}

export interface TabellenZwilling {
  titel: string
  kopf: string[]
  zeilen: string[][]
}

interface ZeitDiagrammProps {
  id: string
  titel: string
  untertitel?: ComponentChildren
  legende: LegendenEintrag[]
  /** Kernaussage als Text (Screenreader). */
  zusammenfassung: string
  tabelle: TabellenZwilling
  xBereich: [number, number]
  /** Achsenmarken; als Funktion bekommen sie die Breite der Zeichenfläche in px. */
  xTicks: XTick[] | ((zeichenBreite: number) => XTick[])
  /** Namen der beiden Beschriftungszeilen der x-Achse, z. B. ['Alter', 'Jahr']. */
  xZeilen?: [string, string?]
  yMax: number
  yTitel: string
  /** x-Positionen der ansteuerbaren Werte. */
  punkte: number[]
  referenzen?: Referenz[]
  /** Linien in Datenkoordinaten, denen die Beschriftung der Bezugslinien ausweicht. */
  hindernisse?: ReadonlyArray<ReadonlyArray<readonly [number, number]>>
  /** 'linie': Fadenkreuz; 'band': hervorgehobene Jahresspalte. */
  stil: 'linie' | 'band'
  bandBreite?: number
  zeichne: (f: Zeichenflaeche) => ComponentChildren
  tooltip: (index: number) => TooltipInhalt
  hoehe?: number
}

function naechster(punkte: readonly number[], x: number): number {
  let best = 0
  let abstand = Infinity
  for (let i = 0; i < punkte.length; i++) {
    const d = Math.abs(punkte[i] - x)
    if (d < abstand) {
      abstand = d
      best = i
    }
  }
  return best
}

function tooltipText(t: TooltipInhalt): string {
  return [t.kopf, ...t.zeilen.map((z) => `${z.name}: ${z.wert}`), t.fuss ?? ''].filter(Boolean).join('. ')
}

export function Schluessel({ klasse, form }: { klasse: string; form: 'linie' | 'flaeche' }) {
  return <span class={`schluessel schluessel--${form} ${klasse}`} aria-hidden="true" />
}

export function Legende({ eintraege }: { eintraege: LegendenEintrag[] }) {
  return (
    <ul class="legende">
      {eintraege.map((e) => (
        <li key={e.name} class="legende__eintrag">
          <Schluessel klasse={e.klasse} form={e.form} />
          {e.name}
        </li>
      ))}
    </ul>
  )
}

export function TabellenAnsicht({ tabelle }: { tabelle: TabellenZwilling }) {
  return (
    <details class="diagramm__tabelle">
      <summary>Werte als Tabelle</summary>
      <div class="tabelle-rahmen" tabIndex={0} role="region" aria-label={tabelle.titel}>
        <table class="tabelle tabelle--kompakt">
          <caption class="sr-only">{tabelle.titel}</caption>
          <thead>
            <tr>
              {tabelle.kopf.map((k, i) => (
                <th key={k} scope="col" class={i === 0 ? 'text' : 'zahl'}>
                  {k}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tabelle.zeilen.map((z, zi) => (
              <tr key={zi}>
                {z.map((zelle, i) =>
                  i === 0 ? (
                    <th key={i} scope="row" class="text">
                      {zelle}
                    </th>
                  ) : (
                    <td key={i} class="zahl">
                      {zelle}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

export function ZeitDiagramm(p: ZeitDiagrammProps) {
  const [ref, breite] = useBreite<HTMLDivElement>()
  const [aktiv, setAktiv] = useState<number | null>(null)
  const [perTastatur, setPerTastatur] = useState(false)
  const hoehe = p.hoehe ?? (breite > 0 && breite < 520 ? 230 : 270)

  const y = achse(0, p.yMax, breite > 0 && breite < 420 ? 3 : 4)
  const yLabels = y.ticks.map(achsenZahl)
  const links = Math.max(44, 14 + Math.max(...yLabels.map((l) => l.length)) * 7.2)
  const rechts = 14
  const oben = 30
  const xTicks = typeof p.xTicks === 'function' ? p.xTicks(Math.max(0, breite - links - rechts)) : p.xTicks
  const zweiZeilen = xTicks.some((t) => t.unten)
  const unten = zweiZeilen ? 46 : 30
  const sx = linear(p.xBereich, [links, Math.max(links + 10, breite - rechts)])
  const sy = linear([y.min, y.max], [hoehe - unten, oben])
  const basis = sy(Math.max(0, y.min))
  // Beschriftungen der x-Achse: am Rand bündig statt mittig (nicht in „Alter“/„Jahr“ hinein)
  // und nie überlappend – eine Randmarke weicht, damit das gleichmäßige Raster bleibt.
  const tickGrenze = p.xZeilen ? links - 4 : 0
  const marken = xTicks.map((t) => {
    const cx = sx(t.x)
    const w = textBreite((t.unten ?? '').length > t.oben.length ? t.unten! : t.oben)
    const anker = cx - w / 2 < tickGrenze ? 'start' : cx + w / 2 > breite - 2 ? 'end' : 'middle'
    const x0 = anker === 'start' ? cx : anker === 'end' ? cx - w : cx - w / 2
    return { ...t, cx, anker, x0, x1: x0 + w }
  })
  if (marken.length > 1 && marken[0].anker === 'start' && marken[0].x1 + 6 > marken[1].x0) marken.shift()
  if (marken.length > 1 && marken[marken.length - 1].anker === 'end' && marken[marken.length - 2].x1 + 6 > marken[marken.length - 1].x0) {
    marken.pop()
  }

  // Beschriftung der Bezugslinie dorthin, wo sie keine Datenlinie verdeckt.
  const linienPx: Linienzug[] = (p.hindernisse ?? []).map((l) => l.map(([x, v]) => [sx(x), sy(v)] as const))
  const referenzen = (p.referenzen ?? []).map((r) => {
    const rx = sx(r.x)
    const w = textBreite(r.label)
    const y0 = oben - 8
    const y1 = oben + 9
    const nachRechts = { x: rx + 6, anker: 'start', kasten: { x0: rx + 2, x1: rx + 8 + w, y0, y1 } }
    const nachLinks = { x: rx - 6, anker: 'end', kasten: { x0: rx - 8 - w, x1: rx - 2, y0, y1 } }
    const reihenfolge = rx > breite * 0.72 ? [nachLinks, nachRechts] : [nachRechts, nachLinks]
    const passt = (k: Kasten) => k.x0 >= 0 && k.x1 <= breite
    const wahl =
      reihenfolge.find((c) => passt(c.kasten) && !trifft(c.kasten, linienPx)) ?? reihenfolge.find((c) => passt(c.kasten)) ?? reihenfolge[0]
    return { label: r.label, rx, x: wahl.x, anker: wahl.anker }
  })

  const bewege = (i: number | null) => setAktiv(i === null ? null : Math.max(0, Math.min(p.punkte.length - 1, i)))
  const inhalt = aktiv !== null ? p.tooltip(aktiv) : null
  const ax = aktiv !== null ? sx(p.punkte[aktiv]) : 0
  const tooltipLinks = ax > breite * 0.58

  return (
    <figure class="diagramm" aria-labelledby={`${p.id}-titel`}>
      <figcaption class="diagramm__kopf">
        <h3 class="diagramm__titel" id={`${p.id}-titel`}>
          {p.titel}
        </h3>
        {p.untertitel ? <p class="diagramm__untertitel">{p.untertitel}</p> : null}
      </figcaption>
      <Legende eintraege={p.legende} />
      <p class="sr-only" id={`${p.id}-text`}>
        {p.zusammenfassung}
      </p>
      <div
        ref={ref}
        class="diagramm__flaeche"
        tabIndex={0}
        role="group"
        aria-label={`${p.titel}. Mit den Pfeiltasten links und rechts durch die Jahre gehen.`}
        aria-describedby={`${p.id}-text`}
        onKeyDown={(ev) => {
          const n = p.punkte.length
          if (!n) return
          const jetzt = aktiv ?? (ev.key === 'ArrowLeft' ? n : -1)
          let neu: number | null = null
          if (ev.key === 'ArrowRight') neu = jetzt + 1
          else if (ev.key === 'ArrowLeft') neu = jetzt - 1
          else if (ev.key === 'Home') neu = 0
          else if (ev.key === 'End') neu = n - 1
          else if (ev.key === 'Escape') {
            setAktiv(null)
            return
          }
          if (neu === null) return
          ev.preventDefault()
          setPerTastatur(true)
          bewege(neu)
        }}
        onBlur={() => {
          setPerTastatur(false)
          setAktiv(null)
        }}
        style={{ height: `${hoehe}px` }}
      >
        {breite > 0 ? (
          <svg
            class={`diagramm__svg diagramm__svg--${p.stil}`}
            width={breite}
            height={hoehe}
            viewBox={`0 0 ${breite} ${hoehe}`}
            aria-hidden="true"
            focusable="false"
            onPointerMove={(ev) => {
              const r = (ev.currentTarget as SVGSVGElement).getBoundingClientRect()
              const px = ev.clientX - r.left
              if (px < links - 8 || px > breite - rechts + 8) return bewege(null)
              setPerTastatur(false)
              bewege(naechster(p.punkte, sx.invert(px)))
            }}
            onPointerDown={(ev) => {
              const r = (ev.currentTarget as SVGSVGElement).getBoundingClientRect()
              bewege(naechster(p.punkte, sx.invert(ev.clientX - r.left)))
            }}
            onPointerLeave={() => {
              if (!perTastatur) bewege(null)
            }}
          >
            <text class="achse__titel" x={0} y={12}>
              {p.yTitel}
            </text>
            {y.ticks.map((t, i) => (
              <g key={t}>
                {t !== 0 ? <line class="raster" x1={links} x2={breite - rechts} y1={sy(t)} y2={sy(t)} /> : null}
                <text class="achse__text" x={links - 8} y={sy(t)} dy="0.32em" text-anchor="end">
                  {yLabels[i]}
                </text>
              </g>
            ))}
            {p.stil === 'band' && aktiv !== null && p.bandBreite ? (
              <rect
                class="hover-band"
                x={sx(p.punkte[aktiv] - p.bandBreite / 2)}
                width={Math.max(1, sx(p.bandBreite) - sx(0))}
                y={oben}
                height={basis - oben}
              />
            ) : null}
            {referenzen.map((r) => (
              <g key={r.label}>
                <line class="referenz" x1={r.rx} x2={r.rx} y1={oben - 6} y2={basis} />
                <text class="referenz__text" x={r.x} y={oben + 4} text-anchor={r.anker}>
                  {r.label}
                </text>
              </g>
            ))}
            {p.zeichne({ x: sx, y: sy, breite, hoehe, oben, unten: basis, links, rechts, aktiv })}
            <line class="achse" x1={links} x2={breite - rechts} y1={basis} y2={basis} />
            {marken.map((t) => (
              <g key={t.x}>
                <line class="achse__tick" x1={t.cx} x2={t.cx} y1={basis} y2={basis + 4} />
                <text class="achse__text" x={t.cx} y={basis + 17} text-anchor={t.anker}>
                  {t.oben}
                </text>
                {t.unten ? (
                  <text class="achse__text achse__text--leise" x={t.cx} y={basis + 32} text-anchor={t.anker}>
                    {t.unten}
                  </text>
                ) : null}
              </g>
            ))}
            {p.xZeilen ? (
              <>
                <text class="achse__text achse__text--leise" x={links - 10} y={basis + 17} text-anchor="end">
                  {p.xZeilen[0]}
                </text>
                {p.xZeilen[1] ? (
                  <text class="achse__text achse__text--leise" x={links - 10} y={basis + 32} text-anchor="end">
                    {p.xZeilen[1]}
                  </text>
                ) : null}
              </>
            ) : null}
            {p.stil === 'linie' && aktiv !== null ? <line class="fadenkreuz" x1={ax} x2={ax} y1={oben} y2={basis} /> : null}
          </svg>
        ) : null}
        {inhalt ? (
          <div
            class={`tooltip${tooltipLinks ? ' tooltip--links' : ''}`}
            style={{ left: `${ax}px`, top: `${oben}px` }}
            aria-hidden="true"
          >
            <p class="tooltip__kopf">{inhalt.kopf}</p>
            <ul class="tooltip__zeilen">
              {inhalt.zeilen.map((z) => (
                <li key={z.name} class={z.ohneSchluessel ? 'tooltip__zeile tooltip__zeile--summe' : 'tooltip__zeile'}>
                  {z.ohneSchluessel ? <span class="schluessel schluessel--leer" /> : <Schluessel klasse={z.klasse} form={z.form} />}
                  <strong class="tooltip__wert">{z.wert}</strong>
                  <span class="tooltip__name">{z.name}</span>
                </li>
              ))}
            </ul>
            {inhalt.fuss ? <p class="tooltip__fuss">{inhalt.fuss}</p> : null}
          </div>
        ) : null}
      </div>
      <p class="sr-only" aria-live="polite">
        {perTastatur && inhalt ? tooltipText(inhalt) : ''}
      </p>
      <TabellenAnsicht tabelle={p.tabelle} />
    </figure>
  )
}
