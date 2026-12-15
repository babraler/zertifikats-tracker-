/**
 * Zustand der Anwendung: Profile, aktives Profil und der bearbeitete Entwurf.
 * Der Entwurf darf ungültig sein (z. B. NaN während der Eingabe); in die Profilliste
 * wandert nur ein gültiger Stand (`uebernehmen`).
 */
import { standardEingabe, type Eingabe } from '../../model/eingabe'
import { freierName, neueId, neuesProfil, type Profilbestand, type ProfilEintrag } from './profile'

export interface Meldung {
  art: 'ok' | 'fehler' | 'info'
  text: string
}

export interface AppZustand {
  profile: ProfilEintrag[]
  aktivId: string
  entwurf: Eingabe
  meldung: Meldung | null
}

export type Aktion =
  | { typ: 'aendern'; aendere: (e: Eingabe) => void }
  | { typ: 'uebernehmen'; eingabe: Eingabe }
  | { typ: 'wechseln'; id: string }
  | { typ: 'neu' }
  | { typ: 'duplizieren' }
  | { typ: 'loeschen' }
  | { typ: 'zuruecksetzen' }
  | { typ: 'importieren'; eingabe: Eingabe }
  | { typ: 'meldung'; meldung: Meldung | null }

export function startZustand(bestand: Profilbestand): AppZustand {
  const aktiv = bestand.profile.find((p) => p.id === bestand.aktivId) ?? bestand.profile[0]
  return {
    profile: bestand.profile,
    aktivId: aktiv.id,
    entwurf: structuredClone(aktiv.eingabe),
    meldung: bestand.hinweis ? { art: 'info', text: bestand.hinweis } : null,
  }
}

function namen(z: AppZustand): string[] {
  return z.profile.map((p) => (p.id === z.aktivId ? z.entwurf.profilName : p.eingabe.profilName))
}

/** Profilliste mit dem aktuellen Entwurf, sofern er gültig übernommen wurde. */
function mitEintrag(liste: ProfilEintrag[], eintrag: ProfilEintrag): ProfilEintrag[] {
  return liste.map((p) => (p.id === eintrag.id ? eintrag : p))
}

export function appReducer(z: AppZustand, a: Aktion): AppZustand {
  switch (a.typ) {
    case 'aendern': {
      const entwurf = structuredClone(z.entwurf)
      a.aendere(entwurf)
      return { ...z, entwurf }
    }
    case 'uebernehmen':
      return { ...z, profile: mitEintrag(z.profile, { id: z.aktivId, eingabe: a.eingabe }) }
    case 'wechseln': {
      const ziel = z.profile.find((p) => p.id === a.id)
      if (!ziel || ziel.id === z.aktivId) return z
      return { ...z, aktivId: ziel.id, entwurf: structuredClone(ziel.eingabe), meldung: null }
    }
    case 'neu': {
      const p = neuesProfil(freierName('Neues Profil', namen(z)))
      return {
        ...z,
        profile: [...z.profile, p],
        aktivId: p.id,
        entwurf: structuredClone(p.eingabe),
        meldung: { art: 'ok', text: `Profil „${p.eingabe.profilName}“ angelegt.` },
      }
    }
    case 'duplizieren': {
      const quelle = z.profile.find((p) => p.id === z.aktivId)
      const basis = quelle?.eingabe ?? z.entwurf
      const name = freierName(`${z.entwurf.profilName} (Kopie)`, namen(z))
      const p: ProfilEintrag = { id: neueId(), eingabe: { ...structuredClone(basis), profilName: name } }
      return {
        ...z,
        profile: [...z.profile, p],
        aktivId: p.id,
        entwurf: structuredClone(p.eingabe),
        meldung: { art: 'ok', text: `Kopie „${name}“ angelegt.` },
      }
    }
    case 'loeschen': {
      const alterName = z.entwurf.profilName
      const rest = z.profile.filter((p) => p.id !== z.aktivId)
      const liste = rest.length ? rest : [neuesProfil('Mein Profil')]
      const naechstes = liste[0]
      return {
        ...z,
        profile: liste,
        aktivId: naechstes.id,
        entwurf: structuredClone(naechstes.eingabe),
        meldung: { art: 'ok', text: `Profil „${alterName}“ gelöscht.` },
      }
    }
    case 'zuruecksetzen': {
      const eingabe: Eingabe = { ...standardEingabe(), profilName: z.entwurf.profilName }
      return {
        ...z,
        profile: mitEintrag(z.profile, { id: z.aktivId, eingabe }),
        entwurf: structuredClone(eingabe),
        meldung: { art: 'ok', text: 'Alle Werte dieses Profils stehen wieder auf den Standardwerten.' },
      }
    }
    case 'importieren': {
      const name = freierName(a.eingabe.profilName || 'Importiertes Profil', namen(z))
      const p: ProfilEintrag = { id: neueId(), eingabe: { ...a.eingabe, profilName: name } }
      return {
        ...z,
        profile: [...z.profile, p],
        aktivId: p.id,
        entwurf: structuredClone(p.eingabe),
        meldung: { art: 'ok', text: `Profil „${name}“ importiert.` },
      }
    }
    case 'meldung':
      return { ...z, meldung: a.meldung }
  }
}
