import type { Eingabe } from '../../../model/eingabe'
import { prozentZahl } from '../../format'
import { Auswahl } from '../Auswahl'
import { ZahlFeld } from '../ZahlFeld'
import { useFormular } from '../kontext'

export function kostenVorschau(e: Eingabe): string {
  const k = e.avd.kosten
  return k.modus === 'effektiv'
    ? `${prozentZahl(k.effektivkosten)} Effektivkosten`
    : `Einzelkosten: ${prozentZahl(k.ter)} TER, ${prozentZahl(k.depotkosten)} Depot`
}

const EFFEKTIV_HILFE =
  'Alle laufenden Kosten inklusive Fondskosten als eine Zahl – so steht sie im Produktinformationsblatt. Das öffentliche Standarddepot darf höchstens 1,0 % kosten.'

export function KostenFelder() {
  const { entwurf: e, aendere, experte } = useFormular()
  const k = e.avd.kosten

  const effektivFeld = (
    <ZahlFeld
      pfad="avd.kosten.effektivkosten"
      label="Effektivkosten"
      einheit="% p. a."
      einheitSr="Prozent pro Jahr"
      schritt={0.1}
      wert={k.effektivkosten}
      deaktiviert={!experte && k.modus === 'einzeln'}
      onWert={(v) => aendere((d) => { d.avd.kosten.effektivkosten = v })}
      hilfe={!experte && k.modus === 'einzeln' ? 'Im Expertenmodus sind Einzelkosten eingestellt; dieser Wert wird gerade nicht verwendet.' : EFFEKTIV_HILFE}
      breite="voll"
    />
  )
  if (!experte) return effektivFeld

  return (
    <>
      <Auswahl
        pfad="avd.kosten.modus"
        label="Kostenangabe"
        stil="karten"
        optionen={[
          { wert: 'effektiv' as const, label: 'Effektivkosten', beschreibung: 'Eine Zahl für alle Kosten.' },
          { wert: 'einzeln' as const, label: 'Einzelkosten', beschreibung: 'Fonds, Depot, feste Gebühren, Ausgabeaufschlag und Abschlusskosten getrennt.' },
        ]}
        wert={k.modus}
        onWert={(v) => aendere((d) => { d.avd.kosten.modus = v })}
      />
      {k.modus === 'effektiv' ? (
        effektivFeld
      ) : (
        <>
          <ZahlFeld
            pfad="avd.kosten.ter"
            label="Fondskosten (TER)"
            einheit="% p. a."
            einheitSr="Prozent pro Jahr"
            schritt={0.05}
            wert={k.ter}
            onWert={(v) => aendere((d) => { d.avd.kosten.ter = v })}
          />
          <ZahlFeld
            pfad="avd.kosten.depotkosten"
            label="Depot- und Plattformkosten"
            einheit="% p. a."
            einheitSr="Prozent pro Jahr"
            schritt={0.05}
            wert={k.depotkosten}
            onWert={(v) => aendere((d) => { d.avd.kosten.depotkosten = v })}
          />
          <ZahlFeld
            pfad="avd.kosten.fixkostenJahr"
            label="Feste Gebühr pro Jahr"
            einheit="€"
            einheitSr="in Euro"
            wert={k.fixkostenJahr}
            onWert={(v) => aendere((d) => { d.avd.kosten.fixkostenJahr = v })}
          />
          <ZahlFeld
            pfad="avd.kosten.ausgabeaufschlag"
            label="Ausgabeaufschlag"
            einheit="%"
            einheitSr="Prozent je Einzahlung"
            schritt={0.5}
            wert={k.ausgabeaufschlag}
            onWert={(v) => aendere((d) => { d.avd.kosten.ausgabeaufschlag = v })}
            hilfe="Je Einzahlung, auch auf Zulagen."
          />
          <ZahlFeld
            pfad="avd.kosten.abschlusskostenEuro"
            label="Abschluss- und Vertriebskosten"
            einheit="€"
            einheitSr="in Euro insgesamt"
            nachkomma={0}
            wert={k.abschlusskostenEuro}
            onWert={(v) => aendere((d) => { d.avd.kosten.abschlusskostenEuro = v })}
            hilfe="Gesamtbetrag; wird gleichmäßig auf die Ansparmonate verteilt."
            breite="voll"
          />
        </>
      )}
    </>
  )
}
