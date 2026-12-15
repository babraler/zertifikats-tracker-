/**
 * Profile: wechseln, umbenennen, neu, duplizieren, zurücksetzen, löschen, als Datei sichern
 * und importieren. Alles bleibt im Browser (localStorage); Dateien nur auf Wunsch.
 */
import { useEffect, useRef, useState } from 'preact/hooks'
import type { Eingabe } from '../../model/eingabe'
import { TextFeld } from '../form/TextFeld'
import { FormularKontext, type FormularWerte } from '../form/kontext'
import type { Aktion } from '../state/appZustand'
import { exportDateiname, herunterladen, leseImport, type ProfilEintrag } from '../state/profile'
import { Icon } from './Icon'

interface Props {
  profile: readonly ProfilEintrag[]
  aktivId: string
  /** Formularwerte (für das Namensfeld mit Prüfung). */
  formular: FormularWerte
  /** Letzter gültiger Stand des aktiven Profils. */
  gespeichert: Eingabe
  entwurfGueltig: boolean
  speicherbar: boolean
  offen: boolean
  setOffen: (offen: boolean) => void
  dispatch: (a: Aktion) => void
}

type Rueckfrage = 'loeschen' | 'zuruecksetzen' | null

/**
 * Prüfmeldungen des Imports lesbar machen: „✖ Meldung\n  → at pfad“ wird zu
 * „Meldung (bei pfad)“, eine Zeile je Fehler, höchstens drei.
 */
function importFehlerText(fehler: string): string {
  const meldungen: string[] = []
  for (const roh of fehler.split('\n')) {
    const zeile = roh.trim()
    if (!zeile) continue
    const pfad = /^→\s*at\s+(.+)$/.exec(zeile)
    if (pfad && meldungen.length) meldungen[meldungen.length - 1] += ` (bei ${pfad[1]})`
    else meldungen.push(zeile.replace(/^✖\s*/, ''))
  }
  const weitere = meldungen.length - 3
  return [...meldungen.slice(0, 3), ...(weitere > 0 ? [`… und ${weitere} weitere`] : [])].join('\n')
}

