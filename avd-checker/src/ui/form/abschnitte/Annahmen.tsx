import type { Eingabe } from '../../../model/eingabe'
import { prozentZahl } from '../../format'
import { Auswahl } from '../Auswahl'
import { Schalter } from '../Schalter'
import { ZahlFeld } from '../ZahlFeld'
import { useFormular } from '../kontext'

export function annahmenVorschau(e: Eingabe): string {
  return `Rendite ${prozentZahl(e.annahmen.renditeAnspar)}, Inflation ${prozentZahl(e.annahmen.inflation)}`
}

export function AnnahmenFelder() {
  const { entwurf: e, aendere, experte } = useFormular()
  const a = e.annahmen
  return (
    <>
      <ZahlFeld
        pfad="annahmen.renditeAnspar"
        label={experte ? 'Rendite in der Ansparphase' : 'Rendite'}
        einheit="% p. a."
        einheitSr="Prozent pro Jahr"
        schritt={0.1}
        wert={a.renditeAnspar}
        onWert={(v) => aendere((d) => { d.annahmen.renditeAnspar = v })}
        hilfe="Marktrendite vor Fondskosten, für AVD und ETF gleich. 6,2 % abzüglich 0,2 % TER entsprechen den 6 % von Finanzfluss."
      />
      <ZahlFeld
        pfad="annahmen.inflation"
        label="Inflation"
        einheit="% p. a."
        einheitSr="Prozent pro Jahr"
        schritt={0.1}
        wert={a.inflation}
        onWert={(v) => aendere((d) => { d.annahmen.inflation = v })}
        hilfe="Rechnet Beträge in heutige Kaufkraft um."
      />
      {experte ? (
        <>
          <ZahlFeld
            pfad="annahmen.renditeAuszahlung"
            label="Rendite in der Auszahlphase"
            einheit="% p. a."
            einheitSr="Prozent pro Jahr"
            schritt={0.1}
            wert={a.renditeAuszahlung}
            onWert={(v) => aendere((d) => { d.annahmen.renditeAuszahlung = v })}
            hilfe="Meist niedriger, weil im Alter vorsichtiger angelegt wird."
          />
          <ZahlFeld
            pfad="annahmen.basisjahr"
            label="Basisjahr der Kaufkraft"
            nachkomma={0}
            gruppieren={false}
            schritt={1}
            wert={a.basisjahr}
            onWert={(v) => aendere((d) => { d.annahmen.basisjahr = v })}
            hilfe="„Heutige Kaufkraft“ bezieht sich auf dieses Jahr."
          />
          <Schalter
            pfad="annahmen.etfRenditeAbweichend"
            label="Eigene Rendite für den ETF"
            wert={a.etfRenditeAbweichend !== null}
            onWert={(v) => aendere((d) => { d.annahmen.etfRenditeAbweichend = v ? d.annahmen.renditeAnspar : null })}
            hilfe="Zum Beispiel, wenn der ETF anders anlegt als die Fonds im AVD."
          />
          {a.etfRenditeAbweichend !== null ? (
            <ZahlFeld
              pfad="annahmen.etfRenditeAbweichend"
              label="ETF-Rendite in der Ansparphase"
              einheit="% p. a."
              einheitSr="Prozent pro Jahr"
              schritt={0.1}
              wert={a.etfRenditeAbweichend}
              onWert={(v) => aendere((d) => { d.annahmen.etfRenditeAbweichend = v })}
              breite="voll"
            />
          ) : null}
          <ZahlFeld
            pfad="annahmen.foerderbetraegeDynamik"
            label="Förderbeträge steigen um"
            einheit="% p. a."
            einheitSr="Prozent pro Jahr"
            schritt={0.5}
            wert={a.foerderbetraegeDynamik}
            onWert={(v) => aendere((d) => { d.annahmen.foerderbetraegeDynamik = v })}
            hilfe="Was wäre, wenn die gesetzlichen Beträge (1.800 €, 540 €, 300 € …) mitwachsen? Gesetzlich sind sie fest."
            breite="voll"
          />
        </>
      ) : null}
    </>
  )
}

export function experteVorschau(e: Eingabe): string {
  const werte = { real: 'heutige Kaufkraft', nominal: 'nominal', beides: 'real und nominal' }[e.darstellung.werte]
  return `${e.ffKompatibel ? 'Finanzfluss-Modus an' : 'Finanzfluss-Modus aus'}, Beträge ${werte}`
}

export function ExperteFelder() {
  const { entwurf: e, aendere } = useFormular()
  return (
    <>
      <Auswahl
        pfad="darstellung.werte"
        label="Hauptzahlen zeigen"
        optionen={[
          { wert: 'real' as const, label: 'heutige Kaufkraft' },
          { wert: 'nominal' as const, label: 'nominal' },
          { wert: 'beides' as const, label: 'beides' },
        ]}
        wert={e.darstellung.werte}
        onWert={(v) => aendere((d) => { d.darstellung.werte = v })}
        hilfe="Heutige Kaufkraft: was die Beträge nach Abzug der Inflation wert sind."
      />
      <Schalter
        pfad="ffKompatibel"
        label="Finanzfluss-kompatibler Modus"
        wert={e.ffKompatibel}
        onWert={(v) => aendere((d) => { d.ffKompatibel = v })}
        hilfe="Schaltet alle Abweichungen vom Finanzfluss-Rechner ab – zum Vergleichen und Prüfen."
      />
    </>
  )
}
