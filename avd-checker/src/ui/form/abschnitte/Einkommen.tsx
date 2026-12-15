import type { Eingabe, EinkommensPhase } from '../../../model/eingabe'
import { euro } from '../../format'
import { Auswahl } from '../Auswahl'
import { PhasenListe } from '../PhasenListe'
import { ZahlFeld } from '../ZahlFeld'
import { useFormular } from '../kontext'
import { setzeKirchensteuer, setzeVeranlagung } from '../sync'

const ERKLAERUNG_ID = 'erklaerung-brutto-zve'

export const KIRCHENSTEUER_OPTIONEN = [
  { wert: 0 as const, label: 'keine' },
  { wert: 8 as const, label: '8 %' },
  { wert: 9 as const, label: '9 %' },
]

export const VERANLAGUNG_OPTIONEN = [
  { wert: 'einzeln' as const, label: 'einzeln' },
  { wert: 'zusammen' as const, label: 'zusammen (Splitting)' },
]

export function einkommenVorschau(e: Eingabe): string {
  const p0 = e.einkommen.phasen[0]
  if (!p0) return ''
  const teile = [`${euro(p0.betrag)} ${p0.art === 'brutto' ? 'brutto' : 'zvE'}`]
  if (e.einkommen.phasen.length > 1) teile.push(`${e.einkommen.phasen.length} Phasen`)
  teile.push(e.einkommen.kirchensteuer ? `Kirchensteuer ${e.einkommen.kirchensteuer} %` : 'ohne Kirchensteuer')
  return teile.join(', ')
}

function BruttoZveErklaerung() {
  return (
    <p class="erklaerung feld feld--voll" id={ERKLAERUNG_ID}>
      Der AVD-Beitrag wird nicht vom Brutto abgezogen, sondern aus dem Netto gezahlt. Der Steuervorteil kommt über
      die Steuererklärung (Sonderausgabenabzug) – dafür zählt das zu versteuernde Einkommen. Der Rechner schätzt es aus
      dem Brutto; genauer wird es mit dem zvE aus dem Steuerbescheid.
    </p>
  )
}

function betragsLabel(art: EinkommensPhase['art']): string {
  return art === 'brutto' ? 'Bruttogehalt pro Jahr' : 'Zu versteuerndes Einkommen pro Jahr'
}

function EinfacheFelder() {
  const { entwurf: e, aendere } = useFormular()
  const p0 = e.einkommen.phasen[0]
  const weitere = e.einkommen.phasen.slice(1)
  return (
    <>
      <ZahlFeld
        pfad="einkommen.phasen.0.betrag"
        label={betragsLabel(p0.art)}
        einheit="€"
        einheitSr="in Euro"
        nachkomma={0}
        schritt={1000}
        wert={p0.betrag}
        onWert={(v) => aendere((d) => { d.einkommen.phasen[0].betrag = v })}
        beschriebenVon={ERKLAERUNG_ID}
      />
      <ZahlFeld
        pfad="einkommen.phasen.0.steigerung"
        label="Steigerung pro Jahr"
        einheit="%"
        einheitSr="in Prozent"
        nachkomma={2}
        schritt={0.5}
        wert={p0.steigerung}
        onWert={(v) => aendere((d) => { d.einkommen.phasen[0].steigerung = v })}
      />
      <BruttoZveErklaerung />
      {weitere.length > 0 ? (
        <p class="feld feld--voll feld__hinweis">
          Ab {weitere[0].abJahr} {weitere.length === 1 ? 'gilt eine weitere Einkommensphase' : `gelten ${weitere.length} weitere Einkommensphasen`} aus dem
          Expertenmodus.
        </p>
      ) : null}
      <Auswahl
        pfad="einkommen.kirchensteuer"
        label="Kirchensteuer"
        optionen={KIRCHENSTEUER_OPTIONEN}
        wert={e.einkommen.kirchensteuer}
        onWert={(v) => aendere((d) => setzeKirchensteuer(d, v))}
        hilfe="8 % in Bayern und Baden-Württemberg, sonst 9 %."
      />
    </>
  )
}

