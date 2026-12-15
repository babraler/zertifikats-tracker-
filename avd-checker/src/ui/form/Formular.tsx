/** Das Eingabeformular: Detailtiefe und die aufklappbaren Abschnitte. */
import type { ComponentChildren } from 'preact'
import { useMemo } from 'preact/hooks'
import { standardEingabe, type Eingabe } from '../../model/eingabe'
import type { FehlerListe } from '../state/pruefung'
import { feldOrt, SEKTIONEN, verborgeneAbweichungen, type SektionId } from '../state/sektionen'
import { Abschnitt } from './Abschnitt'
import { Auswahl } from './Auswahl'
import { FormularKontext, type FormularWerte } from './kontext'
import { AnnahmenFelder, annahmenVorschau, ExperteFelder, experteVorschau } from './abschnitte/Annahmen'
import { AuszahlungFelder, auszahlungVorschau } from './abschnitte/Auszahlung'
import { BeitraegeFelder, beitraegeVorschau } from './abschnitte/Beitraege'
import { EinkommenFelder, einkommenVorschau } from './abschnitte/Einkommen'
import { EtfFelder, etfVorschau } from './abschnitte/Etf'
import { KinderFelder, kinderVorschau } from './abschnitte/Kinder'
import { KostenFelder, kostenVorschau } from './abschnitte/Kosten'
import { PersonFelder, personVorschau } from './abschnitte/Person'

const INHALT: Record<SektionId, { felder: () => ComponentChildren; vorschau: (e: Eingabe) => string }> = {
  person: { felder: () => <PersonFelder />, vorschau: personVorschau },
  einkommen: { felder: () => <EinkommenFelder />, vorschau: einkommenVorschau },
  kinder: { felder: () => <KinderFelder />, vorschau: kinderVorschau },
  beitraege: { felder: () => <BeitraegeFelder />, vorschau: beitraegeVorschau },
  kosten: { felder: () => <KostenFelder />, vorschau: kostenVorschau },
  etf: { felder: () => <EtfFelder />, vorschau: etfVorschau },
  auszahlung: { felder: () => <AuszahlungFelder />, vorschau: auszahlungVorschau },
  annahmen: { felder: () => <AnnahmenFelder />, vorschau: annahmenVorschau },
  experte: { felder: () => <ExperteFelder />, vorschau: experteVorschau },
}

interface FormularProps {
  entwurf: Eingabe
  fehler: FehlerListe
  aendere: FormularWerte['aendere']
  offen: Record<SektionId, boolean>
  setzeOffen: (id: SektionId, offen: boolean) => void
}

export function Formular({ entwurf, fehler, aendere, offen, setzeOffen }: FormularProps) {
  const experte = entwurf.darstellung.detail === 'experte'
  const standard = useMemo(() => standardEingabe(), [])
  const kontext = useMemo<FormularWerte>(() => ({ entwurf, fehler, aendere, experte }), [entwurf, fehler, aendere, experte])

  // Fehler je Abschnitt; im einfachen Modus zählen auch verborgene Felder mit.
  const fehlerJeAbschnitt = useMemo(() => {
    const n: Partial<Record<SektionId, number>> = {}
    for (const k of fehler.keys()) {
      const ort = feldOrt(k)
      if (ort.sektion) n[ort.sektion] = (n[ort.sektion] ?? 0) + 1
    }
    return n
  }, [fehler])

  const zumExperten = () => aendere((d) => { d.darstellung.detail = 'experte' })

  return (
    <FormularKontext.Provider value={kontext}>
      <form class="formular" aria-label="Deine Angaben" noValidate onSubmit={(ev) => ev.preventDefault()}>
        <div class="formular__kopf">
          <Auswahl
            pfad="darstellung.detail"
            label="Detailtiefe"
            optionen={[
              { wert: 'einfach' as const, label: 'Einfach' },
              { wert: 'experte' as const, label: 'Experte' },
            ]}
            wert={entwurf.darstellung.detail}
            onWert={(v) => aendere((d) => { d.darstellung.detail = v })}
            hilfe={
              experte
                ? 'Alle Einstellungen, auch Phasen, Steuerdetails und der Finanzfluss-Modus.'
                : 'Nur die wichtigsten Angaben. Alles Weitere steht auf begründeten Standardwerten.'
            }
          />
        </div>
        {SEKTIONEN.filter((s) => s.id !== 'experte' || experte).map((s) => {
          const inhalt = INHALT[s.id]
          return (
            <Abschnitt
              key={s.id}
              id={s.id}
              titel={s.titel}
              vorschau={inhalt.vorschau(entwurf)}
              offen={offen[s.id]}
              onToggle={(o) => setzeOffen(s.id, o)}
              fehlerAnzahl={fehlerJeAbschnitt[s.id] ?? 0}
              verborgen={experte ? [] : verborgeneAbweichungen(s.id, entwurf, standard)}
              onExperte={zumExperten}
            >
              {inhalt.felder()}
            </Abschnitt>
          )
        })}
      </form>
    </FormularKontext.Provider>
  )
}
