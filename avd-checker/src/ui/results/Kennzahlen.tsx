/** Kennzahlen im direkten Vergleich: AVD, ETF-Sparplan, Unterschied. */
import type { Ergebnis, Kennzahlen as K } from '../../model/ergebnis'
import { euro, euroMitVorzeichen, prozent } from '../format'
import type { Werte } from './Urteil'

interface Wert {
  real?: number
  nominal: number
}

interface Zeile {
  titel: string
  hilfe?: string
  avd: Wert
  etf: Wert | null
  art?: 'euro' | 'rendite'
  /** Unterschied zeigen (bei gleichen Werten wie dem eigenen Geld nicht sinnvoll). */
  unterschied?: boolean
  /** Unterschied auch in Prozent (nur bei Beträgen, die man sich wünscht, nicht bei Steuern oder Kosten). */
  relativ?: boolean
}

/** Unterschiede aus den angezeigten (gerundeten) Werten, damit sie zu den Zahlen daneben passen. */
function gerundet(wert: number, stellen = 0): number {
  const f = 10 ** stellen
  return Math.round(wert * f) / f
}

function zeilen(e: Ergebnis, alterEnde: number): Zeile[] {
  const z = (f: (k: K) => number, fr?: (k: K) => number): [Wert, Wert] => [
    { nominal: f(e.avd), real: fr ? fr(e.avd) : undefined },
    { nominal: f(e.etf), real: fr ? fr(e.etf) : undefined },
  ]
  const [monA, monE] = z((k) => k.nettoMonatErstesJahr, (k) => k.nettoMonatErstesJahrReal)
  const [sumA, sumE] = z((k) => k.summeNetto, (k) => k.summeNettoReal)
  const [kapA, kapE] = z((k) => k.kapitalRentenbeginn, (k) => k.kapitalRentenbeginnReal)
  const [stA, stE] = z((k) => k.steuernAnspar + k.steuernAuszahlung)
  const [koA, koE] = z((k) => k.kostenAnspar + k.kostenAuszahlung)
  const liste: Zeile[] = [
    { titel: 'Netto je Monat im ersten Auszahlungsjahr', avd: monA, etf: monE, unterschied: true, relativ: true },
    {
      titel: 'Netto-Auszahlungen insgesamt',
      hilfe: `Bis zum Alter von ${alterEnde}${e.avd.teilkapitalNetto > 0 ? ', mit Teilkapital' : ''}.`,
      avd: sumA,
      etf: sumE,
      unterschied: true,
      relativ: true,
    },
    { titel: 'Kapital bei Auszahlungsbeginn', avd: kapA, etf: kapE, unterschied: true, relativ: true },
    { titel: 'Eigenes Geld eingezahlt', hilfe: 'Bei beiden gleich.', avd: { nominal: e.avd.eigenbeitraege }, etf: { nominal: e.etf.eigenbeitraege } },
    {
      titel: 'Förderung',
      hilfe: 'Zulagen und Steuerersparnis, nur beim AVD.',
      avd: { nominal: e.avd.zulagen.summe + e.avd.steuerersparnis },
      etf: null,
    },
    { titel: 'Steuern', hilfe: 'Ansparphase und Auszahlung zusammen.', avd: stA, etf: stE, unterschied: true },
    { titel: 'Kosten', hilfe: 'Ansparphase und Auszahlung zusammen.', avd: koA, etf: koE, unterschied: true },
  ]
  if (e.avd.teilkapitalNetto > 0 || e.etf.teilkapitalNetto > 0) {
    liste.push({
      titel: 'Teilkapital zu Beginn (netto)',
      avd: { nominal: e.avd.teilkapitalNetto },
      etf: { nominal: e.etf.teilkapitalNetto },
      unterschied: true,
    })
  }
  liste.push({
    titel: 'Rendite auf dein eigenes Geld',
    hilfe: 'Jährlich, nach Steuern und Kosten, nominal.',
    avd: { nominal: e.avd.renditeEigenesGeld ?? NaN },
    etf: { nominal: e.etf.renditeEigenesGeld ?? NaN },
    art: 'rendite',
    unterschied: true,
  })
  return liste
}

