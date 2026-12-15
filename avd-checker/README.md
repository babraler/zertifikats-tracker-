# AVD-Checker

Persönlicher Rechner für das **Altersvorsorgedepot (AVD)**, das ab dem 1. Januar 2027 in Deutschland startet – im Vergleich zu einem ETF-Sparplan mit demselben eigenen Geld.

> **Status:** in Entwicklung (Version 0.1). Rechtsstand 15.12.2026. Keine Steuer- oder Anlageberatung.

## Was der AVD-Checker anders macht

Grundlage ist der Open-Source-Rechner von Finanzfluss. Werte, die dort fest eingebaut sind, lassen sich hier an die eigene Lage anpassen:

- **Einkommen über die Zeit:** Bruttogehalt oder zvE in Phasen (z. B. Teilzeit, Elternzeit), jährliche Steigerung, Kirchensteuer, Tarif-Fortschreibung.
- **Kinder mit Geburtsdatum**, auch geplante Kinder. Kindergeld standardmäßig bis 18, je Kind änderbar (z. B. bis 25 bei Ausbildung). Die Kinderzulage folgt den Kindergeld-Monaten.
- **Zulagen und Günstigerprüfung** nach dem Gesetz ab 2027, inklusive Berufseinsteigerbonus im Sonderausgabenabzug.
- **Kosten auf beiden Seiten:** AVD als Effektivkosten oder Einzelkosten; ETF mit TER, Ausführungs- und Depotgebühr.
- **Kapitalsteuern im ETF-Depot:** Vorabpauschale mit Basiszins, Teilfreistellung, Sparerpauschbetrag, Günstigerprüfung.
- **Zwei Auszahlungsmodelle:** konstante Rate (wie Finanzfluss) oder gesetzlicher Auszahlplan (Rate aus Restkapital ÷ Restmonate, Neufestsetzung alle 1–3 Jahre).
- **Ergebnisse nominal und in heutiger Kaufkraft.**
- **FF-kompatibler Modus:** reproduziert die Ergebnisse von Finanzfluss und zeigt Schritt für Schritt, welche Annahme was verändert.

## Datenschutz

Alles läuft im Browser. Es gibt keinen Server, kein Tracking und keine externen Abrufe. Profile werden nur im `localStorage` des eigenen Browsers gespeichert und lassen sich als JSON-Datei exportieren.

## Entwicklung

Voraussetzung: Node.js 22.

```bash
npm ci            # Abhängigkeiten installieren
npm run dev       # Entwicklungsserver
npm test          # Tests (Vitest)
npm run typecheck # Typprüfung
npm run build     # statische Seite nach dist/
```

| Ordner | Inhalt |
|---|---|
| `src/model/` | Eingabemodell (Zod), Ergebnismodell, Rechtsparameter (`recht.ts`) |
| `src/engine/` | Rechenkern aus reinen Funktionen |
| `src/ui/` | Oberfläche (Preact) |
| `tests/` | Tests, u. a. Vergleich mit dem Finanzfluss-Rechner |
| `docs/` | Konzept (`KONZEPT.md`) und Beschreibung des Rechenkerns (`RECHENKERN.md`) |

**Rechtsparameter pflegen:** Alle gesetzlichen Werte stehen in `src/model/recht.ts`, jeweils mit Quelle. Was noch nicht feststeht (z. B. Tarif 2027, Basiszins 2027), ist dort mit `OFFEN` markiert. Der Pflegekalender steht in `docs/KONZEPT.md`, Kapitel 11.

## Grenzen

Der AVD-Checker ist ein Modell. Er rechnet mit Annahmen zu Rendite, Inflation, Kosten und künftigen Steuerregeln. Einige Rechtsfragen sind noch offen (siehe Konzept, Kapitel 3.5). Die Ergebnisse ersetzen keine Beratung.

## Lizenz und Herkunft

AGPL-3.0, siehe [`LICENSE`](LICENSE) und [`NOTICE.md`](NOTICE.md). Der AVD-Checker beruht auf [finanzfluss/calculators](https://github.com/finanzfluss/calculators) (© 2025-present Finflow GmbH, AGPL-3.0). Er ist kein Angebot von Finanzfluss.
