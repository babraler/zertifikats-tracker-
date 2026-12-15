/** Kopf: Wortmarke, ein Satz zum Zweck und rechts die Profilverwaltung. */
import type { ComponentChildren } from 'preact'

export function Kopfzeile({ children }: { children?: ComponentChildren }) {
  return (
    <header class="kopf">
      <div class="kopf__marke">
        <h1 class="wortmarke">AVD-Checker</h1>
        <p class="kopf__satz">Altersvorsorgedepot oder ETF-Sparplan? Rechne es mit deinen eigenen Zahlen nach.</p>
      </div>
      {children}
    </header>
  )
}