function Zahl({ w, art, werte }: { w: Wert; art: 'euro' | 'rendite'; werte: Werte }) {
  if (art === 'rendite') return <span class="kz__haupt">{Number.isFinite(w.nominal) ? prozent(w.nominal, 1) : '–'}</span>
  const realHaupt = werte !== 'nominal' && w.real !== undefined
  return (
    <>
      <span class="kz__haupt">{euro(realHaupt ? w.real : w.nominal)}</span>
      {werte === 'beides' && w.real !== undefined ? <span class="kz__neben">nominal {euro(w.nominal)}</span> : null}
    </>
  )
}

function Unterschied({ z, werte }: { z: Zeile; werte: Werte }) {
  if (!z.etf || !z.unterschied) return <span class="kz__leer">–</span>
  if (z.art === 'rendite') {
    // Renditen werden mit einer Nachkommastelle angezeigt; der Abstand folgt diesen Werten.
    const d = gerundet(z.avd.nominal * 100, 1) - gerundet(z.etf.nominal * 100, 1)
    if (!Number.isFinite(d)) return <span class="kz__leer">–</span>
    const pp = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' })
      .format(gerundet(d, 1))
      .replace('-', '−')
    return (
      <>
        <span class="kz__haupt">{pp}</span>
        <span class="kz__neben">Prozentpunkte</span>
      </>
    )
  }
  const real = werte !== 'nominal' && z.avd.real !== undefined && z.etf.real !== undefined
  const a = gerundet(real ? z.avd.real! : z.avd.nominal)
  const b = gerundet(real ? z.etf.real! : z.etf.nominal)
  return (
    <>
      <span class="kz__haupt">{euroMitVorzeichen(a - b)}</span>
      {z.relativ && b > 0 && a !== b ? <span class="kz__neben">{prozent((a - b) / b, 0, true)}</span> : null}
    </>
  )
}

interface Props {
  ergebnis: Ergebnis
  werte: Werte
  alterEnde: number
}

export function Kennzahlen({ ergebnis, werte, alterEnde }: Props) {
  const liste = zeilen(ergebnis, alterEnde)
  const realHinweis = werte === 'nominal' ? 'Alle Beträge nominal.' : 'Beträge mit Kaufkraft-Angabe in heutiger Kaufkraft, Summen über viele Jahre nominal.'
  return (
    <section class="block" aria-labelledby="kz-titel">
      <div class="block__kopf">
        <h2 class="block__titel" id="kz-titel">
          Im Vergleich
        </h2>
        <p class="block__text">{realHinweis}</p>
      </div>
      <table class="kz" role="table">
        <caption class="sr-only">Kennzahlen von AVD und ETF-Sparplan im Vergleich</caption>
        <thead>
          <tr role="row">
            <td class="kz__ecke" role="cell" />
            <th scope="col" role="columnheader" class="kz__spalte">
              <span class="schluessel schluessel--flaeche serie--avd" aria-hidden="true" />
              AVD
            </th>
            <th scope="col" role="columnheader" class="kz__spalte">
              <span class="schluessel schluessel--flaeche serie--etf" aria-hidden="true" />
              ETF-Sparplan
            </th>
            <th scope="col" role="columnheader" class="kz__spalte">
              Unterschied
            </th>
          </tr>
        </thead>
        <tbody>
          {liste.map((z) => {
            const nurNominal = werte !== 'nominal' && z.avd.real === undefined && z.art !== 'rendite'
            return (
              <tr key={z.titel} role="row">
                <th scope="row" role="rowheader" class="kz__titel">
                  {z.titel}
                  {nurNominal ? <span class="kz__zusatz"> (nominal)</span> : null}
                  {z.hilfe ? <span class="kz__hilfe">{z.hilfe}</span> : null}
                </th>
                <td role="cell" class="kz__wert">
                  <span class="kz__mobil" aria-hidden="true">
                    AVD
                  </span>
                  <Zahl w={z.avd} art={z.art ?? 'euro'} werte={werte} />
                </td>
                <td role="cell" class="kz__wert">
                  <span class="kz__mobil" aria-hidden="true">
                    ETF
                  </span>
                  {z.etf ? <Zahl w={z.etf} art={z.art ?? 'euro'} werte={werte} /> : <span class="kz__leer">–</span>}
                </td>
                <td role="cell" class="kz__wert kz__wert--diff">
                  <span class="kz__mobil" aria-hidden="true">
                    Unterschied
                  </span>
                  <Unterschied z={z} werte={werte} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}
