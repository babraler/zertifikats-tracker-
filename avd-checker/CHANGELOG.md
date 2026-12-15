# Änderungen

Format nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionen nach [SemVer](https://semver.org/lang/de/).

## [Unveröffentlicht]

### Neu
- Konzept (`docs/KONZEPT.md`) mit Rechtsstand 15.12.2026 und den Entscheidungen zu Zielgruppe, Brutto-Eingabe, Kindergeld-Standard und Auszahlungsmodellen.
- Projektgerüst: Preact, Vite, Vitest, TypeScript, Zod; Lizenz AGPL-3.0.
- Eingabemodell mit Standardwerten, Migration und Prüfung; Ergebnismodell; zentrale Rechtsparameter (`src/model/recht.ts`).
- Rechenkern: Monatsraster, Zulagen, Günstigerprüfung, Kinder-Monate, Brutto-zvE-Schätzung, ETF mit Kosten und Vorabpauschale, konstante Rate und gesetzlicher Auszahlplan, FF-kompatibler Modus mit Überleitung.
- Oberfläche: einfacher und Experten-Modus, Profile im Browser, JSON-Export/-Import, Diagramme, Jahrestabelle mit CSV-Export.

### Noch offen (wird nachgetragen)
- Einkommensteuertarif 2027, Basiszins 2027, Sozialversicherungswerte 2027.
- Kranken- und Pflegeversicherung auf AVD-Auszahlungen, BMF-Anwendungsschreiben zum AVD.
- Hilfsrechner für das zvE im Ruhestand, Leibrente, Paar-Modus, Anbieterwechsel.
