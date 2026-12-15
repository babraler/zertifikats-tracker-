import { datumKurz } from '../../format'
import { DatumFeld } from '../TextFeld'
import { MonatFeld } from '../MonatFeld'
import { Schalter } from '../Schalter'
import { ZahlFeld } from '../ZahlFeld'
import { useFormular } from '../kontext'
import { setzeAuszahlungsalter, setzeVertragsbeginn } from '../sync'
import type { Eingabe } from '../../../model/eingabe'

export function personVorschau(e: Eingabe): string {
  return `geboren ${datumKurz(e.person.geburtsdatum)}, Auszahlung ab ${Number.isFinite(e.person.auszahlungAbAlter) ? e.person.auszahlungAbAlter : '–'}`
}

export function PersonFelder() {
  const { entwurf: e, aendere, experte } = useFormular()
  const p = e.person
  return (
    <>
      <DatumFeld
        pfad="person.geburtsdatum"
        label="Geburtsdatum"
        wert={p.geburtsdatum}
        onWert={(v) => aendere((d) => void (d.person.geburtsdatum = v))}
        min="1940-01-01"
        max="2012-12-31"
        hilfe="Bestimmt dein Alter, den Berufseinsteigerbonus und den Beginn der Auszahlung."
        breite="voll"
      />
      <ZahlFeld
        pfad="person.auszahlungAbAlter"
        label="Auszahlung ab Alter"
        einheit="Jahre"
        nachkomma={0}
        gruppieren={false}
        schritt={1}
        wert={p.auszahlungAbAlter}
        onWert={(v) => aendere((d) => setzeAuszahlungsalter(d, v))}
        hilfe="Beginn im Monat nach diesem Geburtstag. Möglich sind 65 bis 70; ab 62 nur, wenn eine gesetzliche Altersrente früher beginnt."
        breite="voll"
      />
      {experte ? (
        <>
          <MonatFeld
            pfad="person.vertragsbeginn"
            label="Vertragsbeginn"
            wert={p.vertragsbeginn}
            onWert={(v) => aendere((d) => setzeVertragsbeginn(d, v))}
            hilfe="Erster Beitragsmonat, frühestens Januar 2027."
          />
          <Schalter
            pfad="person.fruehereGesetzlicheRente"
            label="Eine gesetzliche Altersrente beginnt vor 65"
            wert={p.fruehereGesetzlicheRente}
            onWert={(v) => aendere((d) => void (d.person.fruehereGesetzlicheRente = v))}
            hilfe="Nur dann darf die Auszahlung schon ab 62 beginnen, z. B. bei einer Altersrente für schwerbehinderte Menschen."
          />
          <ZahlFeld
            pfad="person.auszahlplanBisAlter"
            label="Auszahlplan bis Alter"
            einheit="Jahre"
            nachkomma={0}
            gruppieren={false}
            schritt={1}
            wert={p.auszahlplanBisAlter}
            onWert={(v) => aendere((d) => void (d.person.auszahlplanBisAlter = v))}
            hilfe="Ende der Auszahlung, mindestens 85."
            breite="voll"
          />
        </>
      ) : null}
    </>
  )
}