export function ProfilMenue({
  profile,
  aktivId,
  formular,
  gespeichert,
  entwurfGueltig,
  speicherbar,
  offen,
  setOffen,
  dispatch,
}: Props) {
  const [rueckfrage, setRueckfrage] = useState<Rueckfrage>(null)
  const wurzel = useRef<HTMLDivElement>(null)
  const knopf = useRef<HTMLButtonElement>(null)
  const datei = useRef<HTMLInputElement>(null)
  const bestaetigen = useRef<HTMLButtonElement>(null)
  const name = formular.entwurf.profilName

  useEffect(() => {
    if (rueckfrage) bestaetigen.current?.focus()
  }, [rueckfrage])

  useEffect(() => {
    if (!offen) {
      setRueckfrage(null)
      return
    }
    const aussen = (ev: PointerEvent) => {
      if (wurzel.current && !wurzel.current.contains(ev.target as Node)) setOffen(false)
    }
    document.addEventListener('pointerdown', aussen)
    return () => document.removeEventListener('pointerdown', aussen)
  }, [offen])

  const schliessen = () => {
    setOffen(false)
    knopf.current?.focus()
  }

  const exportieren = () => {
    herunterladen(exportDateiname(name || 'profil'), `${JSON.stringify(gespeichert, null, 2)}\n`, 'application/json')
    dispatch({
      typ: 'meldung',
      meldung: {
        art: 'ok',
        text: entwurfGueltig
          ? `„${exportDateiname(name || 'profil')}“ gespeichert.`
          : `„${exportDateiname(name || 'profil')}“ gespeichert, mit dem letzten gültigen Stand.`,
      },
    })
  }

  const importieren = async (ev: Event) => {
    const input = ev.currentTarget as HTMLInputElement
    const f = input.files?.[0]
    input.value = ''
    if (!f) return
    let text: string
    try {
      text = await f.text()
    } catch {
      schliessen()
      dispatch({ typ: 'meldung', meldung: { art: 'fehler', text: 'Die Datei ließ sich nicht lesen.' } })
      return
    }
    const r = leseImport(text)
    // Panel schließen, damit die Meldung unter dem Kopf sichtbar ist; Fokus zurück auf „Verwalten“.
    schliessen()
    if (r.ok) dispatch({ typ: 'importieren', eingabe: r.eingabe })
    else dispatch({ typ: 'meldung', meldung: { art: 'fehler', text: `Import nicht möglich:\n${importFehlerText(r.fehler)}` } })
  }

  const namen = profile.map((p) => (p.id === aktivId ? name : p.eingabe.profilName) || 'Ohne Namen')

  return (
    <div class="profil" ref={wurzel}>
      <div class="profil__wahl">
        <label class="profil__label" for="profil-wahl">
          Profil
        </label>
        <select
          id="profil-wahl"
          class="eingabe__feld eingabe__feld--auswahl profil__select"
          value={aktivId}
          onChange={(ev) => dispatch({ typ: 'wechseln', id: (ev.currentTarget as HTMLSelectElement).value })}
        >
          {profile.map((p, i) => (
            <option key={p.id} value={p.id}>
              {namen[i]}
            </option>
          ))}
        </select>
        <button
          ref={knopf}
          type="button"
          class="knopf knopf--zweit profil__knopf"
          aria-expanded={offen}
          aria-controls="profil-verwaltung"
          onClick={() => setOffen(!offen)}
        >
          Verwalten
          <Icon name="chevron" class={offen ? 'ist-gedreht' : undefined} />
        </button>
      </div>
      {offen ? (
        <div
          id="profil-verwaltung"
          class="profil__panel"
          role="region"
          aria-label="Profile verwalten"
          onKeyDown={(ev) => {
            if (ev.key === 'Escape') {
              ev.stopPropagation()
              schliessen()
            }
          }}
        >
          <FormularKontext.Provider value={formular}>
            <TextFeld
              pfad="profilName"
              label="Name dieses Profils"
              wert={name}
              maxLaenge={60}
              onWert={(v) => formular.aendere((d) => { d.profilName = v })}
            />
          </FormularKontext.Provider>
          <div class="profil__aktionen">
            <button type="button" class="knopf knopf--zweit" onClick={() => dispatch({ typ: 'neu' })}>
              <Icon name="plus" />
              Neues Profil
            </button>
            <button type="button" class="knopf knopf--zweit" onClick={() => dispatch({ typ: 'duplizieren' })}>
              <Icon name="kopie" />
              Duplizieren
            </button>
            <button type="button" class="knopf knopf--zweit" onClick={() => setRueckfrage('zuruecksetzen')}>
              <Icon name="zurueck" />
              Zurücksetzen
            </button>
            <button type="button" class="knopf knopf--zweit knopf--gefahr" onClick={() => setRueckfrage('loeschen')}>
              <Icon name="papierkorb" />
              Löschen
            </button>
          </div>
          {rueckfrage ? (
            <div class="rueckfrage" role="alertdialog" aria-labelledby="rueckfrage-text">
              <p id="rueckfrage-text">
                {rueckfrage === 'loeschen'
                  ? `Profil „${name || 'Ohne Namen'}“ endgültig löschen?`
                  : `Alle Angaben in „${name || 'Ohne Namen'}“ auf die Standardwerte zurücksetzen?`}
              </p>
              <div class="rueckfrage__knoepfe">
                <button
                  type="button"
                  class="knopf knopf--gefahr"
                  ref={bestaetigen}
                  onClick={() => {
                    dispatch({ typ: rueckfrage })
                    setRueckfrage(null)
                  }}
                >
                  {rueckfrage === 'loeschen' ? 'Löschen' : 'Zurücksetzen'}
                </button>
                <button type="button" class="knopf knopf--zweit" onClick={() => setRueckfrage(null)}>
                  Abbrechen
                </button>
              </div>
            </div>
          ) : null}
          <div class="profil__aktionen">
            <button type="button" class="knopf knopf--zweit" onClick={exportieren}>
              <Icon name="download" />
              Als Datei sichern
            </button>
            <button type="button" class="knopf knopf--zweit" onClick={() => datei.current?.click()}>
              <Icon name="upload" />
              Datei importieren
            </button>
            <input
              ref={datei}
              class="sr-only"
              type="file"
              accept="application/json,.json"
              tabIndex={-1}
              aria-hidden="true"
              onChange={importieren}
            />
          </div>
          <p class="profil__datenschutz">
            <Icon name="schloss" />
            <span>
              Deine Profile liegen nur im Speicher dieses Browsers. Nichts wird übertragen. Als Datei sicherst du ein
              Profil als JSON, zum Beispiel für ein anderes Gerät.
            </span>
          </p>
          {!speicherbar ? (
            <p class="feld__hinweis">
              Dieser Browser erlaubt gerade kein Speichern (etwa im privaten Modus). Änderungen gehen beim Schließen
              verloren; sichere sie als Datei.
            </p>
          ) : null}
          <button type="button" class="textknopf profil__schliessen" onClick={schliessen}>
            Schließen
          </button>
        </div>
      ) : null}
    </div>
  )
}