function ExpertenFelder() {
  const { entwurf: e, aendere } = useFormular()
  const ek = e.einkommen
  return (
    <>
      <BruttoZveErklaerung />
      <PhasenListe
        titel="Einkommensphasen"
        hilfe="Jede Phase gilt bis zum Beginn der nächsten, z. B. Gehaltssprung, Elternzeit oder Teilzeit."
        eintraege={ek.phasen}
        max={20}
        phasenTitel={(p, i) => (i + 1 < ek.phasen.length ? `${p.abJahr} bis ${ek.phasen[i + 1].abJahr - 1}` : `ab ${p.abJahr}`)}
        neuText="Einkommensphase hinzufügen"
        onNeu={() =>
          aendere((d) => {
            const letzte = d.einkommen.phasen[d.einkommen.phasen.length - 1]
            const ab = Number.isFinite(letzte.abJahr) ? Math.min(2100, letzte.abJahr + 5) : 2032
            d.einkommen.phasen.push({ ...letzte, abJahr: ab })
          })
        }
        onEntfernen={(i) => aendere((d) => { d.einkommen.phasen.splice(i, 1) })}
        felder={(p, i) => (
          <>
            <ZahlFeld
              pfad={`einkommen.phasen.${i}.abJahr`}
              label="Ab Jahr"
              nachkomma={0}
              gruppieren={false}
              schritt={1}
              wert={p.abJahr}
              onWert={(v) => aendere((d) => { d.einkommen.phasen[i].abJahr = v })}
            />
            <Auswahl
              pfad={`einkommen.phasen.${i}.art`}
              label="Angabe als"
              breite="halb"
              optionen={[
                { wert: 'brutto' as const, label: 'Brutto' },
                { wert: 'zve' as const, label: 'zvE' },
              ]}
              wert={p.art}
              onWert={(v) => aendere((d) => { d.einkommen.phasen[i].art = v })}
            />
            <ZahlFeld
              pfad={`einkommen.phasen.${i}.betrag`}
              label={betragsLabel(p.art)}
              einheit="€"
              einheitSr="in Euro"
              nachkomma={0}
              schritt={1000}
              wert={p.betrag}
              onWert={(v) => aendere((d) => { d.einkommen.phasen[i].betrag = v })}
              beschriebenVon={ERKLAERUNG_ID}
            />
            <ZahlFeld
              pfad={`einkommen.phasen.${i}.steigerung`}
              label="Steigerung pro Jahr"
              einheit="%"
              einheitSr="in Prozent"
              schritt={0.5}
              wert={p.steigerung}
              onWert={(v) => aendere((d) => { d.einkommen.phasen[i].steigerung = v })}
            />
          </>
        )}
      />
      <ZahlFeld
        pfad="einkommen.weitereAbzuege"
        label="Weitere Abzüge pro Jahr"
        einheit="€"
        einheitSr="in Euro"
        nachkomma={0}
        wert={ek.weitereAbzuege}
        onWert={(v) => aendere((d) => { d.einkommen.weitereAbzuege = v })}
        hilfe="Nur bei Brutto: Abzüge über die Pauschbeträge hinaus, z. B. höhere Werbungskosten."
        breite="voll"
      />
      <Auswahl
        pfad="einkommen.kirchensteuer"
        label="Kirchensteuer"
        optionen={KIRCHENSTEUER_OPTIONEN}
        wert={ek.kirchensteuer}
        onWert={(v) => aendere((d) => setzeKirchensteuer(d, v))}
        hilfe="8 % in Bayern und Baden-Württemberg, sonst 9 %."
      />
      <Auswahl
        pfad="einkommen.veranlagung"
        label="Veranlagung"
        optionen={VERANLAGUNG_OPTIONEN}
        wert={ek.veranlagung}
        onWert={(v) => aendere((d) => setzeVeranlagung(d, v))}
        hilfe="Bei Zusammenveranlagung das gemeinsame Einkommen beider Partner eingeben."
      />
      <Auswahl
        pfad="einkommen.tarifFortschreibung"
        label="Steuertarif in künftigen Jahren"
        stil="karten"
        optionen={[
          { wert: 'inflation' as const, label: 'Mit der Inflation fortschreiben', beschreibung: 'Grundfreibetrag und Tarifzonen steigen wie die Preise.' },
          { wert: 'eingefroren' as const, label: 'Eingefroren', beschreibung: 'Tarif 2026 für alle Jahre (wie Finanzfluss).' },
          { wert: 'eigene' as const, label: 'Eigener Satz', beschreibung: 'Tarifeckwerte steigen um einen festen Prozentsatz.' },
        ]}
        wert={ek.tarifFortschreibung}
        onWert={(v) => aendere((d) => { d.einkommen.tarifFortschreibung = v })}
      />
      {ek.tarifFortschreibung === 'eigene' ? (
        <ZahlFeld
          pfad="einkommen.tarifFortschreibungProzent"
          label="Fortschreibung pro Jahr"
          einheit="%"
          einheitSr="in Prozent"
          schritt={0.5}
          wert={ek.tarifFortschreibungProzent}
          onWert={(v) => aendere((d) => { d.einkommen.tarifFortschreibungProzent = v })}
        />
      ) : null}
      <Auswahl
        pfad="einkommen.erstattung"
        label="Zulagen und Steuererstattung kommen"
        stil="karten"
        optionen={[
          { wert: 'folgejahr' as const, label: 'Im Folgejahr', beschreibung: 'Gutschrift am 1. Juli des Folgejahres.' },
          { wert: 'sofort' as const, label: 'Am Ende des Beitragsjahres', beschreibung: 'Wie Finanzfluss.' },
        ]}
        wert={ek.erstattung}
        onWert={(v) => aendere((d) => { d.einkommen.erstattung = v })}
      />
      <Auswahl
        pfad="einkommen.steuerersparnisVerwendung"
        label="Steuerersparnis"
        optionen={[
          { wert: 'avd' as const, label: 'ins AVD einzahlen' },
          { wert: 'konsum' as const, label: 'ausgeben' },
        ]}
        wert={ek.steuerersparnisVerwendung}
        onWert={(v) => aendere((d) => { d.einkommen.steuerersparnisVerwendung = v })}
        hilfe="Ausgegebene Erstattungen werden nur ausgewiesen; sie fehlen später in der Auszahlung."
      />
    </>
  )
}

export function EinkommenFelder() {
  const { experte } = useFormular()
  return experte ? <ExpertenFelder /> : <EinfacheFelder />
}
