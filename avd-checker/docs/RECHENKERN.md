# Rechenkern des AVD-Checkers

**Stand:** 15.12.2026 · **Rechtsstand:** Altersvorsorgereformgesetz (BGBl. 2026 I Nr. 156), Einkommensteuertarif 2026, Sozialversicherungswerte 2026 (`src/model/recht.ts`)

Der Rechenkern vergleicht ein Altersvorsorgedepot (AVD) mit einem ETF-Sparplan, in den **dasselbe eigene Geld zur selben Zeit** fließt. Er ist reines TypeScript ohne Laufzeitabhängigkeiten; alle Funktionen sind frei von Seiteneffekten. Geldbeträge sind nominal und ungerundet, Realwerte = Nominalwert ÷ Preisindex.

## 1. Aufbau

| Datei | Inhalt |
|---|---|
| `index.ts` | Schnittstelle: `berechne(eingabe)`, `ffBruecke(eingabe)` |
| `simulation.ts` | Monatsschleife, Jahreszeilen, Kennzahlen |
| `plan.ts` | übersetzt Eingabe + Schalter in Parameter und Jahresfunktionen (alle FF-Abweichungen an einer Stelle) |
| `schalter.ts` | elf Schalter, Reihenfolge und Texte der Überleitung |
| `steuer.ts` | ESt-Tarif 2026 (PAP), Soli, KiSt, Splitting, Fortschreibung, Abgeltungsteuer, Günstigerprüfung |
| `zve.ts` | Schätzung Brutto → zvE |
| `zulagen.ts` | Zulagen und Günstigerprüfung § 10a |
| `kinder.ts` | Kindergeldmonate, Kinderzulage (eigene und FF-Regel) |
| `avd.ts` | AVD-Konto mit gefördertem und ungefördertem Topf |
| `etf.ts` | ETF-Depot mit Losen (FIFO), Vorabpauschale |
| `auszahlung.ts` | Annuität, konstante Rate, Auszahlplan |
| `kennzahlen.ts` | Zahlungsströme, interner Zinsfuß |
| `hinweise.ts` | Hinweise mit stabilen Codes |
| `bruecke.ts` | Überleitung FF → eigene Rechnung |

**Schalter.** Es gibt nur eine Simulation. Jeder Schalter wählt zwischen FF-Rechenweise (aus) und eigener Rechenweise (an): `einkommen`, `beitraege`, `kinder`, `bonus`, `steuermerkmale`, `inflation`, `zahlungen`, `etf`, `kapitalertragsteuer`, `avdKosten`, `auszahlung`. `berechne` nutzt alle an – oder alle aus, wenn `ffKompatibel` gesetzt ist.

## 2. Zeitachse

- Monate als Index `Jahr·12 + Monat−1`. Alter = vollendete Lebensjahre (der Geburtstag zählt schon).
- Ansparphase: vom Vertragsbeginn bis zum Monat vor Auszahlungsbeginn. Auszahlung: ab dem Monat nach dem Geburtstagsmonat zum Alter `auszahlungAbAlter` bis einschließlich Geburtstagsmonat zum Alter `auszahlplanBisAlter`.
- Preisindex(t) = (1 + Inflation)^(t − Basisjahr); g(t) = (1 + Förderbeträge-Dynamik)^(t − 2027) skaliert alle gesetzlichen Euro-Beträge (1.800, 360, 540, 300, 200, 120, 6.840).

**Ablauf je Monat**

1. Monatsanfang: (Januar) Steuer auf die Vorabpauschale des Vorjahres · Startkapital (erster Monat) · fällige Gutschriften · Monatsbeitrag · ggf. Auszahlungsbeginn (Kapital-Stichtag, Teilkapital, Raten) · Auszahlungen.
2. Wertentwicklung: Faktor (1 + r − k)^(1/12); Kosten in € = Wert × [(1 + r)^(1/12) − (1 + r − k)^(1/12)].
3. Monatsende: gesondert ausgezahlte Erträge · Abschluss-, Fix- und Depotkosten · Jahresbeitrag (jährliche Zahlweise) · Abschluss des Beitragsjahres (Dezember oder letzter Ansparmonat) · (Dezember) Vorabpauschale · Jahreszeilen und Jahressteuern der Auszahlphase.

**Gutschriften.** `erstattung = 'sofort'`: Zulagen Ende Dezember des Beitragsjahres, Steuererstattung am 1. Januar des Folgejahres. `'folgejahr'`: beides am 1. Juli des Folgejahres. Eine reinvestierte Erstattung ist ein **Beitrag des Jahres, in dem sie eingeht** (zählt zu Zulagen, Abzug und Einzahlungsgrenze). Gutschriften, die erst nach Auszahlungsbeginn fällig wären, werden zu Auszahlungsbeginn gebucht (Zulagen gefördert, Erstattung ungefördert mit Basis).

