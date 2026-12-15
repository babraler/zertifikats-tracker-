/** Rechte Seite: Urteil, Kennzahlen, Förderung, Hinweise, Diagramme, Überleitung und Jahrestabelle. */
import { useEffect, useState } from 'preact/hooks'
import type { Eingabe } from '../../model/eingabe'
import { AuszahlungsDiagramm } from '../charts/AuszahlungsDiagramm'
import { zeitachse, type Wertart } from '../charts/daten'
import { FoerderDiagramm } from '../charts/FoerderDiagramm'
import { KapitalDiagramm } from '../charts/KapitalDiagramm'
import { Icon } from '../components/Icon'
import { Auswahl } from '../form/Auswahl'
import type { Berechnung } from '../state/berechnung'
import { FfBanner } from './FfBanner'
import { Foerderung } from './Foerderung'
import { Hinweise } from './Hinweise'
import { JahresTabelle } from './JahresTabelle'
import { Kennzahlen } from './Kennzahlen'
import { Ueberleitung } from './Ueberleitung'
import { Urteil } from './Urteil'

interface Props {
  berechnung: Berechnung
  entwurf: Eingabe
  fehlerAnzahl: number
  zumFehler: () => void
  aendere: (f: (d: Eingabe) => void) => void
}

const WERTARTEN = [
  { wert: 'real' as const, label: 'Heutige Kaufkraft' },
  { wert: 'nominal' as const, label: 'Nominal' },
]

function WertWahl({ art, setArt }: { art: Wertart; setArt: (a: Wertart) => void }) {
  return <Auswahl label="Beträge" optionen={WERTARTEN} wert={art} onWert={setArt} labelVersteckt breite="halb" />
}

export function ErgebnisBereich({ berechnung, entwurf, fehlerAnzahl, zumFehler, aendere }: Props) {
  const werte = entwurf.darstellung.werte
  const [art, setArt] = useState<Wertart>(werte === 'nominal' ? 'nominal' : 'real')
  useEffect(() => setArt(werte === 'nominal' ? 'nominal' : 'real'), [werte])

  const { ergebnis, eingabe, fehler } = berechnung

  const hinweisUngueltig =
    fehlerAnzahl > 0 ? (
      <div class="banner banner--warnung banner--haftend" role="status">
        <Icon name="warnung" class="banner__icon" />
        <p class="banner__text">
          {fehlerAnzahl === 1 ? 'Eine Angabe ist ungültig.' : `${fehlerAnzahl} Angaben sind ungültig.`}{' '}
          {ergebnis ? 'Das Ergebnis zeigt den letzten gültigen Stand.' : 'Sobald alles stimmt, erscheint hier dein Ergebnis.'}
        </p>
        <button type="button" class="knopf knopf--zweit banner__knopf" onClick={zumFehler}>
          Zum ersten Fehler
        </button>
      </div>
    ) : null

  if (!ergebnis || !eingabe) {
    return (
      <div class="ergebnis">
        {hinweisUngueltig}
        {fehler ? (
          <section class="kein-ergebnis kein-ergebnis--fehler" role="alert" aria-labelledby="kein-ergebnis-titel" id="ergebnis" tabIndex={-1}>
            <Icon name="fehler" groesse={28} class="kein-ergebnis__icon" />
            <h2 class="kein-ergebnis__titel" id="kein-ergebnis-titel">
              Noch kein Ergebnis
            </h2>
            <p>
              Der Rechenkern hat für diese Angaben keine Zahlen geliefert. Deine Eingaben bleiben gespeichert, und jede
              Änderung startet einen neuen Versuch.
            </p>
            <p class="kein-ergebnis__detail">Meldung des Rechenkerns: „{fehler}“</p>
          </section>
        ) : (
          <section class="kein-ergebnis" id="ergebnis" tabIndex={-1} aria-busy={berechnung.rechnet}>
            <p class="kein-ergebnis__titel">{berechnung.rechnet ? 'Dein Ergebnis wird berechnet …' : 'Hier erscheint dein Ergebnis.'}</p>
          </section>
        )}
      </div>
    )
  }

  const t = zeitachse(ergebnis, eingabe.person.geburtsdatum)
  const letzte = ergebnis.auszahlung[ergebnis.auszahlung.length - 1]
  const alterEnde = letzte ? letzte.alter : eingabe.person.auszahlplanBisAlter
  const experte = entwurf.darstellung.detail === 'experte'

  return (
    <div class="ergebnis">
      <div class="ergebnis__leiste">
        <p class="ergebnis__profil">
          Ergebnis für <strong>{entwurf.profilName || 'dieses Profil'}</strong>
        </p>
        <button type="button" class="textknopf ergebnis__drucken" onClick={() => window.print()}>
          <Icon name="drucken" />
          Drucken
        </button>
      </div>
      {hinweisUngueltig}
      {fehler ? (
        <div class="banner banner--fehler" role="alert">
          <Icon name="fehler" class="banner__icon" />
          <p class="banner__text">
            Mit der letzten Änderung ließ sich nichts berechnen; angezeigt wird der letzte Stand.{' '}
            <span class="banner__detail">Meldung des Rechenkerns: „{fehler}“</span>
          </p>
        </div>
      ) : null}
      {entwurf.ffKompatibel ? <FfBanner ausschalten={() => aendere((d) => { d.ffKompatibel = false })} /> : null}

      <Urteil ergebnis={ergebnis} werte={werte} auszahlAlter={t.alterBeiAuszahlung} veraltet={fehlerAnzahl > 0 || !!fehler} />
      <Kennzahlen ergebnis={ergebnis} werte={werte} alterEnde={alterEnde} />
      <Foerderung ergebnis={ergebnis} />
      <Hinweise hinweise={ergebnis.hinweise} />

      <section class="block diagramme" aria-labelledby="verlauf-titel">
        <div class="block__kopf block__kopf--steuerung">
          <h2 class="block__titel" id="verlauf-titel">
            Verlauf
          </h2>
          <WertWahl art={art} setArt={setArt} />
        </div>
        <KapitalDiagramm ergebnis={ergebnis} geburtsdatum={eingabe.person.geburtsdatum} art={art} />
        <AuszahlungsDiagramm ergebnis={ergebnis} geburtsdatum={eingabe.person.geburtsdatum} art={art} />
        <FoerderDiagramm ergebnis={ergebnis} art={art} />
      </section>

      <Ueberleitung eingabe={eingabe} />

      <JahresTabelle
        ergebnis={ergebnis}
        art={art}
        experte={experte}
        profilName={entwurf.profilName}
        steuerung={<WertWahl art={art} setArt={setArt} />}
      />
    </div>
  )
}
