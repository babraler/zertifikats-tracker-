# Hinweise zu Herkunft und Lizenz

**AVD-Checker** – persönlicher Rechner für das Altersvorsorgedepot
Copyright (C) 2026 die Mitwirkenden des AVD-Checker-Projekts

Dieses Programm ist freie Software: Sie können es unter den Bedingungen der
GNU Affero General Public License, Version 3, wie von der Free Software
Foundation veröffentlicht, weitergeben und/oder verändern (siehe `LICENSE`).
Es wird in der Hoffnung verbreitet, dass es nützlich ist, aber OHNE JEDE
GEWÄHRLEISTUNG.

## Grundlage

Der AVD-Checker beruht auf den Open-Source-Rechnern von Finanzfluss:

- Projekt: [finanzfluss/calculators](https://github.com/finanzfluss/calculators), Version 2.1.1
- Copyright © 2025-present Finflow GmbH
- Lizenz: GNU Affero General Public License v3.0

Der AVD-Checker ist kein Angebot von Finanzfluss bzw. der Finflow GmbH und wird
von dort weder unterstützt noch geprüft.

## Übernommen und verändert

| Bereich im AVD-Checker | Grundlage bei Finanzfluss | Änderung (Datum) |
|---|---|---|
| `src/engine/` – Steuertarif, Grenzsteuer, Günstigerprüfung, Zulagen | `src/calculators/av-depot-utils.ts`, `income-tax.ts` | in eigene Module übertragen, um Kirchensteuer, Splitting, Tarif-Fortschreibung, Berufseinsteigerbonus im Sonderausgabenabzug und gesetzliche Kindergeld-Monate erweitert (15.12.2026) |
| `src/engine/` – FF-kompatibler Modus | `src/calculators/av-depot.ts`, `av-depot-simulator.ts` | Rechenweg nachgebildet, damit die Ergebnisse von Finanzfluss reproduziert und Abweichungen erklärt werden können (15.12.2026) |
| `src/engine/` – Monatsraster, ETF mit Kosten, Vorabpauschale je Anteil (FIFO), gesetzlicher Auszahlplan | – | neu (15.12.2026) |
| `tests/` | – | neu; die Tests nutzen das npm-Paket `@finanzfluss/calculators` als Vergleichsrechner (nur Entwicklungsabhängigkeit) |

Alle weiteren Dateien (Oberfläche, Eingabemodell, Dokumentation) sind eigene Arbeit
unter derselben Lizenz.

## Quellcode für Nutzer der Web-Version (AGPL § 13)

Wer den AVD-Checker als Webseite betreibt, muss den Nutzern den vollständigen
Quellcode der laufenden Version anbieten. Die Oberfläche verlinkt dazu im Fußbereich
auf das Repository (`src/ui/config.ts`, `QUELLCODE_URL`). Wer eine veränderte
Fassung betreibt, muss diesen Link auf den eigenen Quellcode ändern.
