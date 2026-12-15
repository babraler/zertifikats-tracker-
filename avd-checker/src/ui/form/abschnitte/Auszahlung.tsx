import type { Eingabe } from '../../../model/eingabe'
import { euro } from '../../format'
import { Auswahl } from '../Auswahl'
import { PhasenListe } from '../PhasenListe'
import { Schalter } from '../Schalter'
import { ZahlFeld } from '../ZahlFeld'
import { useFormular } from '../kontext'
import { KIRCHENSTEUER_OPTIONEN, VERANLAGUNG_OPTIONEN } from './Einkommen'

export const MODELL_TEXT = {
  konstant: {
    titel: 'Konstante Rate',
    satz: 'Jeden Monat derselbe Betrag bis zum Ende des Auszahlplans; künftige Erträge sind schon eingerechnet (wie bei Finanzfluss).',
  },
  auszahlplan: {
    titel: 'Gesetzlicher Auszahlplan',
    satz: 'Die Rate wird regelmäßig neu festgesetzt: Restkapital geteilt durch die verbleibenden Monate. Sie beginnt niedriger und steigt meist mit den Jahren.',
  },
} as const

export function auszahlungVorschau(e: Eingabe): string {
  const z0 = e.auszahlung.ruhestand.phasen[0]
  return `${MODELL_TEXT[e.auszahlung.modell].titel}, zvE im Ruhestand ${euro(z0?.zve)}`
}

