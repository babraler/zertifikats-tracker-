import { useState } from 'preact/hooks'
import type { Eingabe, Kind, KindergeldEnde } from '../../../model/eingabe'
import { Icon } from '../../components/Icon'
import { neueId } from '../../state/profile'
import { feldId } from '../../state/sektionen'
import { Auswahl } from '../Auswahl'
import { MonatFeld } from '../MonatFeld'
import { ListenAuswahl } from '../Schalter'
import { DatumFeld, TextFeld } from '../TextFeld'
import { ZahlFeld } from '../ZahlFeld'
import { fehlerUnter, useFormular } from '../kontext'

export function kinderVorschau(e: Eingabe): string {
  const n = e.kinder.liste.length
  if (n === 0) return 'keine Kinder eingetragen'
  return `${n === 1 ? '1 Kind' : `${n} Kinder`}, Kindergeld in der Regel bis ${e.kinder.kindergeldBisAlter}`
}

type Modus = 'standard' | 'a18' | 'a25' | 'alter' | 'monat' | 'unbegrenzt'

function modusAus(k: KindergeldEnde): Modus {
  switch (k.art) {
    case 'standard':
      return 'standard'
    case 'alter':
      return k.alter === 18 ? 'a18' : k.alter === 25 ? 'a25' : 'alter'
    case 'monat':
      return 'monat'
    case 'unbegrenzt':
      return 'unbegrenzt'
  }
}

/** Vorschlag für den letzten Kindergeldmonat: Monat des 18. Geburtstags. */
function monatsVorschlag(geburt: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(geburt)
  return m ? `${Number(m[1]) + 18}-${m[2]}` : '2045-12'
}

function KindergeldBis({ kind, index, standardAlter }: { kind: Kind; index: number; standardAlter: number }) {
  const { aendere } = useFormular()
  const [modus, setModus] = useState<Modus>(() => modusAus(kind.kindergeldBis))
  const basis = `kinder.liste.${index}.kindergeldBis`
  const setze = (neu: KindergeldEnde) => aendere((d) => { d.kinder.liste[index].kindergeldBis = neu })

  const waehle = (m: Modus) => {
    setModus(m)
    switch (m) {
      case 'standard':
        return setze({ art: 'standard' })
      case 'a18':
        return setze({ art: 'alter', alter: 18 })
      case 'a25':
        return setze({ art: 'alter', alter: 25 })
      case 'alter':
        return setze({ art: 'alter', alter: kind.kindergeldBis.art === 'alter' ? kind.kindergeldBis.alter : 21 })
      case 'monat':
        return setze({ art: 'monat', monat: monatsVorschlag(kind.geburt) })
      case 'unbegrenzt':
        return setze({ art: 'unbegrenzt' })
    }
  }

  return (
    <>
      <ListenAuswahl<Modus>
        pfad={basis}
        label="Kindergeld bis"
        breite="voll"
        wert={modus}
        onWert={waehle}
        optionen={[
          { wert: 'standard', label: `Standard (bis ${standardAlter})` },
          { wert: 'a18', label: 'bis 18' },
          { wert: 'a25', label: 'bis 25 (Ausbildung, Studium)' },
          { wert: 'alter', label: 'anderes Alter' },
          { wert: 'monat', label: 'bis zu einem bestimmten Monat' },
          { wert: 'unbegrenzt', label: 'unbegrenzt (Behinderung vor dem 25. Geburtstag)' },
        ]}
        hilfe="Kindergeld gibt es bis einschließlich des Monats, in dem das Kind dieses Alter erreicht. Die Kinderzulage gibt es für jedes Jahr mit mindestens einem Kindergeldmonat."
      />
      {modus === 'alter' && kind.kindergeldBis.art === 'alter' ? (
        <ZahlFeld
          pfad={`${basis}.alter`}
          label="Kindergeld bis Alter"
          einheit="Jahre"
          nachkomma={0}
          gruppieren={false}
          schritt={1}
          wert={kind.kindergeldBis.alter}
          onWert={(v) => setze({ art: 'alter', alter: v })}
        />
      ) : null}
      {modus === 'monat' && kind.kindergeldBis.art === 'monat' ? (
        <MonatFeld
          pfad={`${basis}.monat`}
          label="Letzter Monat mit Kindergeld"
          wert={kind.kindergeldBis.monat}
          onWert={(v) => setze({ art: 'monat', monat: v })}
        />
      ) : null}
    </>
  )
}