## 3. Einkommen und Steuern

- Einkommensphase des Jahres = Phase mit dem größten `abJahr ≤ t` (sonst die erste); Betrag × (1 + Steigerung)^(t − abJahr).
- **Brutto → zvE** (gesetzlich versicherte Arbeitnehmer): zvE = Brutto − WK-Pauschbetrag 1.230 − SA-Pauschbetrag 36 − RV 9,3 % × min(Brutto, BBG RV) − sonstige Vorsorge − weitere Abzüge, mindestens 0. Basisvorsorge = [(7,3 % + ½ · 2,9 %) × 0,96 + PV] × min(Brutto, BBG KV); PV = 1,8 % + 0,6 % (ab 23, kinderlos) − 0,25 % je Kind unter 25 vom 2. bis 5. Kind; sonstige = max(Basis, min(1.900, Basis + AV 1,3 % × min(Brutto, BBG RV) + Krankengeldanteil)).
- **Tarif 2026** exakt nach PAP in Ganzzahlarithmetik (zvE und ESt auf volle Euro abgerundet), identisch mit `germanIncomeTax` von FF. Soli 5,5 % mit Freigrenze 20.350 € und Milderungszone 11,9 % (auf Cent abgerundet). KiSt = Satz × ESt. Splitting = 2 · ESt(zvE/2), doppelte Freigrenze.
- **Fortschreibung:** ESt_t(x) = f_t · ESt_2026(x / f_t), Soli-Freigrenze × f_t, mit f_t = (1 + p)^(t − 2026); p = Inflation, eigener Satz oder 0.
- Steuer auf Mehreinkommen immer per Differenzmethode: T(zvE + x) − T(zvE).

## 4. Förderung

Für jedes Beitragsjahr t ≥ 2027 (nur förderberechtigt), C = alle Beiträge des Jahres (eigene + reinvestierte Erstattungen):

- C < 120·g → keine Zulagen, kein Abzug; die Beiträge werden zum Jahresende ungefördert.
- F = min(C, 1.800·g); Grundzulage = 50 % × min(C, 360·g) + 25 % × (F − 360·g)⁺.
- Kinderzulage je Kind (Zulage bei mir) mit mindestens einem Kindergeldmonat im Jahr: min(300·g, F). Kindergeld vom Geburtsmonat bis einschließlich des Monats, in dem das Kind die Altersgrenze erreicht (bei Geburt am Monatsersten bis zum Vormonat); Grenzen: Standard, eigenes Alter, letzter Monat, unbegrenzt; geplante Kinder 'JJJJ-MM' = 15. des Monats.
- Berufseinsteigerbonus 200·g einmal: im ersten Jahr mit Zulagen, wenn am 1. Januar das 25. Lebensjahr nicht vollendet ist.
- **Günstigerprüfung:** D = F + alle Zulagen (inkl. Bonus); Steuerersparnis = max(0, T(zvE) − T(max(0, zvE − D)) − Zulagen).
- **Töpfe:** Beiträge fließen vorläufig in den geförderten Topf bis 1.800·g im Jahr, darüber in den ungeförderten (Basis = Beitrag). Zulagen immer gefördert. Startkapital ungefördert.
- **Einzahlungsgrenze** 6.840·g je Vertrag: eigenes Geld darüber wird in keinem der beiden Produkte angelegt (Hinweis); eine Erstattung darüber wird ausgezahlt.

## 5. Kosten

- `effektiv`: k = Effektivkosten; `einzeln`: k = TER + Depotkosten, dazu Fixkosten im Dezember (anteilig im ersten und letzten Jahr), Ausgabeaufschlag auf jede Einzahlung und Zulagengutschrift, Abschlusskosten gleichmäßig auf die Ansparmonate. Dieselben Kosten in der Auszahlphase (ohne Abschlusskosten).
- Kosten mindern nur den Wert, nicht die Basis. Nicht gedeckte Gebühren werden nachgeholt.

## 6. ETF-Sparplan

