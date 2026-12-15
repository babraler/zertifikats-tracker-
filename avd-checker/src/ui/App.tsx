/**
 * AVD-Checker: Formular links, Ergebnis rechts (auf schmalen Bildschirmen untereinander).
 * Geprüft wird bei jeder Änderung, gerechnet verzögert und nur mit gültiger Eingabe.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'preact/hooks'
import type { Eingabe } from '../model/eingabe'
import { Fusszeile } from './components/Fusszeile'
import { Kopfzeile } from './components/Kopfzeile'
import { MeldungsZeile } from './components/MeldungsZeile'
import { ProfilMenue } from './components/ProfilMenue'
import { Formular } from './form/Formular'
import type { FormularWerte } from './form/kontext'
import { ErgebnisBereich } from './results/ErgebnisBereich'
import { MobilLeiste } from './results/MobilLeiste'
import { appReducer, startZustand } from './state/appZustand'
import { useBerechnung } from './state/berechnung'
import { ladeProfile, speichereProfile } from './state/profile'
import { pruefe } from './state/pruefung'
import { feldId, feldOrt, SEKTIONEN, type SektionId } from './state/sektionen'

const SPEICHER_VERZOEGERUNG_MS = 300

function alleOffen(): Record<SektionId, boolean> {
  return Object.fromEntries(SEKTIONEN.map((s) => [s.id, true])) as Record<SektionId, boolean>
}

/** Fokus auf das Eingabeelement zu einem Feldpfad (Feld selbst oder erstes Element darin). */
function fokussiere(schluessel: string): boolean {
  const el = document.getElementById(feldId(schluessel))
  if (!el) return false
  const ziel = el.matches('input, select, textarea, button')
    ? el
    : el.querySelector<HTMLElement>('input:not([type=hidden]), select, textarea, button')
  if (!ziel) return false
  ziel.focus({ preventScroll: true })
  ziel.scrollIntoView({ block: 'center', behavior: 'smooth' })
  return true
}

export function App() {
  const [bestand] = useState(() => ladeProfile())
  const [z, dispatch] = useReducer(appReducer, bestand, startZustand)
  const [offen, setOffen] = useState(alleOffen)
  const [menueOffen, setMenueOffen] = useState(false)

  const pruefung = useMemo(() => pruefe(z.entwurf), [z.entwurf])
  const berechnung = useBerechnung(pruefung.gueltig)

  // Gültige Stände wandern in die Profilliste …
  useEffect(() => {
    if (pruefung.gueltig) dispatch({ typ: 'uebernehmen', eingabe: pruefung.gueltig })
  }, [pruefung.gueltig])

  // … und von dort verzögert in den localStorage.
  const speicherFehlerGemeldet = useRef(false)
  useEffect(() => {
    if (!bestand.speicherbar) return
    const t = setTimeout(() => {
      const ok = speichereProfile(z.profile, z.aktivId)
      if (!ok && !speicherFehlerGemeldet.current) {
        speicherFehlerGemeldet.current = true
        dispatch({
          typ: 'meldung',
          meldung: { art: 'fehler', text: 'Speichern im Browser ist fehlgeschlagen. Sichere dein Profil als Datei.' },
        })
      }
    }, SPEICHER_VERZOEGERUNG_MS)
    return () => clearTimeout(t)
  }, [z.profile, z.aktivId])

  const aendere = useCallback((f: (d: Eingabe) => void) => dispatch({ typ: 'aendern', aendere: f }), [])
  const setzeOffen = useCallback((id: SektionId, auf: boolean) => setOffen((o) => (o[id] === auf ? o : { ...o, [id]: auf })), [])
  const experte = z.entwurf.darstellung.detail === 'experte'
  const formular = useMemo<FormularWerte>(
    () => ({ entwurf: z.entwurf, fehler: pruefung.fehler, aendere, experte }),
    [z.entwurf, pruefung.fehler, aendere, experte],
  )

  const zumFehler = () => {
    const erster = pruefung.fehler.keys().next().value
    if (erster === undefined) return
    if (erster === 'profilName') {
      setMenueOffen(true)
    } else {
      const ort = feldOrt(erster)
      if (ort.experte && !experte) aendere((d) => { d.darstellung.detail = 'experte' })
      if (ort.sektion) setzeOffen(ort.sektion, true)
    }
    // Erst nach dem Neuzeichnen existiert das Feld sicher im DOM.
    requestAnimationFrame(() => requestAnimationFrame(() => fokussiere(erster)))
  }

  const aktiv = z.profile.find((p) => p.id === z.aktivId) ?? z.profile[0]
  const ergebnis = berechnung.ergebnis
  const realKopf = z.entwurf.darstellung.werte !== 'nominal'

  return (
    <div class="seite">
      <a class="sprunglink" href="#ergebnis">
        Zum Ergebnis springen
      </a>
      <Kopfzeile>
        <ProfilMenue
          profile={z.profile}
          aktivId={z.aktivId}
          formular={formular}
          gespeichert={aktiv.eingabe}
          entwurfGueltig={pruefung.gueltig !== null}
          speicherbar={bestand.speicherbar}
          offen={menueOffen}
          setOffen={setMenueOffen}
          dispatch={dispatch}
        />
      </Kopfzeile>
      <MeldungsZeile meldung={z.meldung} schliessen={() => dispatch({ typ: 'meldung', meldung: null })} />
      <main class="arbeitsflaeche">
        <div class="spalte spalte--eingabe">
          <Formular entwurf={z.entwurf} fehler={pruefung.fehler} aendere={aendere} offen={offen} setzeOffen={setzeOffen} />
        </div>
        <div class="spalte spalte--ergebnis" aria-label="Ergebnis" role="region">
          <ErgebnisBereich
            berechnung={berechnung}
            entwurf={z.entwurf}
            fehlerAnzahl={pruefung.fehler.size}
            zumFehler={zumFehler}
            aendere={aendere}
          />
          <Fusszeile />
        </div>
      </main>
      {ergebnis ? (
        <MobilLeiste
          avd={realKopf ? ergebnis.avd.nettoMonatErstesJahrReal : ergebnis.avd.nettoMonatErstesJahr}
          etf={realKopf ? ergebnis.etf.nettoMonatErstesJahrReal : ergebnis.etf.nettoMonatErstesJahr}
          ungueltig={pruefung.fehler.size > 0}
        />
      ) : null}
    </div>
  )
}