function KindKarte({ kind, index }: { kind: Kind; index: number }) {
  const { entwurf, aendere, fehler } = useFormular()
  const [geplant, setGeplant] = useState(() => /^\d{4}-\d{2}$/.test(kind.geburt))
  const titel = kind.name.trim() || `Kind ${index + 1}`
  const basis = `kinder.liste.${index}`
  const anzahlFehler = fehlerUnter(fehler, basis)

  return (
    <li class={`kind${anzahlFehler ? ' kind--fehler' : ''}`}>
      <div class="kind__kopf">
        <h3 class="kind__titel">{titel}</h3>
        <button
          type="button"
          class="symbolknopf"
          onClick={() => aendere((d) => { d.kinder.liste.splice(index, 1) })}
          aria-label={`${titel} entfernen`}
          title={`${titel} entfernen`}
        >
          <Icon name="papierkorb" />
        </button>
      </div>
      <div class="felder">
        <TextFeld
          pfad={`${basis}.name`}
          label="Name (freiwillig)"
          platzhalter={`Kind ${index + 1}`}
          maxLaenge={40}
          wert={kind.name}
          onWert={(v) => aendere((d) => { d.kinder.liste[index].name = v })}
        />
        <Auswahl
          label="Geburt"
          optionen={[
            { wert: 'geboren' as const, label: 'geboren' },
            { wert: 'geplant' as const, label: 'geplant' },
          ]}
          wert={geplant ? 'geplant' : 'geboren'}
          onWert={(v) => {
            setGeplant(v === 'geplant')
            aendere((d) => {
              const g = d.kinder.liste[index].geburt
              if (v === 'geplant' && /^\d{4}-\d{2}-\d{2}$/.test(g)) d.kinder.liste[index].geburt = g.slice(0, 7)
              if (v === 'geboren' && /^\d{4}-\d{2}$/.test(g)) d.kinder.liste[index].geburt = `${g}-15`
            })
          }}
        />
        {geplant ? (
          <MonatFeld
            pfad={`${basis}.geburt`}
            label="Voraussichtliche Geburt"
            wert={kind.geburt}
            onWert={(v) => aendere((d) => { d.kinder.liste[index].geburt = v })}
            hilfe="Monat und Jahr genügen; gerechnet wird mit dem 15. des Monats."
          />
        ) : (
          <DatumFeld
            pfad={`${basis}.geburt`}
            label="Geburtsdatum"
            breite="voll"
            wert={kind.geburt}
            onWert={(v) => aendere((d) => { d.kinder.liste[index].geburt = v })}
          />
        )}
        <KindergeldBis kind={kind} index={index} standardAlter={entwurf.kinder.kindergeldBisAlter} />
        <Auswahl
          pfad={`${basis}.zulageAn`}
          label="Kinderzulage erhält"
          optionen={[
            { wert: 'ich' as const, label: 'ich' },
            { wert: 'anderer' as const, label: 'der andere Elternteil' },
          ]}
          wert={kind.zulageAn}
          onWert={(v) => aendere((d) => { d.kinder.liste[index].zulageAn = v })}
          hilfe={kind.zulageAn === 'anderer' ? 'Dann zählt dieses Kind in deiner Rechnung nicht mit.' : undefined}
        />
      </div>
    </li>
  )
}

export function KinderFelder() {
  const { entwurf: e, aendere } = useFormular()
  const liste = e.kinder.liste
  const hinzufuegen = () => {
    const id = neueId()
    aendere((d) => {
      d.kinder.liste.push({ id, name: '', geburt: '', kindergeldBis: { art: 'standard' }, zulageAn: 'ich' })
    })
    // Fokus auf das Geburtsdatum des neuen Kindes, sobald es gezeichnet ist.
    const ziel = feldId(`kinder.liste.${liste.length}.geburt`)
    requestAnimationFrame(() => document.getElementById(ziel)?.focus())
  }
  return (
    <>
      <Auswahl
        pfad="kinder.kindergeldBisAlter"
        label="Kindergeld in der Regel bis"
        optionen={[
          { wert: 18, label: '18 Jahre' },
          { wert: 25, label: '25 Jahre (Ausbildung)' },
        ]}
        wert={e.kinder.kindergeldBisAlter}
        onWert={(v) => aendere((d) => { d.kinder.kindergeldBisAlter = v })}
        hilfe="Gilt für alle Kinder mit „Standard“. Über 18 gibt es Kindergeld nur bei Ausbildung oder Studium."
      />
      {liste.length === 0 ? (
        <p class="feld feld--voll leer">
          Noch keine Kinder eingetragen. Für jedes Kind mit Kindergeld gibt es bis zu 300 € Kinderzulage im Jahr – in voller
          Höhe schon ab 25 € Beitrag im Monat.
        </p>
      ) : (
        <ul class="kinder feld feld--voll">
          {liste.map((k, i) => (
            <KindKarte key={k.id} kind={k} index={i} />
          ))}
        </ul>
      )}
      {liste.length < 12 ? (
        <div class="feld feld--voll">
          <button type="button" class="knopf knopf--zweit" onClick={hinzufuegen}>
            <Icon name="plus" />
            Kind hinzufügen
          </button>
        </div>
      ) : null}
      <p class="feld feld--voll feld__hilfe">
        Für 2027 erhält bei verheirateten Eltern grundsätzlich die Mutter die Kinderzulage, ab 2028 der Elternteil, dem das
        Kindergeld festgesetzt ist. Eine Übertragung auf den anderen Elternteil ist möglich.
      </p>
    </>
  )
}