- Rendite = (abweichende ETF-Rendite oder Ansparrendite) − TER, in der Auszahlung Auszahlungsrendite − TER. Ausführungskosten je Kauf (€ + % der Rate), Depotgebühr im Dezember, Verkaufskosten in % des Verkaufs. Anschaffungskosten inkl. Kaufkosten, Lose nach FIFO.
- **Vorabpauschale** (§ 18 InvStG) je Anteil: max(0, min(Preis 1.1. × Basiszins × 70 %, Preis 31.12. − Preis 1.1.)), im Kaufjahr um 1/12 je vollem Monat vor dem Kauf gekürzt. Die VP erhöht die Anschaffungskosten (§ 19 InvStG).
- Steuer im Januar des Folgejahres: steuerpflichtig = VP × (1 − TF) − verbleibender SPB; Steuer = steuerpflichtig × Abgeltungsteuersatz (26,375 %; mit KiSt 27,82 % / 27,99 %), mit Günstigerprüfung höchstens T(zvE + x) − T(zvE). In der Ansparphase wird die Steuer durch anteiligen Verkauf aus dem Depot bezahlt (der dabei realisierte kleine Gewinn bleibt unversteuert).
- Auszahlphase: je Kalenderjahr ein Topf aus (1 − TF) × (VP des Vorjahres + Veräußerungsgewinne nach Verkaufskosten); Verluste gleichen nur innerhalb des Jahres aus; SPB, Günstigerprüfung mit dem Ruhestands-zvE. Die Steuer wird aus den Auszahlungen bezahlt.

## 7. Auszahlung

- **Teilkapital** (bis 30 %) im ersten Auszahlungsmonat, für beide Produkte.
- `konstant`: gleiche vorschüssige Monatsrate, die das Kapital mit der Netto-Auszahlungsrendite und den festen Gebühren genau aufbraucht.
- `auszahlplan`: alle N Jahre Rate = Quote × Kapital ÷ Restmonate, bis zur nächsten Neufestsetzung fest; mit `ertraegeGesondert` zusätzlich die Erträge des Monats; der letzte Monat zahlt den Rest. Der ETF folgt demselben Modell (`wieAvd`) oder zahlt konstant.
- **AVD-Steuer je Kalenderjahr** (§ 22 Nr. 5 EStG): steuerpflichtig = Auszahlung aus dem geförderten Topf + Ertragsanteil der Auszahlung aus dem ungeförderten Topf (Auszahlung × (1 − Basis/Wert)), dieser halbiert bei mindestens 12 Jahren Laufzeit und Alter ≥ 62. Steuer = T_Ruhe(zvE_Ruhe + x) − T_Ruhe(zvE_Ruhe). Die Auszahlung kommt anteilig nach Wert aus beiden Töpfen.
- zvE im Ruhestand = Ruhestandsphase mit dem größten `abAlter ≤ Alter` (sonst die erste), × Preisindex, wenn in heutiger Kaufkraft eingegeben.
- Die Jahressteuer wird nach Bruttobeträgen auf die Monate (und das Teilkapital) verteilt.

## 8. Kennzahlen

- `kapitalRentenbeginn`: Kapital zu Auszahlungsbeginn nach den letzten Gutschriften, vor Teilkapital.
- `nettoMonatErstesJahr`: Durchschnitt der ersten 12 Auszahlungsmonate ohne Teilkapital; real je Monat mit dem Preisindex des Jahres.
- `foerderquote` = (Zulagen + Steuerersparnis) ÷ Eigenbeiträge. `erstattungAusgezahlt`: nicht reinvestierte Erstattungen.
- `renditeEigenesGeld`: interner Zinsfuß p. a. aus monatlichen Zahlungen (− eigenes Geld, + Netto-Auszahlungen inkl. Teilkapital, beim AVD + ausgezahlte Erstattungen), Bisektion; `null` ohne Vorzeichenwechsel.
- Vergleich: AVD − ETF bei der Netto-Monatsrate (absolut und relativ zum ETF) und bei der realen Summe der Netto-Auszahlungen.

## 9. FF-kompatibler Modus und Überleitung

Mit allen Schaltern aus rechnet der Kern wie `avDepot` / `avDepotSimulator` aus `@finanzfluss/calculators` 2.1.1:

- Jahresraster: Alter = vollendetes Alter am 1.1. des Startjahres (frühestens 2027), Sparjahre = Auszahlungsalter − Alter, Auszahlung bis `auszahlplanBisAlter`. Beitrag = Monatsbeitrag der ersten Phase × 12 am Jahresende, Zulagen sofort, Wachstum mit Jahresrendite (12 Monatsschritte = ein Jahresschritt).
- Abbildung der Renditen: FF-Rendite = Ansparrendite − ETF-TER; FF-AVD-Kosten = max(0, AVD-Kosten − ETF-TER); FF-Auszahlungsrendite = Auszahlungsrendite − ETF-TER.
- Konstantes zvE (erstes Jahr; Brutto wird für das erste Jahr geschätzt), Tarif 2026 eingefroren, keine KiSt, kein Splitting; Ruhestands-zvE der Phase zum Auszahlungsalter, nominal.
- FF-Eigenheiten: Kinderzulage, solange Kalenderjahr − Geburtsjahr < 18; Bonus nur im ersten Sparjahr und nicht im Abzug; Erstattung im selben Jahr reinvestiert (bis 13.680 € − Beitrag), im geförderten Topf bis 1.800 €, aber ohne eigene Zulagen; Startkapital im geförderten Topf.
- ETF ohne Kosten, TF 30 %, Günstigerprüfung immer; VP = min(Wert 1.1. × Basiszins × 70 %, Wertzuwachs), sofort versteuert.
- Auszahlung: vorschüssige Jahresrate (PMT), erstes Jahr Teilkapital + Rate gemeinsam versteuert, feste Anteile (gefördert/ungefördert, Gewinnanteil) zu Auszahlungsbeginn, ETF-Gewinnanteil = (Endkapital − Einzahlungen − VP) ÷ Endkapital. `nettoMonatErstesJahr` = reguläres Jahr ÷ 12, `teilkapitalNetto` = erstes − reguläres Jahr.

