import type { Eingabe } from '../../../model/eingabe'
import { euro } from '../../format'
import { Auswahl } from '../Auswahl'
import { PhasenListe } from '../PhasenListe'
import { Schalter } from '../Schalter'
import { ZahlFeld } from '../ZahlFeld'
import { useFormular } from '../kontext'

export function beitraegeVorschau(e: Eingabe): string {
  const b0 = e.avd.beitragsphasen[0]
  const teile = [`${euro(b0?.monatsbeitrag)} im Monat`]
  if (e.avd.beitragsphasen.length > 1) teile.push(`${e.avd.beitragsphasen.length} Phasen`)
  return teile.join(', ')
}

const BEITRAG_HILFE =
  'Dein Eigenbeitrag aus dem Netto. Gefördert werden bis 150 € im Monat (1.800 € im Jahr); Zulagen gibt es ab 10 € im Monat. Der ETF-Sparplan im Vergleich bekommt jeden Monat denselben Betrag.'

export function BeitraegeFelder() {
  const { entwurf: e, aendere, experte } = useFormular()
  const avd = e.avd
  if (!experte) {
    const weitere = avd.beitragsphasen.slice(1)
    return (
      <>
        <ZahlFeld
          pfad="avd.beitragsphasen.0.monatsbeitrag"
          label="Monatsbeitrag"
          einheit="€/Monat"
          einheitSr="in Euro pro Monat"
          nachkomma={2}
          schritt={10}
          wert={avd.beitragsphasen[0].monatsbeitrag}
          onWert={(v) => aendere((d) => { d.avd.beitragsphasen[0].monatsbeitrag = v })}
          hilfe={BEITRAG_HILFE}
          breite="voll"
        />
        {weitere.length > 0 ? (
          <p class="feld feld--voll feld__hinweis">
            Ab {weitere[0].abJahr} {weitere.length === 1 ? 'gilt eine weitere Beitragsphase' : `gelten ${weitere.length} weitere Beitragsphasen`} aus dem Expertenmodus.
          </p>
        ) : null}
      </>
    )
  }
  return (
    <>
      <PhasenListe
        titel="Beitragsphasen"
        hilfe={`${BEITRAG_HILFE} 0 € bedeutet eine Beitragspause.`}
        eintraege={avd.beitragsphasen}
        max={20}
        phasenTitel={(p, i) =>
          i + 1 < avd.beitragsphasen.length ? `${p.abJahr} bis ${avd.beitragsphasen[i + 1].abJahr - 1}` : `ab ${p.abJahr}`
        }
        neuText="Beitragsphase hinzufügen"
        onNeu={() =>
          aendere((d) => {
            const letzte = d.avd.beitragsphasen[d.avd.beitragsphasen.length - 1]
            const ab = Number.isFinite(letzte.abJahr) ? Math.min(2100, letzte.abJahr + 3) : 2030
            d.avd.beitragsphasen.push({ abJahr: ab, monatsbeitrag: letzte.monatsbeitrag })
          })
        }
        onEntfernen={(i) => aendere((d) => { d.avd.beitragsphasen.splice(i, 1) })}
        felder={(p, i) => (
          <>
            <ZahlFeld
              pfad={`avd.beitragsphasen.${i}.abJahr`}
              label="Ab Jahr"
              nachkomma={0}
              gruppieren={false}
              schritt={1}
              wert={p.abJahr}
              onWert={(v) => aendere((d) => { d.avd.beitragsphasen[i].abJahr = v })}
            />
            <ZahlFeld
              pfad={`avd.beitragsphasen.${i}.monatsbeitrag`}
              label="Monatsbeitrag"
              einheit="€/Monat"
              einheitSr="in Euro pro Monat"
              schritt={10}
              wert={p.monatsbeitrag}
              onWert={(v) => aendere((d) => { d.avd.beitragsphasen[i].monatsbeitrag = v })}
            />
          </>
        )}
      />
      <ZahlFeld
        pfad="avd.dynamik"
        label="Dynamik"
        einheit="% p. a."
        einheitSr="Prozent pro Jahr"
        schritt={0.5}
        wert={avd.dynamik}
        onWert={(v) => aendere((d) => { d.avd.dynamik = v })}
        hilfe="Beitrag steigt ab dem zweiten Jahr einer Phase."
      />
      <ZahlFeld
        pfad="avd.startkapital"
        label="Startkapital"
        einheit="€"
        einheitSr="in Euro"
        nachkomma={0}
        wert={avd.startkapital}
        onWert={(v) => aendere((d) => { d.avd.startkapital = v })}
        hilfe="Z. B. Übertrag aus einem anderen Vertrag."
      />
      <Auswahl
        pfad="avd.zahlweise"
        label="Zahlweise"
        optionen={[
          { wert: 'monatlich' as const, label: 'monatlich' },
          { wert: 'jaehrlich' as const, label: 'jährlich zum Jahresende' },
        ]}
        wert={avd.zahlweise}
        onWert={(v) => aendere((d) => { d.avd.zahlweise = v })}
        hilfe="Jährlich zum Jahresende rechnet wie Finanzfluss."
      />
      <Auswahl
        pfad="avd.vertraege"
        label="Geförderte Verträge"
        optionen={[
          { wert: 1 as const, label: '1 Vertrag' },
          { wert: 2 as const, label: '2 Verträge' },
        ]}
        wert={avd.vertraege}
        onWert={(v) => aendere((d) => { d.avd.vertraege = v })}
        hilfe="Je Vertrag bis 6.840 € im Jahr; gefördert werden insgesamt höchstens 1.800 €."
      />
      <Schalter
        pfad="avd.berufseinsteigerbonus"
        label="Berufseinsteigerbonus beantragen"
        wert={avd.berufseinsteigerbonus}
        onWert={(v) => aendere((d) => { d.avd.berufseinsteigerbonus = v })}
        hilfe="Einmalig 200 €, wenn du zu Beginn des Beitragsjahres jünger als 25 bist."
      />
      <Schalter
        pfad="avd.foerderberechtigt"
        label="Förderberechtigt"
        wert={avd.foerderberechtigt}
        onWert={(v) => aendere((d) => { d.avd.foerderberechtigt = v })}
        hilfe="Z. B. rentenversicherungspflichtig beschäftigt. Ohne Förderberechtigung gibt es weder Zulagen noch Steuervorteil."
      />
    </>
  )
}
