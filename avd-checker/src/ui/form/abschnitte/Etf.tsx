import type { Eingabe } from '../../../model/eingabe'
import { euroGenau, prozentZahl } from '../../format'
import { Auswahl } from '../Auswahl'
import { Schalter } from '../Schalter'
import { ZahlFeld } from '../ZahlFeld'
import { useFormular } from '../kontext'

export function etfVorschau(e: Eingabe): string {
  const t = e.etf
  const teile = [`TER ${prozentZahl(t.ter)}`]
  if (t.ausfuehrungEuro > 0) teile.push(`${euroGenau(t.ausfuehrungEuro)} je Rate`)
  if (t.depotgebuehrJahr > 0) teile.push(`Depot ${euroGenau(t.depotgebuehrJahr)} im Jahr`)
  if (teile.length === 1) teile.push('ohne Gebühren')
  return teile.join(', ')
}

export function EtfFelder() {
  const { entwurf: e, aendere, experte } = useFormular()
  const t = e.etf
  return (
    <>
      <p class="feld feld--voll feld__hilfe">
        Der Vergleich: ein normaler ETF-Sparplan mit demselben eigenen Geld wie das AVD, ohne Förderung.
      </p>
      <ZahlFeld
        pfad="etf.ter"
        label="Fondskosten (TER)"
        einheit="% p. a."
        einheitSr="Prozent pro Jahr"
        schritt={0.05}
        wert={t.ter}
        onWert={(v) => aendere((d) => { d.etf.ter = v })}
      />
      <ZahlFeld
        pfad="etf.depotgebuehrJahr"
        label="Depotgebühr pro Jahr"
        einheit="€"
        einheitSr="in Euro"
        wert={t.depotgebuehrJahr}
        onWert={(v) => aendere((d) => { d.etf.depotgebuehrJahr = v })}
      />
      <ZahlFeld
        pfad="etf.ausfuehrungEuro"
        label="Ausführungsgebühr je Sparrate"
        einheit="€"
        einheitSr="in Euro"
        schritt={0.5}
        wert={t.ausfuehrungEuro}
        onWert={(v) => aendere((d) => { d.etf.ausfuehrungEuro = v })}
        hilfe="Bei vielen Brokern kostenlos."
        breite={experte ? 'halb' : 'voll'}
      />
      {experte ? (
        <>
          <ZahlFeld
            pfad="etf.ausfuehrungProzent"
            label="… oder in % der Rate"
            einheit="%"
            einheitSr="Prozent der Sparrate"
            schritt={0.25}
            wert={t.ausfuehrungProzent}
            onWert={(v) => aendere((d) => { d.etf.ausfuehrungProzent = v })}
          />
          <ZahlFeld
            pfad="etf.verkaufskostenProzent"
            label="Verkaufskosten"
            einheit="%"
            einheitSr="Prozent des Verkaufsbetrags"
            schritt={0.25}
            wert={t.verkaufskostenProzent}
            onWert={(v) => aendere((d) => { d.etf.verkaufskostenProzent = v })}
            hilfe="Je Verkauf in der Auszahlphase."
            breite="voll"
          />
          <Auswahl
            pfad="etf.teilfreistellung"
            label="Teilfreistellung"
            optionen={[
              { wert: 30 as const, label: '30 % Aktienfonds' },
              { wert: 15 as const, label: '15 % Mischfonds' },
              { wert: 0 as const, label: '0 %' },
            ]}
            wert={t.teilfreistellung}
            onWert={(v) => aendere((d) => { d.etf.teilfreistellung = v })}
          />
          <ZahlFeld
            pfad="etf.basiszins"
            label="Basiszins"
            einheit="%"
            einheitSr="Prozent"
            schritt={0.1}
            wert={t.basiszins}
            onWert={(v) => aendere((d) => { d.etf.basiszins = v })}
            hilfe="Für die Vorabpauschale in allen künftigen Jahren; 2026: 3,20 %."
          />
          <ZahlFeld
            pfad="etf.sparerPauschbetrag"
            label="Sparerpauschbetrag"
            einheit="€"
            einheitSr="in Euro pro Jahr"
            nachkomma={0}
            wert={t.sparerPauschbetrag}
            onWert={(v) => aendere((d) => { d.etf.sparerPauschbetrag = v })}
            hilfe="Der Teil, der für dieses Depot frei ist (bis 1.000 €, zusammen veranlagt 2.000 €)."
          />
          <Schalter
            pfad="etf.guenstigerpruefung"
            label="Günstigerprüfung"
            wert={t.guenstigerpruefung}
            onWert={(v) => aendere((d) => { d.etf.guenstigerpruefung = v })}
            hilfe="Kapitalerträge mit dem persönlichen Steuersatz, wenn er niedriger ist als die Abgeltungsteuer."
          />
        </>
      ) : null}
    </>
  )
}
