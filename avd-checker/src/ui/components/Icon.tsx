/** Kleine Strich-Symbole (20 × 20), immer mit Text daneben oder mit verstecktem Text. */

const PFADE = {
  chevron: 'M5 7.5l5 5 5-5',
  plus: 'M10 4v12M4 10h12',
  papierkorb: 'M4 6h12M8 6V4h4v2M6 6l.8 10h6.4L14 6M8.5 9v4.5M11.5 9v4.5',
  kopie: 'M7 7h9v9H7zM4 13V4h9',
  download: 'M10 3v10M6 9l4 4 4-4M4 16h12',
  upload: 'M10 14V4M6 8l4-4 4 4M4 16h12',
  zurueck: 'M4.5 8.5A6 6 0 1 1 4 12M4.5 4v4.5H9',
  info: 'M10 9v5M10 6.2v.1M10 2.8a7.2 7.2 0 1 0 0 14.4 7.2 7.2 0 0 0 0-14.4z',
  warnung: 'M10 3.2l7.3 12.8H2.7zM10 8.2v3.6M10 13.9v.1',
  fehler: 'M10 2.8a7.2 7.2 0 1 0 0 14.4 7.2 7.2 0 0 0 0-14.4zM10 6v4.8M10 13.6v.1',
  haken: 'M4.5 10.5l3.5 3.5 7.5-8',
  schloss: 'M5.5 9h9v7.5h-9zM7.5 9V6.5a2.5 2.5 0 0 1 5 0V9',
  drucken: 'M6 8V3h8v5M6 14H4V8h12v6h-2M6 11.5h8V17H6z',
  schliessen: 'M5 5l10 10M15 5L5 15',
  stift: 'M4 16l1-4 8-8 3 3-8 8zM11.5 5.5l3 3',
  person: 'M10 10a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM4 17c.6-3 3-4.8 6-4.8s5.4 1.8 6 4.8',
} as const

export type IconName = keyof typeof PFADE

interface IconProps {
  name: IconName
  /** Kantenlänge in px. */
  groesse?: number
  class?: string
}

export function Icon({ name, groesse = 18, class: klasse }: IconProps) {
  return (
    <svg
      class={klasse ? `icon ${klasse}` : 'icon'}
      width={groesse}
      height={groesse}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PFADE[name]} />
    </svg>
  )
}
