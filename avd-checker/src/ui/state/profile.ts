/**
 * Profile im localStorage dieses Browsers. Nichts verlässt den Browser.
 * Format: { format: 1, aktivId, profile: [{ id, eingabe }] } unter `avd-checker:profile`.
 */
import { parseEingabe, standardEingabe, type Eingabe } from '../../model/eingabe'
import { SPEICHER_PRAEFIX } from '../config'

export interface ProfilEintrag {
  id: string
  /** Letzter gültiger Stand dieses Profils. */
  eingabe: Eingabe
}

export interface Profilbestand {
  profile: ProfilEintrag[]
  aktivId: string
  /** Hinweis beim Laden, z. B. wenn ein Profil nicht lesbar war. */
  hinweis: string | null
  /** false, wenn der Browser das Speichern verweigert (z. B. privater Modus). */
  speicherbar: boolean
}

const SCHLUESSEL = `${SPEICHER_PRAEFIX}profile`
const FORMAT = 1

export function neueId(): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  // Ausweg für unsichere Kontexte (z. B. file://): zufällige Hex-Kennung.
  const teile = new Uint8Array(16)
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(teile)
  else for (let i = 0; i < teile.length; i++) teile[i] = Math.floor(Math.random() * 256)
  return Array.from(teile, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function neuesProfil(name: string, heute = new Date()): ProfilEintrag {
  return { id: neueId(), eingabe: { ...standardEingabe(heute), profilName: name } }
}

function speicherVerfuegbar(): boolean {
  try {
    const probe = `${SPEICHER_PRAEFIX}probe`
    localStorage.setItem(probe, '1')
    localStorage.removeItem(probe)
    return true
  } catch {
    return false
  }
}

export function ladeProfile(heute = new Date()): Profilbestand {
  const speicherbar = speicherVerfuegbar()
  let roh: string | null = null
  if (speicherbar) {
    try {
      roh = localStorage.getItem(SCHLUESSEL)
    } catch {
      roh = null
    }
  }
  const leer = (hinweis: string | null): Profilbestand => {
    const p = neuesProfil('Mein Profil', heute)
    return { profile: [p], aktivId: p.id, hinweis, speicherbar }
  }
  if (!roh) return leer(null)

  let daten: unknown
  try {
    daten = JSON.parse(roh)
  } catch {
    return leer('Die gespeicherten Profile waren beschädigt und wurden durch ein neues Profil ersetzt.')
  }
  const liste = (daten as { profile?: unknown })?.profile
  if (!Array.isArray(liste)) return leer(null)

  const profile: ProfilEintrag[] = []
  let verworfen = 0
  for (const eintrag of liste) {
    const id = typeof eintrag?.id === 'string' && eintrag.id ? eintrag.id : neueId()
    const r = parseEingabe(eintrag?.eingabe, heute)
    if (r.ok) profile.push({ id, eingabe: r.eingabe })
    else verworfen++
  }
  if (profile.length === 0) {
    return leer(verworfen ? 'Die gespeicherten Profile ließen sich nicht lesen und wurden durch ein neues Profil ersetzt.' : null)
  }
  const gewuenscht = (daten as { aktivId?: unknown }).aktivId
  const aktivId = profile.some((p) => p.id === gewuenscht) ? (gewuenscht as string) : profile[0].id
  const hinweis = verworfen
    ? `${verworfen === 1 ? 'Ein gespeichertes Profil ließ' : `${verworfen} gespeicherte Profile ließen`} sich nicht lesen und ${verworfen === 1 ? 'wurde' : 'wurden'} übersprungen.`
    : null
  return { profile, aktivId, hinweis, speicherbar }
}

/** Speichert alle Profile; false, wenn der Browser das Speichern verweigert. */
export function speichereProfile(profile: readonly ProfilEintrag[], aktivId: string): boolean {
  try {
    localStorage.setItem(SCHLUESSEL, JSON.stringify({ format: FORMAT, aktivId, profile }))
    return true
  } catch {
    return false
  }
}

/** Freier Name: „Mein Profil (2)“ usw. */
export function freierName(wunsch: string, vorhanden: readonly string[]): string {
  const basis = wunsch.trim().slice(0, 55) || 'Profil'
  if (!vorhanden.includes(basis)) return basis
  for (let i = 2; i < 1000; i++) {
    const kandidat = `${basis} (${i})`
    if (!vorhanden.includes(kandidat)) return kandidat
  }
  return basis
}

/** Profilname als Teil eines Dateinamens: „Mein Profil (2)“ → „mein-profil-2“. */
export function dateiTeil(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug || 'profil'
}

/** Dateiname für den Export: „avd-checker-mein-profil.json“. */
export function exportDateiname(name: string): string {
  return `avd-checker-${dateiTeil(name)}.json`
}

/** Liest eine importierte Datei. Fehlertexte kommen aus `parseEingabe`. */
export function leseImport(text: string, heute = new Date()): { ok: true; eingabe: Eingabe } | { ok: false; fehler: string } {
  let roh: unknown
  try {
    roh = JSON.parse(text)
  } catch {
    return { ok: false, fehler: 'Die Datei enthält kein gültiges JSON. Exportiere das Profil erneut aus dem AVD-Checker.' }
  }
  // Fehlende Angaben ergänzt parseEingabe mit Standardwerten – eine fremde Datei soll trotzdem nicht durchrutschen.
  const kennzeichen = ['person', 'einkommen', 'avd', 'etf', 'auszahlung', 'annahmen']
  if (typeof roh !== 'object' || roh === null || Array.isArray(roh) || !kennzeichen.some((k) => k in roh)) {
    return { ok: false, fehler: 'Die Datei enthält kein Profil des AVD-Checkers.' }
  }
  return parseEingabe(roh, heute)
}

/** Löst einen Download im Browser aus (kein Netzwerk: Blob-URL). */
export function herunterladen(dateiname: string, inhalt: string, typ: string): void {
  const blob = new Blob([inhalt], { type: typ })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = dateiname
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
