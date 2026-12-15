/**
 * Überleitung vom Finanzfluss-Rechner zum eigenen Ergebnis. Rechnet erst beim Aufklappen
 * (rund zehn Simulationen) und danach verzögert bei jeder Änderung.
 */
import { useState } from 'preact/hooks'
import type { Eingabe } from '../../model/eingabe'
import { UeberleitungsDiagramm } from '../charts/UeberleitungsDiagramm'
import { Icon } from '../components/Icon'
import { useBruecke } from '../state/berechnung'

export function Ueberleitung({ eingabe }: { eingabe: Eingabe | null }) {
  const [offen, setOffen] = useState(false)
  const bruecke = useBruecke(eingabe, offen)
  return (
    <details
      class="block ueberleitung"
      onToggle={(ev) => setOffen((ev.currentTarget as HTMLDetailsElement).open)}
    >
      <summary class="ueberleitung__kopf">
        <span class="ueberleitung__titelzeile">
          <h2 class="block__titel" id="ueberleitung-titel">
            Von Finanzfluss zu deinem Ergebnis
          </h2>
          <span class="ueberleitung__text">
            Was jede Annahme dieses Rechners gegenüber dem Finanzfluss-Rechner ändert.
          </span>
        </span>
        <Icon name="chevron" class="ueberleitung__pfeil" />
      </summary>
      <div class="ueberleitung__inhalt" aria-busy={bruecke.rechnet}>
        {bruecke.schritte ? (
          <UeberleitungsDiagramm schritte={bruecke.schritte} titelId="ueberleitung-titel" />
        ) : bruecke.fehler ? null : (
          <p class="status">Die Überleitung wird berechnet …</p>
        )}
        {bruecke.fehler ? (
          <p class="status status--fehler" role="alert">
            <Icon name="fehler" />
            Die Überleitung ließ sich nicht berechnen: {bruecke.fehler}
          </p>
        ) : null}
      </div>
    </details>
  )
}
