/**
 * (d) Von Finanzfluss zu deinem Ergebnis: Schritt für Schritt, was jede Abweichung
 * vom Finanzfluss-Rechner an der Netto-Monatsrate im ersten Jahr ändert.
 * Punktdiagramm je Schritt auf gemeinsamer Achse, alle Werte zusätzlich als Text.
 * Die Achse zeigt nur den Ausschnitt mit den Werten (Punkte kodieren Lage, nicht Länge).
 */
import type { BrueckenSchritt } from '../../model/ergebnis'
import { achsenZahl, euro, euroDifferenz } from '../format'
import { textBreite } from './kollision'
import { achseBereich, linear } from './skala'
import { useBreite } from './useBreite'
import { Schluessel } from './ZeitDiagramm'

interface Props {
  schritte: readonly BrueckenSchritt[]
  /** ID einer sichtbaren Überschrift außerhalb (z. B. im aufklappbaren Kopf). */
  titelId: string
}

const RAND = 10

/** Änderung zum Schritt davor; „±0 €“ macht sichtbar, dass sich nichts geändert hat. */
function aenderung(jetzt: number, vorher: number): string {
  return Math.round(jetzt) === Math.round(vorher) ? '±0 €' : euroDifferenz(jetzt, vorher)
}

export function UeberleitungsDiagramm({ schritte, titelId }: Props) {
  const [ref, breite] = useBreite<HTMLDivElement>()
  if (!schritte.length) return null
  const werte = schritte.flatMap((s) => [s.avdNettoMonat, s.etfNettoMonat])
  const a = achseBereich(Math.min(...werte), Math.max(...werte), breite > 0 && breite < 300 ? 2 : 4)
  const x = linear([a.min, a.max], [RAND, Math.max(RAND + 10, breite - RAND)])
  const erster = schritte[0]
  const letzter = schritte[schritte.length - 1]

  return (
    <figure class="bruecke" aria-labelledby={titelId}>
      <figcaption class="diagramm__kopf">
        <p class="diagramm__untertitel">
          Netto je Monat im ersten Auszahlungsjahr, nominal. Jeder Schritt übernimmt eine Annahme dieses Rechners; die
          Änderung bezieht sich auf den Schritt davor.
        </p>
      </figcaption>
      <ul class="legende">
        <li class="legende__eintrag">
          <Schluessel klasse="serie--avd" form="flaeche" />
          AVD
        </li>
        <li class="legende__eintrag">
          <Schluessel klasse="serie--etf" form="flaeche" />
          ETF-Sparplan
        </li>
      </ul>
      <p class="sr-only">
        {`Finanzfluss-Ausgangswert: AVD ${euro(erster.avdNettoMonat)}, ETF-Sparplan ${euro(erster.etfNettoMonat)}. ` +
          `Dein Ergebnis: AVD ${euro(letzter.avdNettoMonat)}, ETF-Sparplan ${euro(letzter.etfNettoMonat)}.`}
      </p>
      <div class="bruecke__achse" aria-hidden="true">
        <span class="bruecke__achsentitel">Euro je Monat (Ausschnitt)</span>
        <div ref={ref} class="bruecke__achsenflaeche">
          {breite > 0 ? (
            <svg width={breite} height={22} viewBox={`0 0 ${breite} 22`} focusable="false">
              {a.ticks.map((t) => {
                const halb = textBreite(achsenZahl(t)) / 2
                const anker = x(t) - halb < 0 ? 'start' : x(t) + halb > breite ? 'end' : 'middle'
                return (
                  <g key={t}>
                    <text class="achse__text" x={x(t)} y={12} text-anchor={anker}>
                      {achsenZahl(t)}
                    </text>
                    <line class="achse__tick" x1={x(t)} x2={x(t)} y1={16} y2={22} />
                  </g>
                )
              })}
            </svg>
          ) : null}
        </div>
      </div>
      <ol class="bruecke__liste">
        {schritte.map((s, i) => {
          const vor = i > 0 ? schritte[i - 1] : null
          const xa = x(s.avdNettoMonat)
          const xe = x(s.etfNettoMonat)
          return (
            <li key={s.id} class={i === 0 || i === schritte.length - 1 ? 'bruecke__schritt bruecke__schritt--rand' : 'bruecke__schritt'}>
              <div class="bruecke__text">
                <p class="bruecke__titel">{s.titel}</p>
                <p class="bruecke__erklaerung">{s.erklaerung}</p>
              </div>
              <div class="bruecke__werte">
                {breite > 0 ? (
                  <svg class="bruecke__svg" width={breite} height={20} viewBox={`0 0 ${breite} 20`} aria-hidden="true" focusable="false">
                    {a.ticks.map((t) => (
                      <line key={t} class="raster" x1={x(t)} x2={x(t)} y1={0} y2={20} />
                    ))}
                    <line class="bruecke__verbindung" x1={Math.min(xa, xe)} x2={Math.max(xa, xe)} y1={10} y2={10} />
                    <circle class="punkt serie--etf" cx={xe} cy={10} r={5} />
                    <circle class="punkt serie--avd" cx={xa} cy={10} r={5} />
                  </svg>
                ) : null}
                <p class="bruecke__zahlen">
                  <span>
                    <Schluessel klasse="serie--avd" form="flaeche" />
                    AVD <strong>{euro(s.avdNettoMonat)}</strong>
                    {vor ? <span class="bruecke__delta"> ({aenderung(s.avdNettoMonat, vor.avdNettoMonat)})</span> : null}
                  </span>
                  <span>
                    <Schluessel klasse="serie--etf" form="flaeche" />
                    ETF <strong>{euro(s.etfNettoMonat)}</strong>
                    {vor ? <span class="bruecke__delta"> ({aenderung(s.etfNettoMonat, vor.etfNettoMonat)})</span> : null}
                  </span>
                </p>
              </div>
            </li>
          )
        })}
      </ol>
    </figure>
  )
}
