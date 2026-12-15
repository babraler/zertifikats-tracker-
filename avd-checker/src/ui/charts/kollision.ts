/** Platzprüfung für Beschriftungen im Diagramm: Überschneidet ein Textkasten eine Linie? */

export interface Kasten {
  x0: number
  y0: number
  x1: number
  y1: number
}

export type Linienzug = ReadonlyArray<readonly [number, number]>

/** Geschätzte Textbreite in px (Systemschrift, halbfett, Ziffern in Tabellenbreite). */
export function textBreite(text: string, schriftPx = 12): number {
  return text.length * schriftPx * 0.6
}

/** Liang-Barsky: Schneidet die Strecke a–b den Kasten (oder liegt darin)? */
function streckeTrifft(k: Kasten, ax: number, ay: number, bx: number, by: number): boolean {
  const dx = bx - ax
  const dy = by - ay
  const p = [-dx, dx, -dy, dy]
  const q = [ax - k.x0, k.x1 - ax, ay - k.y0, k.y1 - ay]
  let t0 = 0
  let t1 = 1
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false
      continue
    }
    const t = q[i] / p[i]
    if (p[i] < 0) {
      if (t > t1) return false
      t0 = Math.max(t0, t)
    } else {
      if (t < t0) return false
      t1 = Math.min(t1, t)
    }
  }
  return true
}

export function trifft(k: Kasten, linien: readonly Linienzug[]): boolean {
  for (const l of linien) {
    for (let i = 0; i < l.length; i++) {
      const [ax, ay] = l[i]
      const [bx, by] = l[Math.min(i + 1, l.length - 1)]
      if (streckeTrifft(k, ax, ay, bx, by)) return true
    }
  }
  return false
}