export function AuszahlungFelder() {
  const { entwurf: e, aendere, experte } = useFormular()
  const a = e.auszahlung
  const r = a.ruhestand
  const kaufkraft = r.inHeutigerKaufkraft ? 'in heutiger Kaufkraft' : 'nominal'

  return (
    <>
      <Auswahl
        pfad="auszahlung.modell"
        label="Auszahlungsmodell"
        stil="karten"
        optionen={[
          { wert: 'konstant' as const, label: MODELL_TEXT.konstant.titel, beschreibung: MODELL_TEXT.konstant.satz },
          { wert: 'auszahlplan' as const, label: MODELL_TEXT.auszahlplan.titel, beschreibung: MODELL_TEXT.auszahlplan.satz },
        ]}
        wert={a.modell}
        onWert={(v) => aendere((d) => { d.auszahlung.modell = v })}
      />
      {experte ? (
        <>
          {a.modell === 'auszahlplan' ? (
            <>
              <ZahlFeld
                pfad="auszahlung.auszahlplan.quote"
                label="Quote des Auszahlplans"
                einheit="%"
                einheitSr="Prozent"
                nachkomma={0}
                schritt={5}
                wert={a.auszahlplan.quote}
                onWert={(v) => aendere((d) => { d.auszahlung.auszahlplan.quote = v })}
                hilfe="Monatsrate = Quote × Restkapital ÷ Restmonate; gesetzlich mindestens 80 %."
              />
              <Auswahl
                pfad="auszahlung.auszahlplan.neufestsetzungJahre"
                label="Neu festgesetzt alle"
                breite="halb"
                optionen={[
                  { wert: 1 as const, label: '1 Jahr' },
                  { wert: 2 as const, label: '2' },
                  { wert: 3 as const, label: '3' },
                ]}
                wert={a.auszahlplan.neufestsetzungJahre}
                onWert={(v) => aendere((d) => { d.auszahlung.auszahlplan.neufestsetzungJahre = v })}
              />
              <Schalter
                pfad="auszahlung.auszahlplan.ertraegeGesondert"
                label="Erträge zusätzlich zur Rate auszahlen"
                wert={a.auszahlplan.ertraegeGesondert}
                onWert={(v) => aendere((d) => { d.auszahlung.auszahlplan.ertraegeGesondert = v })}
                hilfe="Dann fallen die Raten mit den Jahren, statt zu steigen."
              />
            </>
          ) : null}
          <ZahlFeld
            pfad="auszahlung.teilkapitalProzent"
            label="Teilkapital zu Beginn"
            einheit="%"
            einheitSr="Prozent des Kapitals"
            nachkomma={1}
            schritt={5}
            wert={a.teilkapitalProzent}
            onWert={(v) => aendere((d) => { d.auszahlung.teilkapitalProzent = v })}
            hilfe="Bis zu 30 % des Kapitals als Einmalbetrag; wird im ersten Jahr voll versteuert."
            breite="voll"
          />
          <Auswahl
            pfad="auszahlung.etfModell"
            label="ETF-Entnahme"
            optionen={[
              { wert: 'wieAvd' as const, label: 'wie beim AVD' },
              { wert: 'konstant' as const, label: 'konstante Rate' },
            ]}
            wert={a.etfModell}
            onWert={(v) => aendere((d) => { d.auszahlung.etfModell = v })}
            hilfe="Für einen fairen Vergleich entnimmt der ETF-Sparplan nach derselben Logik wie das AVD."
          />
          <PhasenListe
            titel="Einkommen im Ruhestand"
            hilfe={`Zu versteuerndes Einkommen ohne AVD und ETF, z. B. aus gesetzlicher Rente und Mieten – ${kaufkraft}.`}
            eintraege={r.phasen}
            max={10}
            phasenTitel={(p, i) => (i + 1 < r.phasen.length ? `${p.abAlter} bis ${r.phasen[i + 1].abAlter - 1} Jahre` : `ab ${p.abAlter} Jahren`)}
            neuText="Ruhestandsphase hinzufügen"
            onNeu={() =>
              aendere((d) => {
                const liste = d.auszahlung.ruhestand.phasen
                const letzte = liste[liste.length - 1]
                const ab = Number.isFinite(letzte.abAlter) ? Math.min(100, letzte.abAlter + 3) : 70
                liste.push({ abAlter: ab, zve: letzte.zve })
              })
            }
            onEntfernen={(i) => aendere((d) => { d.auszahlung.ruhestand.phasen.splice(i, 1) })}
            felder={(p, i) => (
              <>
                <ZahlFeld
                  pfad={`auszahlung.ruhestand.phasen.${i}.abAlter`}
                  label="Ab Alter"
                  einheit="Jahre"
                  nachkomma={0}
                  gruppieren={false}
                  schritt={1}
                  wert={p.abAlter}
                  onWert={(v) => aendere((d) => { d.auszahlung.ruhestand.phasen[i].abAlter = v })}
                />
                <ZahlFeld
                  pfad={`auszahlung.ruhestand.phasen.${i}.zve`}
                  label="zvE pro Jahr"
                  einheit="€"
                  einheitSr="in Euro"
                  nachkomma={0}
                  schritt={1000}
                  wert={p.zve}
                  onWert={(v) => aendere((d) => { d.auszahlung.ruhestand.phasen[i].zve = v })}
                />
              </>
            )}
          />
          <Schalter
            pfad="auszahlung.ruhestand.inHeutigerKaufkraft"
            label="zvE im Ruhestand in heutiger Kaufkraft"
            wert={r.inHeutigerKaufkraft}
            onWert={(v) => aendere((d) => { d.auszahlung.ruhestand.inHeutigerKaufkraft = v })}
            hilfe="Aus: Beträge gelten nominal (wie Finanzfluss)."
          />
          <Auswahl
            pfad="auszahlung.ruhestand.kirchensteuer"
            label="Kirchensteuer im Ruhestand"
            optionen={KIRCHENSTEUER_OPTIONEN}
            wert={r.kirchensteuer}
            onWert={(v) => aendere((d) => { d.auszahlung.ruhestand.kirchensteuer = v })}
          />
          <Auswahl
            pfad="auszahlung.ruhestand.veranlagung"
            label="Veranlagung im Ruhestand"
            optionen={VERANLAGUNG_OPTIONEN}
            wert={r.veranlagung}
            onWert={(v) => aendere((d) => { d.auszahlung.ruhestand.veranlagung = v })}
          />
        </>
      ) : (
        <>
          <ZahlFeld
            pfad="auszahlung.ruhestand.phasen.0.zve"
            label={r.phasen.length > 1 ? `zvE im Ruhestand pro Jahr, ab ${r.phasen[0].abAlter}` : 'zvE im Ruhestand pro Jahr'}
            einheit="€"
            einheitSr="in Euro"
            nachkomma={0}
            schritt={1000}
            wert={r.phasen[0].zve}
            onWert={(v) => aendere((d) => { d.auszahlung.ruhestand.phasen[0].zve = v })}
            hilfe={`Zu versteuerndes Einkommen im Alter ohne AVD und ETF, z. B. aus gesetzlicher Rente oder Mieten – ${kaufkraft}. Je niedriger, desto weniger Steuer auf die AVD-Auszahlung.`}
            breite="voll"
          />
          {r.phasen.length > 1 ? (
            <p class="feld feld--voll feld__hinweis">
              Dazu {r.phasen.length - 1 === 1 ? 'eine weitere Phase' : `${r.phasen.length - 1} weitere Phasen`} im
              Expertenmodus, ab {r.phasen.slice(1).map((p) => p.abAlter).join(', ')} Jahren.
            </p>
          ) : null}
        </>
      )}
    </>
  )
}