**Abnahme** (FF-Startwerte: Alter 35, Rente 67 bis 85, zvE 50.000/20.000, 150 €/Monat, 6 %, AVD-Kosten 0,2 %, SPB 1.000, Basiszins 0): AVD 228.547 € / 989 € netto im Monat, ETF 163.602 € / 872,48 €.

**Überleitung (`ffBruecke`)**: Schritt 0 = FF-Ergebnis, dann werden die Schalter in der Reihenfolge von `GRUPPEN` kumulativ eingeschaltet; jeder Schritt ist eine vollständige Simulation, der letzte ist identisch mit `berechne`.

## 10. Vereinfachungen und bewusste Abweichungen

- Vorabpauschale nach Gesetz je Anteil (Preis 1.1., Zwölftelung, Deckel = Wertzuwachs je Anteil im Kalenderjahr) statt Kaufwert je Los.
- Euro-Grenzen der Brutto-zvE-Schätzung (Pauschbeträge, BBG, 1.900 €) werden mit dem Tarif fortgeschrieben; Sozialabgaben-Sätze bleiben auf dem Stand 2026. Keine Kinderfreibeträge, kein Sonderausgabenabzug der KiSt.
- Ein Teilkapital erhöht die Progression des ersten Jahres; die Jahressteuer wird anteilig verteilt, deshalb fällt auch die Netto-Monatsrate des ersten Jahres etwas geringer aus.
- Steuer auf Vorabpauschalen der Auszahlphase wird aus den Auszahlungen bezahlt; Verlustvorträge gibt es nicht.
- Bei FF fließt eine Erstattung über der Einzahlungsgrenze in ein Zweitdepot; hier wird sie ausgezahlt (`erstattungAusgezahlt`).
- Im FF-Modus bekommt auch der ETF ein Startkapital (FF selbst vergleicht nur ohne).
- Erstattung bei `'sofort'` zählt als Beitrag des Folgejahres (sie steht erst nach der Steuerberechnung fest).
- Hinweise: `ueber-1800` erscheint nur, wenn die **eigenen** Beiträge eines Jahres über 1.800·g liegen (eine reinvestierte Erstattung allein löst ihn nicht aus); zusätzlicher Code `keine-ansparphase` (Warnung), wenn der Auszahlungsbeginn nicht nach dem Vertragsbeginn liegt. Texte in Du-Form wie die Oberfläche.

## 11. Tests (`tests/engine`)

Tarif gegen `germanIncomeTax` und Splitting gegen den FF-Einkommensteuerrechner; Brutto → zvE; Kindergeldmonate (FF-Regel, 18, 25, 1./2. Januar, Monat, unbegrenzt, geplant, anderer Elternteil); Zulagen-Grenzen und Förder-Tabelle; Bonus-Grenzen; FF-Abnahme und Differenztest mit 13 Fällen gegen `@finanzfluss/calculators` (nur Testorakel, kein Import im Produktcode); Auszahlungsmodelle; Vorabpauschale; Invarianten über 60 Zufallseingaben; Hinweise; Überleitung; Laufzeit (`berechne` < 50 ms, `ffBruecke` < 500 ms).

## 12. Quellen

- EStG §§ 10a, 22 Nr. 5, 32, 32a, 32d, 66, 84–86; SolZG §§ 3, 4; InvStG §§ 18–20; AltZertG § 1 – in der Fassung des Altersvorsorgereformgesetzes (BGBl. 2026 I Nr. 156).
- Programmablaufplan für die maschinelle Berechnung der Lohnsteuer 2026 (Tarifformel § 32a EStG 2026).
- Finanzfluss: [finanzfluss/calculators](https://github.com/finanzfluss/calculators) v2.1.1 (AGPL-3.0) – nur Vergleichsmaßstab; die Formeln sind eigenständig umgesetzt.
- Konzept und Herleitungen: `docs/KONZEPT.md`.
