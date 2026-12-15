# Konzept: AVD-Checker – persönlicher Rechner für das Altersvorsorgedepot (AVD)

**Stand:** 15.12.2026 · **Rechtsstand:** Altersvorsorgereformgesetz (AltVRefG) vom 26.05.2026, BGBl. 2026 I Nr. 156 · **Grundlage:** [finanzfluss/calculators](https://github.com/finanzfluss/calculators) v2.1.1 (Lizenz AGPL-3.0)

> Dieses Dokument beschreibt Inhalt und Rechenlogik des geplanten Rechners – noch keinen Code.
> Es ist keine Steuer- oder Anlageberatung. Alle Zahlenbeispiele sind eigene Nachrechnungen und dienen nur der Einordnung.

**Inhalt**

0. Kurzfassung
1. Ziel und Abgrenzung
2. Ausgangslage: der Finanzfluss-Rechner
3. Rechtlicher Rahmen
4. Parameterkatalog
5. Zeitachse und Rechenablauf
6. Steuerlogik
7. Kostenmodell
8. Ergebnisse und Darstellung
9. Profile, Szenarien, Datenschutz
10. Technische Leitlinien
11. Veröffentlichung auf GitHub und Lizenz
12. Sensitivitäten (Nachrechnung)
13. Offene Entscheidungen
14. Fahrplan
15. Quellen

Abkürzungen: AVD = Altersvorsorgedepot · FF = Finanzfluss · zvE = zu versteuerndes Einkommen · ESt = Einkommensteuer · Soli = Solidaritätszuschlag · KiSt = Kirchensteuer · SPB = Sparerpauschbetrag · TF = Teilfreistellung · VP = Vorabpauschale · TER = laufende Fondskosten

---

## 0. Kurzfassung

**Idee:** Der Rechner vergleicht – wie der Finanzfluss-Rechner – ein staatlich gefördertes Altersvorsorgedepot mit einem normalen ETF-Sparplan. Statt fester Annahmen rechnet er mit den Daten der Person, die ihn nutzt: Einkommen im Zeitverlauf, Kinder mit Geburtsdatum, persönliche Steuermerkmale und die echten Kosten beider Produkte.

**Die wichtigsten Änderungen gegenüber Finanzfluss**

| # | Änderung | Warum |
|---|---|---|
| 1 | **Zeitachse:** Einkommen, Beiträge und Förderberechtigung pro Jahr bzw. in Phasen (Gehaltssprung, Elternzeit, Teilzeit …) | FF rechnet mit einem konstanten zvE und Beitrag über 30+ Jahre |
| 2 | **Kinder:** Geburtsdatum (auch geplante Kinder), Kindergeld-Ende je Kind frei wählbar (18 bis 25, Datum, unbegrenzt), Zuordnung der Kinderzulage | FF kennt nur das Geburtsjahr und zahlt die Zulage nur bis zum Jahr des 17. Geburtstags – das Jahr des 18. Geburtstags fehlt |
| 3 | **Besteuerung vollständig einstellbar:** Kirchensteuer, Einzel-/Zusammenveranlagung, Tarifjahr und Fortschreibung, SPB bis 2.000 €, Teilfreistellung, Basiszins, Einkommen im Ruhestand in Phasen | FF: Grundtarif 2026 für alle Jahre, keine KiSt, Basiszins 0 % |
| 4 | **Kosten auf beiden Seiten:** ETF-Sparplan (TER, Ausführungsgebühr in € oder %, Depotgebühr, Spread, Verkaufskosten) und AVD (Effektivkosten oder Einzelkosten inkl. Abschluss- und Wechselkosten) | FF: ETF-Depot ganz ohne Kosten |
| 5 | **Auszahlung wie im Gesetz:** neben der konstanten Rate der gesetzliche Auszahlplan (mind. 80 % Restkapital ÷ Restmonate, Neufestsetzung alle ≤ 3 Jahre, Restkapital am Ende) und die Leibrente | Verlauf der Raten und Steuerprogression unterscheiden sich deutlich |
| 6 | **Nominal und real:** Inflation als Parameter, Ergebnisse zusätzlich in heutiger Kaufkraft | 989 € pro Monat im Jahr 2059 sind bei 2 % Inflation rund 523 € heutiger Kaufkraft |
| 7 | **Profile:** alle persönlichen Werte speichern, mehrere Szenarien je Profil, Export/Import – nur lokal im Browser | Der Rechner soll sich auf jede nutzende Person zuschneiden lassen |
| 8 | **Finanzfluss-kompatibler Modus:** mit den FF-Werten kommt exakt dasselbe heraus | Kontrolle, dass die Erweiterungen nichts verfälschen |

**Wie stark einzelne Stellschrauben wirken** (Nachrechnung mit den FF-Formeln und den Startwerten der FF-Website; Veränderung der Netto-Auszahlung pro Monat, Details in Kapitel 12):

| Stellschraube | AVD | ETF |
|---|---|---|
| AVD-Kosten 1,0 % statt 0,2 % (zusätzlich zur Fonds-TER) | **−183 €** (AVD fällt hinter den ETF) | – |
| zvE in der Ansparphase 80.000 € statt 50.000 € | **+132 €** | – |
| zvE im Ruhestand 10.000 € statt 20.000 € | **+103 €** | +66 € |
| ETF-TER 0,2 %-Punkte höher als im AVD | – | **−41 €** |
| Basiszins 3,20 % statt 0 % | – | **+30 €** |
| Zwei Kinder: Kindergeld bis 25 statt FF-Regel | +13 € | – |
| Kirchensteuer 9 % | +3 € | −8 € |

Am stärksten wirken also die AVD-Kosten, der Steuersatz im Alter und das Einkommen in der Ansparphase.

---

## 1. Ziel und Abgrenzung

**Ziel:** Ein transparenter, persönlicher Vergleich „AVD mit Förderung" gegen „normaler ETF-Sparplan" über Anspar- und Auszahlphase. Jede Annahme ist sichtbar und änderbar, jede gesetzliche Größe hat eine Quelle.

**Vergleichsprinzip – gleicher Eigenaufwand (wie FF):** Beide Varianten bekommen jedes Jahr denselben Betrag aus eigener Tasche. Beim AVD kommen Zulagen und – je nach Einstellung – die Steuererstattung hinzu. Die Steuer auf die Vorabpauschale im ETF-Depot wird aus dem Depot bezahlt, damit der Eigenaufwand gleich bleibt.

**Umfang**

- **Phase 1:** eine Person. Ein Ehe-/Lebenspartner wirkt nur indirekt: über die Zusammenveranlagung (Splitting) und über die Zuordnung der Kinderzulage.
- **Phase 2:** Paar-Modus mit zwei Verträgen, mittelbar zulageberechtigtem Ehegatten und bester Zuordnung der Kinderzulage.

**Vorerst nicht enthalten:** Riester-Bestandsverträge und deren Übertragung (FF hat dafür einen eigenen Rechner), Garantieprodukte (80 %/100 %), Wohnförderung (Entnahme für Wohneigentum), betriebliche Altersvorsorge, Basisrente, Erbschaftsteuer.

---

## 2. Ausgangslage: der Finanzfluss-Rechner

### 2.1 Aufbau

- Repository `finanzfluss/calculators`, Version 2.1.1 (Commit `8c3931c` vom 02.12.2026), TypeScript mit Zod-Validierung, Lizenz AGPL-3.0.
- Relevante Module: `av-depot` (Vergleich AVD gegen normales Depot), `av-depot-simulator` (AVD-Detailrechnung), `av-depot-utils` (gemeinsame Eingaben und Steuerhilfen), `income-tax` (ESt 2019–2026 inkl. Soli und Splitting), Lohnsteuer-Programmablaufpläne 2019–2026 (Brutto-Netto), `riester-or-av-depot`.
- Rechenraster: Kalenderjahre ab 2027. Beiträge, Zulagen und Steuererstattung fließen am Jahresende ein.

### 2.2 Rechenlogik in Kurzform

| Baustein | Umsetzung bei FF |
|---|---|
| Grundzulage | 50 % der Beiträge bis 360 € + 25 % von 360 € bis 1.800 € (max. 540 €); 0 € bei weniger als 120 € Beitrag |
| Berufseinsteigerbonus | 200 € im ersten Sparjahr bei Alter < 25 (abschaltbar) |
| Kinderzulage | je Kind min(Beitrag; 300 €), solange Kalenderjahr − Geburtsjahr < 18 |
| Steuerersparnis | ESt(zvE) − ESt(zvE − min(Beitrag; 1.800 €) − Grundzulage − Kinderzulage) − Grundzulage − Kinderzulage, mindestens 0 € (ESt = Grundtarif 2026 + Soli) |
| Verwendung der Steuerersparnis | ins AVD (bis zum Höchstbeitrag), in ein Zweitdepot oder Konsum |
| AVD-Kapital | Rendite minus AVD-Kosten; getrennte Töpfe für gefördertes Kapital und Überzahlung (Beiträge über 1.800 €) |
| Normales Depot | gleicher Eigenbeitrag, gleiche Rendite, **keine Kosten**; VP mit Basiszins (Standard 0 %), TF 30 %, SPB höchstens 1.000 € |
| Auszahlung | gleichbleibende, vorschüssige Jahresrate (Annuität) bis zum Endalter; optional bis 30 % als Einmalbetrag im ersten Jahr |
| Steuer auf AVD-Auszahlung | gefördertes Kapital voll mit dem persönlichen Steuersatz (Differenz-Methode auf das zvE im Ruhestand); Überzahlung nur der Ertragsanteil, halbiert bei ≥ 12 Jahren Laufzeit und Beginn ab 62 |
| Steuer auf ETF-Entnahme | Gewinnanteil × 70 % − SPB; Abgeltungsteuer 26,375 % oder niedrigerer persönlicher Satz (Günstigerprüfung) |

### 2.3 Startwerte der Website – nachgerechnet

**Eingaben:** Alter 35 · Renteneintritt 67 · zvE Ansparphase 50.000 € · zvE Ruhestand 20.000 € · Sparrate 1.800 €/Jahr (150 €/Monat) · Rendite 6 % · AVD-Kosten 0,2 % · SPB 1.000 € · Steuerersparnis ins AVD · Basiszins 0 % · Einmalauszahlung 0 % · Rendite in der Auszahlphase 3 % · Auszahlung bis 85 · keine Kinder

| Ergebnis | Website | eigene Nachrechnung |
|---|---|---|
| AVD-Endkapital mit 67 | 228.547 € | 228.547 € |
| AVD netto pro Monat | 989 € | 989 € |
| ETF-Endkapital mit 67 | 163.602 € | 163.602 € |
| ETF netto pro Monat | 873 € | 872 € (Rundung) |

Die Formeln sind damit vollständig nachvollzogen. Dieser Fall wird der Regressionstest für den Finanzfluss-kompatiblen Modus.

### 2.4 Fest eingebaute Werte

| Konstante im FF-Code | Wert | Bewertung | Neu |
|---|---|---|---|
| `ABGELTUNGSTEUERSATZ` | 26,375 % | ohne KiSt | aus dem KiSt-Satz ableiten: 26,375 % (ohne) · 27,82 % (8 %) · 27,99 % (9 %) |
| `TEILFREISTELLUNG` | 30 % | nur für Aktienfonds richtig | wählbar 30 % / 15 % / 0 % |
| `BASISERTRAG_FACTOR` | 70 % | gesetzlich (§ 18 InvStG) | bleibt, aber in der Rechtsparameter-Datei |
| `AV_SUBSIDIZED_CAP` | 1.800 € | gesetzlich | Rechtsparameter-Datei |
| `AV_CONTRIBUTION_CAP` | 13.680 € | = 2 Verträge × 6.840 € | Zahl der Verträge (1–2) wählbar, 6.840 € je Vertrag |
| `KINDERZULAGE_CAP` | 300 € | gesetzlich | Rechtsparameter-Datei |
| `MIN_OWN_CONTRIBUTION` | 120 € | gesetzlich | Rechtsparameter-Datei |
| `BERUFSEINSTEIGER_BONUS` | 200 € | gesetzlich | Rechtsparameter-Datei; Bedingung aus dem Geburtsdatum |
| `INCOME_TAX_YEAR` | 2026 | Tarif für alle Jahre eingefroren | Tarifjahr wählbar und Fortschreibung (Kap. 6.6) |

### 2.5 Was geändert werden muss und kann

**Muss** = von dir gewünscht oder für korrekte Ergebnisse nötig · **Soll** = deutlich realistischer · **Kann** = späterer Ausbau

| # | Thema | FF heute | Änderung | Prio |
|---|---|---|---|---|
| 1 | Einkommen Ansparphase | ein zvE für alle Jahre | Phasen bzw. Jahreswerte mit jährlicher Steigerung; Eingabe als zvE oder als Bruttogehalt (Schätzung) | Muss |
| 2 | Kinder | Geburtsjahr; Zulage solange Jahr − Geburtsjahr < 18; höchstens 5 Kinder (Website) | Geburtsdatum (auch zukünftig), Kindergeld-Ende je Kind, Zulage für jedes Jahr mit mindestens einem Kindergeldmonat, Zuordnung „ich / anderer Elternteil", beliebig viele Kinder | Muss |
| 3 | Kosten ETF-Sparplan | keine | TER, Ausführungsgebühr (€ und/oder %), Depotgebühr, Spread, Verkaufskosten | Muss |
| 4 | Steuermerkmale | Grundtarif 2026 + Soli | KiSt, Zusammenveranlagung (Splitting), Tarifjahr, Tarif-Fortschreibung | Muss |
| 5 | Kapitalsteuern ETF | TF 30 % fest, SPB ≤ 1.000 €, Basiszins 0 % | TF wählbar, SPB bis 2.000 €, Basiszins je Jahr (Standard: aktueller Wert) | Muss |
| 6 | Einkommen im Ruhestand | ein zvE | Phasen (z. B. vor und nach Beginn der gesetzlichen Rente); Hilfsrechner gesetzliche Rente → zvE | Muss |
| 7 | Profile | – | speichern, laden, exportieren; mehrere Szenarien | Muss |
| 8 | Beiträge | konstant, jährlich am Jahresende | Phasen (z. B. Elternzeit 25 €/Monat), Dynamik, Pausen, monatliche Zahlung | Soll |
| 9 | Berufseinsteigerbonus | fehlt im Sonderausgabenabzug | als Teil der Grundzulage in Abzug und Verrechnung (Gesetz: „erhöht sich die Grundzulage"); kleiner Effekt | Soll |
| 10 | Rendite | eine Rendite für beide, TER darin versteckt | Marktrendite und Produktkosten getrennt; optional eigene Rendite je Produkt; Lebenszyklus | Soll |
| 11 | AVD-Kosten | ein Prozentsatz | Effektivkosten **oder** Einzelkosten (inkl. Abschluss-, Fix- und Wechselkosten) | Soll |
| 12 | Inflation | keine; Tarif nominal eingefroren | Inflation, Tarif-Fortschreibung, Anzeige nominal und real | Soll |
| 13 | Zeitpunkte | Zulage und Erstattung im selben Jahr | Zulage und Erstattung im Folgejahr (einstellbar) | Soll |
| 14 | Auszahlung | konstante Annuität | zusätzlich gesetzlicher Auszahlplan und Leibrente; Restkapital am Ende versteuern | Soll |
| 15 | Auszahlungsbeginn | 65–70 Jahre, ganzzahlig | 62–70 (unter 65 nur, wenn vorher eine gesetzliche Altersleistung beginnt), monatsgenau | Soll |
| 16 | VP in der Auszahlphase | fehlt | berücksichtigen | Soll |
| 17 | Ergebnisse | Endkapital, Monatsbetrag | Jahrestabelle, Förderquote, Rendite auf Eigenbeiträge, Break-even, CSV-Export | Soll |
| 18 | Kranken-/Pflegeversicherung im Alter | fehlt | Status KVdR / freiwillig gesetzlich / privat | Kann |
| 19 | Paar-Modus | – | zwei Verträge, mittelbare Zulage, beste Kinderzulage-Zuordnung | Kann |
| 20 | Unsicherheit | eine feste Rendite | Szenarien, Monte-Carlo-Simulation | Kann |
| 21 | Erbfall | – | Tod in Anspar- oder Auszahlphase: Rückforderung der Förderung gegen ETF-Erbe | Kann |
| 22 | ETF-Steueroptimierung | – | jährliche Gewinnmitnahme zur Nutzung des SPB, FIFO-Verkauf | Kann |
| 23 | Förderkurve | – | Förderung je Euro Beitrag mit den Sprungstellen 120 €, 300 €, 360 € und 1.800 € | Kann |

---

## 3. Rechtlicher Rahmen

Stand 15.12.2026. Neue Regeln gelten für Verträge ab dem 01.01.2027; einige Änderungen erst ab 01.01.2028.

### 3.1 Förderung (EStG in der Fassung ab 2027)

| Regel | Inhalt | Fundstelle |
|---|---|---|
| Grundzulage | 50 % der Beiträge bis 360 € + 25 % der Beiträge von 360,01 € bis 1.800 € → höchstens 540 € | § 84 S. 1 EStG |
| Berufseinsteigerbonus | Grundzulage erhöht sich einmalig um 200 €, wenn zu Beginn des Beitragsjahres das 25. Lebensjahr noch nicht vollendet ist | § 84 S. 2 EStG |
| Kinderzulage | je Kind, für das dem Zulageberechtigten Kindergeld festgesetzt wird: 100 % der Beiträge, höchstens 300 € pro Kind | § 85 Abs. 1 EStG |
| Mindestens ein Monat genügt | Kinderzulage gibt es, wenn für mindestens einen Monat des Beitragsjahres Kindergeld festgesetzt ist. Mehrere Berechtigte im selben Jahr: 2027 zählt der erste, ab 2028 der letzte Anspruchszeitraum | § 85 Abs. 1 EStG; DRV-Studientext |
| Zuordnung unter Eltern | 2027: bei verheirateten Eltern verschiedenen Geschlechts grundsätzlich die Mutter, auf gemeinsamen Antrag der Vater. Ab 2028: der Elternteil, dem Kindergeld festgesetzt ist; übertragbar auf den anderen Elternteil (für vergangene Jahre nicht widerrufbar) | § 85 Abs. 2 EStG |
| Mindesteigenbeitrag | 120 € pro Jahr; darunter keine Grund- und keine Kinderzulage (keine anteilige Kürzung) | § 86 EStG |
| Mittelbar Berechtigte | Ehegatte ohne eigene Förderberechtigung: Grundzulage höchstens 175 €, berechnet auf die geförderten Beiträge des berechtigten Ehegatten; eigener Beitrag mindestens 120 € | § 79 S. 2, § 84 EStG |
| Sonderausgabenabzug | Beiträge bis 1.800 € **zuzüglich** der Zulage; ein Steuervorteil entsteht nur, soweit er die Zulage übersteigt (Günstigerprüfung) | § 10a Abs. 1, 2 EStG |
| Förderberechtigte | u. a. Pflichtversicherte der gesetzlichen Rentenversicherung und Besoldungsempfänger; neu: Selbstständige (Einkünfte nach § 15 oder § 18 Abs. 1 Nr. 1–3) unter 67 mit Steuererklärung sowie angestellte Pflichtmitglieder berufsständischer Versorgungswerke (mit Einwilligung) | § 10a Abs. 1 EStG |
| Anzahl Verträge | Beiträge zu einem dritten ab 2027 abgeschlossenen Altersvorsorgevertrag werden nicht gefördert | § 82 Abs. 5 EStG |

### 3.2 Vertrag und Auszahlung (AltZertG)

| Regel | Inhalt | Fundstelle |
|---|---|---|
| Einzahlungsgrenze | höchstens 6.840 € pro Jahr und Vertrag; Zulagen, Erträge und Übertragungen zählen nicht mit | § 1 Abs. 1 Nr. 5 |
| Beginn der Auszahlung | nicht vor Vollendung des 65. Lebensjahres – außer eine Leistung aus einem gesetzlichen Alterssicherungssystem beginnt früher – und nicht erstmals nach Vollendung des 70.; ohne Vereinbarung ab 65 | § 1 Abs. 1 Nr. 2 a, § 7b Abs. 1 |
| Lebenslange Leistung | Leibrente, die gleich bleibt oder steigt; oder 80 % Leibrente + 20 % variabel angelegt; Rentengarantiezeit von 10 oder 20 Jahren möglich | § 1 Abs. 1 Nr. 2 b, Nr. 4 a |
| Auszahlplan | Laufzeit mindestens bis Vollendung des 85. Lebensjahres; Monatsrate = **mindestens 80 %** des verbleibenden Kapitals ÷ Restmonate, neu festgelegt zu Beginn und danach in gleichen Abständen von **bis zu drei Jahren**; Restkapital wird mit der letzten Zahlung ausgezahlt | § 1 Abs. 1 Nr. 4 b |
| Weitere Optionen | bis zu 12 Monatsraten zusammenfassen; Kleinbetragsrente abfinden; **bis 30 %** des Kapitals zu Beginn außerhalb der Monatsraten auszahlen; Zinsen und Erträge der Auszahlphase gesondert auszahlen | § 1 Abs. 1 Nr. 4 |
| Abschluss- und Vertriebskosten | gleichmäßig über die vereinbarte Ansparphase verteilt, soweit nicht als Prozentsatz der Beiträge (inkl. Zulagen) erhoben | § 1 Abs. 1 Nr. 8 |
| Ruhen und Wechsel | Vertrag ruhen lassen; Kündigung zur Übertragung mit drei Monaten Frist zum Quartalsende. Alter Anbieter: in den ersten fünf Jahren nach Abschluss höchstens 150 €, danach kostenlos. Neuer Anbieter: einmalig höchstens 150 € Verwaltungspauschale, keine Abschlusskosten auf übertragenes gefördertes Kapital | § 1 Abs. 1 Nr. 10 und Sätze danach |
| Standarddepot | zwei OGAW-Fonds (risikoärmer/risikoreicher); ab fünf Jahre vor Auszahlungsbeginn höchstens 50 %, ab zwei Jahre davor höchstens 30 % im risikoreicheren Fonds (abweichend auf Verlangen); **Effektivkosten höchstens 1,0 %** | § 1 Abs. 1c, § 2a AltZertG |

### 3.3 Besteuerung

| Regel | Inhalt | Fundstelle |
|---|---|---|
| AVD-Auszahlung aus geförderten Beiträgen | voll steuerpflichtig mit dem persönlichen Steuersatz | § 22 Nr. 5 S. 1 EStG |
| AVD-Auszahlung aus ungeförderten Beiträgen | nur der Unterschied zwischen Auszahlung und Beiträgen; zur Hälfte bei mindestens 12 Jahren Laufzeit und Auszahlung nach dem 62. Lebensjahr | § 22 Nr. 5 S. 2 c, § 20 Abs. 1 Nr. 6 S. 2 EStG |
| Schädliche Verwendung | Rückzahlung von Zulagen und Steuervorteilen; Ausnahme im Todesfall: Übertragung auf einen Vertrag des Ehegatten | § 93 EStG |
| Normales Depot | Abgeltungsteuer 25 % + Soli (+ KiSt); TF Aktienfonds 30 %, Mischfonds 15 %; SPB 1.000 €/2.000 €; Günstigerprüfung auf Antrag | § 20, § 32d EStG; § 20 InvStG |
| Vorabpauschale | Wert zu Jahresbeginn × Basiszins × 70 %, höchstens der Wertzuwachs; Basiszins 2026: **3,20 %** | § 18 InvStG; BMF-Schreiben Jan. 2026 |
| Gesetzliche Rente | steuerpflichtiger Anteil nach Rentenbeginn: 82,5 % (2023), +0,5 %-Punkte je Jahr, 100 % ab 2058 | § 22 Nr. 1 S. 3 a aa EStG |
| Bestandsverträge (Riester) | alte Regeln bis zum Auszahlungsbeginn | § 52 Abs. 50a EStG |

### 3.4 Kindergeld (bestimmt die Kinderzulage)

- Anspruch monatlich: ab dem Geburtsmonat bis zum Ende des Monats, in dem die Voraussetzungen wegfallen (§ 66 Abs. 2 EStG).
- Ohne Bedingungen für jeden Monat, zu dessen Beginn das Kind das 18. Lebensjahr noch nicht vollendet hat (§ 32 Abs. 3 EStG).
- Bis 25 bei Schul-/Berufsausbildung oder Studium, Übergangszeit bis vier Monate, Freiwilligendienst; nach einer ersten Ausbildung nur ohne Erwerbstätigkeit über 20 Wochenstunden (§ 32 Abs. 4 EStG).
- Bis 21 bei Arbeitslosigkeit; ohne Altersgrenze bei Behinderung, die vor dem 25. Lebensjahr eingetreten ist.

### 3.5 Offene Punkte (beobachten)

1. **BMF-Anwendungsschreiben zum AVD:** Details zu Zulagezeitpunkt, Kinderzulage-Zuordnung, Erbfall.
2. **Einkommensteuertarif 2027/2028** (Einkommensteuerreformgesetz 2027, Bundesrat am 18.12.2026): bis zur Verkündung Tarif 2026 plus Fortschreibung.
3. **Kranken- und Pflegeversicherung:** In der KVdR pflichtversicherte Rentner zahlen auf AVD-Auszahlungen nach Ratgebern keine Beiträge (wie bei Riester); für freiwillig gesetzlich Versicherte sind sie beitragspflichtig. Eine amtliche Bestätigung fehlt.
4. **KiSt und Soli bei der Günstigerprüfung:** Ob der Sonderausgabenabzug bei den Zuschlagsteuern immer oder nur nach erfolgreicher Günstigerprüfung wirkt, ist nicht geklärt (§ 51a Abs. 2 EStG). Annahme: Zuschlagsteuern folgen der ESt.
5. **Tarifermäßigung:** Für Teilkapitalauszahlung und Restkapital am Ende wird – wie bei FF – keine Fünftelregelung angesetzt; prüfen.
6. **Produktkosten:** Angebote der Anbieter ab 2027; Kosten des öffentlichen Standarddepots (Rechtsverordnung nach § 1 Abs. 1e AltZertG).

---

## 4. Parameterkatalog

### 4.1 Drei Arten von Werten

| Art | Beispiele | Wer ändert sie? |
|---|---|---|
| **Rechtsparameter** | Zulagen, Höchstbeträge, Steuertarif, SPB, Basiszins, TF-Sätze | Wartung des Projekts; versioniert mit Gültigkeit und Quelle. Nutzer nur im Expertenmodus („Was wäre, wenn …") |
| **Annahmen** | Rendite, Inflation, Kosten, Tarif-Fortschreibung | Nutzer; mit begründeten Standardwerten |
| **Persönliche Angaben** | Geburtsdatum, Einkommen, Kinder, Kirchensteuer | Nutzer; Teil des Profils |

In den folgenden Tabellen steht „FF" für das heutige Verhalten von Finanzfluss.

### 4.2 A – Person und Zeitrahmen

| Parameter | Standard | Bereich / Optionen | FF | Prio |
|---|---|---|---|---|
| Geburtsdatum | – | Datum | Alter 18–67 (ganze Jahre) | Soll |
| Vertragsbeginn | 01/2027 | ab 01/2027, monatsgenau | Startjahr ≥ 2027 | Soll |
| Beginn der Auszahlung | mit 67 | 62–70; unter 65 nur mit „gesetzliche Altersleistung beginnt früher" (z. B. vorgezogene Altersrente ab 63, bei Schwerbehinderung ab 62) | 65–70 | Soll |
| Ende des Auszahlplans | 85 | 85–100 | 85–120 | – |
| Anzahl AV-Verträge | 1 | 1–2 (Einzahlung je 6.840 €, Förderung insgesamt auf 1.800 €) | implizit 2 | Soll |
| Förderstatus je Phase | unmittelbar berechtigt | unmittelbar / mittelbar (über Ehegatten) / nicht förderberechtigt (Beiträge ungefördert) | immer berechtigt | Soll |

### 4.3 B – Einkommen und Steuern in der Ansparphase

| Parameter | Standard | Bereich / Optionen | FF | Prio |
|---|---|---|---|---|
| Eingabeart | zvE | zvE direkt (aus dem Steuerbescheid) oder Bruttogehalt mit Schätzung des zvE | zvE | Soll |
| Einkommensphasen | eine Phase | beliebig viele: „ab MM/JJJJ: Betrag" | ein konstanter Wert | **Muss** |
| Jährliche Steigerung | = Inflation | 0–10 % je Phase | – | **Muss** |
| Veranlagung | einzeln | einzeln / zusammen (Splitting; dann gemeinsames zvE eingeben) | einzeln | **Muss** |
| Kirchensteuer | keine | 0 % / 8 % / 9 % | keine | **Muss** |
| Tarifjahr | neuestes verkündetes (derzeit 2026) | jedes hinterlegte Jahr | 2026 fest | **Muss** |
| Tarif-Fortschreibung | mit Inflation | eingefroren (wie FF) / mit Inflation / eigener Prozentsatz | eingefroren | Soll |
| Steuererstattung kommt | im Folgejahr | im selben Jahr (FF) / Folgejahr | selbes Jahr | Soll |
| Verwendung der Steuerersparnis | ins AVD bis zur Grenze | AVD / ETF-Zweitdepot / Konsum | gleich | – |

Beispiel für Phasen: 2027–2029 zvE 42.000 €; 2030–2031 Elternzeit zvE 12.000 €; ab 2032 zvE 48.000 € mit 2,5 % Steigerung.

### 4.4 C – Einkommen im Ruhestand

| Parameter | Standard | Bereich / Optionen | FF | Prio |
|---|---|---|---|---|
| zvE im Ruhestand | 20.000 € in heutiger Kaufkraft | Phasen, z. B. 63–66 ohne und ab 67 mit gesetzlicher Rente | 20.000 € konstant | **Muss** |
| Hilfsrechner zvE | aus | gesetzliche Rente lt. Renteninformation, Rentenbeginn → Besteuerungsanteil; Betriebsrente, Mieten, Sonstiges | – | Soll |
| Veranlagung und KiSt im Ruhestand | wie Ansparphase | getrennt einstellbar | – | **Muss** |
| Kranken-/Pflegeversicherung | KVdR, beitragsfrei angenommen | KVdR / freiwillig gesetzlich (Beitragssatz in %) / privat | – | Kann |

### 4.5 D – Beiträge zum AVD

| Parameter | Standard | Bereich / Optionen | FF | Prio |
|---|---|---|---|---|
| Beitrag | 150 €/Monat | 0–570 €/Monat je Vertrag (6.840 €/Jahr) | 120–13.680 €/Jahr, konstant | Soll |
| Beitragsphasen | eine Phase | z. B. Elternzeit 25 €/Monat, Pause, Sonderzahlung | – | Soll |
| Dynamik | 0 % | 0–10 % pro Jahr oder „wie Gehalt" | – | Kann |
| Zahlweise | monatlich | monatlich / jährlich zum Jahresende (wie FF) | jährlich am Jahresende | Soll |
| Startkapital | 0 € | z. B. Übertragung aus einem anderen Vertrag | vorhanden | – |
| Berufseinsteigerbonus | automatisch aus dem Geburtsdatum | an / aus | Schalter | – |
| Spar-Hinweise | an | z. B. „mit 25 €/Monat erhältst du die volle Kinderzulage" | – | Kann |

### 4.6 E – Kinder (Liste, beliebig viele)

| Feld | Standard | Optionen | FF | Prio |
|---|---|---|---|---|
| Bezeichnung | „Kind 1" | freier Text (bleibt lokal) | – | – |
| Geburtsdatum | – | vergangen oder zukünftig („geplant"); für geplante Kinder genügt Monat/Jahr | nur Geburtsjahr | **Muss** |
| Kindergeld bis | globaler Standard (18) | 18 / 21 / 25 / eigenes Alter / Datum / unbegrenzt (Behinderung) | fest unter 18 | **Muss** |
| Lücken | keine | Zeiträume ohne Kindergeld (z. B. lange Pause zwischen Schule und Studium) | – | Kann |
| Kinderzulage erhält | ich | ich / anderer Elternteil / Wechsel ab Jahr | immer ich | **Muss** |

Globaler Standard im Profil: „Kindergeld in der Regel bis 18" oder „bis 25 (Ausbildung/Studium)"; jedes Kind kann abweichen. Hinweis im Formular: Für 2027 gilt bei verheirateten Eltern grundsätzlich die Mutter, ab 2028 der Kindergeldberechtigte; eine Übertragung ist möglich.

### 4.7 F – Rendite und Anlage

| Parameter | Standard | Bereich / Optionen | FF | Prio |
|---|---|---|---|---|
| Marktrendite vor Fondskosten | 6,2 % p. a. | −5 bis 15 % | 6 % (nach TER) | Soll |
| Rendite in der Auszahlphase | 3,2 % p. a. | separat | 3 % (nach TER) | – |
| Eigene Rendite je Produkt | gleich | AVD und ETF getrennt (z. B. andere Fonds) | eine Rendite | Soll |
| Lebenszyklus im AVD | aus | an: risikoarme Rendite (z. B. 2 %), Aktienanteil nach Standarddepot-Regel (50 % ab 5 Jahren, 30 % ab 2 Jahren vor Beginn) | – | Kann |
| Inflation | 2,0 % p. a. | 0–6 % | – | Soll |
| Szenarien | aus | pessimistisch / mittel / optimistisch; Monte-Carlo mit Volatilität | – | Kann |

Mit 6,2 % Marktrendite und 0,2 % TER ergeben sich genau die 6 % von FF. Die Standards bleiben so vergleichbar, die Kosten werden aber sichtbar.

### 4.8 G – Kosten

**AVD** (wahlweise eine Gesamtzahl oder Einzelkosten)

| Parameter | Standard | Bereich / Optionen | FF | Prio |
|---|---|---|---|---|
| Kostenmodus | Effektivkosten | Effektivkosten (eine Zahl für alle Kosten inkl. Fonds, wie im Produktinformationsblatt) / Einzelkosten | ein Prozentsatz zusätzlich zur TER | Soll |
| Effektivkosten | 0,4 % p. a. (= 0,2 % TER + 0,2 % AVD-Kosten, entspricht FF) | 0–2 % | 0,2 % + TER in der Rendite | – |
| *Einzelkosten:* Fonds-TER | 0,2 % p. a. | 0–2 % | in der Rendite | Soll |
| *Einzelkosten:* Depot-/Plattformgebühr | 0,2 % p. a. | 0–2 % | 0,2 % | Soll |
| Fixgebühr | 0 €/Jahr | €/Jahr | – | Soll |
| Ausgabeaufschlag | 0 % | % je Einzahlung | – | Kann |
| Abschluss-/Vertriebskosten | 0 € | € gesamt (gleichmäßig auf die Ansparphase verteilt) oder % der Beiträge inkl. Zulagen | – | Soll |
| Kosten in der Auszahlphase | wie Ansparphase | % p. a., € je Auszahlung | wie Ansparphase | Kann |
| Anbieterwechsel | keiner | Zeitpunkt, neue Kostensätze; Wechselkosten (alter Anbieter bis 150 € in den ersten 5 Jahren, neuer Anbieter bis 150 €) | – | Kann |

**ETF-Sparplan**

| Parameter | Standard | Bereich / Optionen | FF | Prio |
|---|---|---|---|---|
| TER | 0,2 % p. a. | 0–1,5 % | in der Rendite | **Muss** |
| Ausführungsgebühr Sparplan | 0 € | € je Ausführung und/oder % der Rate, mit Mindest-/Höchstbetrag | – | **Muss** |
| Ausführungsrhythmus | monatlich | monatlich / zweimonatlich / vierteljährlich | – | Kann |
| Depotgebühr | 0 €/Jahr | €/Jahr oder % p. a. | – | **Muss** |
| Spread | 0 % | % je Kauf und Verkauf | – | Kann |
| Verkaufskosten (Auszahlphase) | 0 € | € je Verkauf und/oder % | – | Soll |
| Entnahmerhythmus | monatlich | monatlich / vierteljährlich / jährlich (wichtig bei Fixkosten) | – | Kann |

### 4.9 H – Kapitalsteuern im ETF-Depot

| Parameter | Standard | Bereich / Optionen | FF | Prio |
|---|---|---|---|---|
| Abgeltungsteuersatz | aus dem KiSt-Satz | 26,375 % / 27,82 % / 27,99 % | 26,375 % fest | **Muss** |
| Teilfreistellung | 30 % (Aktienfonds) | 30 % / 15 % / 0 % | 30 % fest | **Muss** |
| Basiszins | 3,20 % (Wert 2026) | je Jahr; für die Zukunft letzter Wert oder eigener Wert | 0 % | **Muss** |
| SPB für dieses Depot | 1.000 € | 0–2.000 € (Teil kann für andere Anlagen verbraucht sein) | 0–1.000 € | **Muss** |
| Günstigerprüfung | an | an / aus | an | – |
| Fonds-Art | thesaurierend | thesaurierend / ausschüttend (mit Ausschüttungsquote) | thesaurierend | Kann |
| Verkaufsreihenfolge | FIFO | – (gesetzlich) | Gewinnanteil-Näherung | Kann |
| VP in der Auszahlphase | an | – | fehlt | Soll |
| Gewinnmitnahme zur SPB-Nutzung | aus | an / aus | – | Kann |

### 4.10 I – Auszahlphase

| Parameter | Standard | Bereich / Optionen | FF | Prio |
|---|---|---|---|---|
| Teilkapital zu Beginn | 0 % | 0–30 % | 0–30 % | – |
| Auszahlungsform AVD | konstante Rate (vgl. Kap. 13) | konstante Rate (wie FF) / gesetzlicher Auszahlplan / Leibrente / 80 % Leibrente + 20 % variabel | konstante Rate | Soll |
| Gesetzlicher Auszahlplan: Quote | 100 % | 80–100 % des Restkapitals ÷ Restmonate | – | Soll |
| Gesetzlicher Auszahlplan: Neufestsetzung | jährlich | alle 1, 2 oder 3 Jahre | – | Soll |
| Erträge gesondert auszahlen | nein | ja / nein | – | Soll |
| Leibrente: Rentenfaktor | – | € Monatsrente je 10.000 € Kapital (aus dem Angebot) | – | Kann |
| Leibrente: Rentengarantiezeit | keine | 0 / 10 / 20 Jahre (wichtig für den Erbfall) | – | Kann |
| Lebenserwartung | 90 Jahre | frei (für Leibrente und Gesamtsummen) | – | Kann |
| Restkapital am Ende | mit der letzten Zahlung ausgezahlt und versteuert | – | – | Soll |
| ETF-Entnahme | gleiche Logik wie AVD | konstante Rate / gleiche Logik wie AVD / fester Betrag / nur Erträge | konstante Rate | Soll |

### 4.11 J – Darstellung

| Parameter | Standard | Optionen | Prio |
|---|---|---|---|
| Werte anzeigen | real und nominal | nur real / nur nominal / beides | Soll |
| Detailtiefe | einfach | einfach (nur wichtigste Felder) / Experte (alle Felder) | Soll |
| FF-kompatibler Modus | aus | an: alle Abweichungen von FF abgeschaltet | **Muss** |
| Export | – | CSV (Jahrestabelle), JSON (Profil), Druckansicht | Soll |

---

## 5. Zeitachse und Rechenablauf

### 5.1 Raster

- **Kapitalentwicklung monatlich** (Beiträge, Sparplan-Ausführungen, Kindergeldmonate, Auszahlungen).
- **Steuern jährlich** (Günstigerprüfung, VP, Einkommensteuer auf Auszahlungen).
- **Jahresmodus** für den FF-kompatiblen Modus: Zahlungen am Jahresende, Zulage und Erstattung sofort.

### 5.2 Ablauf je Jahr in der Ansparphase

1. **Lage bestimmen:** Förderstatus, zvE, Beitrag, Veranlagung und KiSt des Jahres aus den Phasen.
2. **Zulagen:** Grundzulage, Bonus (wenn zu Jahresbeginn jünger als 25 und noch nicht erhalten), Kinderzulage für jedes mir zugeordnete Kind mit mindestens einem Kindergeldmonat. Alles 0 €, wenn der Beitrag unter 120 € liegt oder keine Förderberechtigung besteht.
3. **Günstigerprüfung:** Abzug = min(Beitrag; 1.800 €) + Zulagen (inkl. Bonus). Steuerersparnis = Steuer(zvE) − Steuer(zvE − Abzug) − Zulagen, mindestens 0 €. Steuer = ESt + Soli + KiSt nach Tarif und Veranlagung des Jahres.
4. **Gutschriften:** Zulagen und Steuerersparnis gehen standardmäßig im Folgejahr ein.
5. **Verwendung der Steuerersparnis:** AVD bis zur Einzahlungsgrenze, ETF-Zweitdepot oder Konsum.
6. **AVD fortschreiben:** zwei Töpfe (gefördert / ungefördert), Rendite nach Kosten, Fix- und Abschlusskosten.
7. **ETF fortschreiben:** gleicher Eigenbeitrag abzüglich Ausführungskosten, Rendite nach TER, Depotgebühr, VP mit Basiszins des Jahres, Steuer darauf nach SPB und Günstigerprüfung (aus dem Depot bezahlt).

### 5.3 Ablauf je Jahr in der Auszahlphase

1. Rate je Produkt nach dem gewählten Modell (Kap. 4.10), im ersten Jahr plus Teilkapital.
2. **AVD-Steuer:** Steuer(zvE Ruhestand + steuerpflichtiger Teil) − Steuer(zvE Ruhestand); steuerpflichtig sind der geförderte Anteil voll und beim ungeförderten Anteil der Ertrag (ggf. zur Hälfte).
3. **ETF-Steuer:** verkaufte Anteile nach FIFO, Gewinn × (1 − TF) − verbleibender SPB, Abgeltungsteuer oder persönlicher Satz; dazu die VP auf den Restbestand.
4. Optional: KV/PV-Beiträge, Netto-Werte in heutiger Kaufkraft.

### 5.4 Kinderzulage über die Zeit

**Regel:** Kinderzulage für jedes Kalenderjahr, in dem für mindestens einen Monat Kindergeld festgesetzt ist. Kindergeld gibt es ab dem Geburtsmonat bis einschließlich des Monats des 18. Geburtstags (bzw. des 25. bei Ausbildung). Ausnahme: Bei Geburt an einem Monatsersten ist das Lebensjahr schon am Vortag vollendet, dann endet der Anspruch im Vormonat – bei Geburt am 1. Januar entfällt dadurch das letzte Kalenderjahr.

**Beispiel:** Kind geboren am 15.11.2027, jedes Jahr mindestens 300 € Beitrag:

| Regel | Jahre mit Kinderzulage | Anzahl | Summe (Nennwert) |
|---|---|---|---|
| FF (Kalenderjahr − Geburtsjahr < 18) | 2027–2044 | 18 | 5.400 € |
| Kindergeld bis 18 (Gesetz) | 2027–2045 | 19 | 5.700 € |
| Kindergeld bis 25 (Ausbildung/Studium) | 2027–2052 | 26 | 7.800 € |

**Wichtig – Kinderzulage und Steuerersparnis hängen zusammen:** Die Kinderzulage zählt in der Günstigerprüfung mit. Bei mittlerem und höherem Einkommen ersetzt sie deshalb teilweise die Steuerersparnis. Beispiel zvE 50.000 €, Beitrag 1.800 €: ohne Kinder 540 € Zulage + 272 € Steuerersparnis = 812 €; mit zwei Kindern 1.140 € Zulage + 0 € = 1.140 €. Die 600 € Kinderzulage bringen hier also netto nur 328 € mehr. Der Rechner soll das sichtbar erklären.

### 5.5 Förderung je Beitragshöhe

Gesamtförderung (Zulagen + Steuerersparnis) pro Jahr bei zvE 50.000 €, Einzelveranlagung, ohne KiSt, Tarif 2026:

| Eigenbeitrag pro Jahr | ohne Kinder | 1 Kind | 2 Kinder |
|---|---|---|---|
| 100 € | 0 € (0 %) | 0 € (0 %) | 0 € (0 %) |
| 120 € | 63 € (52 %) | 180 € (150 %) | 300 € (250 %) |
| 300 € | 158 € (53 %) | 450 € (150 %) | 750 € (250 %) |
| 360 € | 189 € (52 %) | 480 € (133 %) | 780 € (217 %) |
| 1.200 € | 554 € (46 %) | 690 € (58 %) | 990 € (82 %) |
| 1.800 € | 812 € (45 %) | 915 € (51 %) | 1.140 € (63 %) |
| 6.840 € | 812 € (12 %) | 915 € (13 %) | 1.140 € (17 %) |

Zum Vergleich bei 1.800 € ohne Kinder: zvE 30.000 € → 651 € (36 %), zvE 80.000 € → 1.100 € (61 %).

**Folgerungen für den Rechner:**

- Unter 120 € gibt es nichts – Warnhinweis.
- Bis 300 € (25 €/Monat) ist die Förderquote mit Kindern am höchsten – Hinweis „volle Kinderzulage ab 25 €/Monat".
- Über 1.800 € gibt es keine Förderung mehr. Diese Beiträge wachsen aber ohne VP; im Alter wird nur ihr Ertrag besteuert – bei mindestens 12 Jahren Laufzeit und Auszahlung ab 62 nur zur Hälfte, mit dem persönlichen Steuersatz. Ob das besser ist als ein ETF, hängt von den AVD-Kosten und vom Steuersatz im Alter ab. Der Rechner weist den ungeförderten Teil getrennt aus.

---

## 6. Steuerlogik

### 6.1 Ansparphase AVD

- Günstigerprüfung wie in Kap. 5.2, Schritt 3. Der Bonus zählt als Teil der Grundzulage. FF lässt ihn dort weg und überschätzt dadurch im Bonusjahr die Steuerersparnis um bis zu 200 € × (1 − Grenzsteuersatz).
- **Splitting:** Bei Zusammenveranlagung wird mit dem gemeinsamen zvE und dem Splittingtarif gerechnet. In Phase 1 gilt der Abzug nur für den eigenen Vertrag. Die genaue Günstigerprüfung für Ehegatten mit zwei Verträgen (§ 10a Abs. 3 EStG) wird in Phase 2 geklärt.
- **KiSt/Soli:** werden mit der ESt berechnet (Annahme, siehe Kap. 3.5 Nr. 4). Soli fällt erst oberhalb der Freigrenze an (2026: 20.350 € ESt bei Einzelveranlagung).
- **Mittelbare Berechtigung** (Phase 2): Grundzulage höchstens 175 €, berechnet auf die Beiträge des Partners, kein eigener Sonderausgabenabzug.

### 6.2 Ansparphase ETF

- **Vorabpauschale:** min(Wert zu Jahresbeginn × Basiszins × 70 %; Wertzuwachs des Jahres + Ausschüttungen) − Ausschüttungen. Für im Jahr gekaufte Anteile mindert sich der Betrag um 1/12 je vollem Monat vor dem Kauf. Sie gilt am ersten Werktag des Folgejahres als zugeflossen.
- **Steuer:** VP × (1 − TF) − verfügbarer SPB, darauf Abgeltungsteuer (+ Soli, KiSt) oder – wenn günstiger – der persönliche Steuersatz.
- Die versteuerten VP erhöhen die Anschaffungskosten und mindern später den Veräußerungsgewinn.
- Ein Basiszins von 0 % (FF-Standard) unterschlägt diesen Effekt. Er benachteiligt das ETF-Depot sogar, weil der SPB während der Ansparphase ungenutzt bleibt (Kap. 12: +30 €/Monat für den ETF bei 3,20 %).

### 6.3 Auszahlphase AVD

- Steuer = Steuer(zvE Ruhestand + steuerpflichtiger Teil) − Steuer(zvE Ruhestand) – also mit dem persönlichen Grenzsteuersatz.
- Gefördertes Kapital (Beiträge bis 1.800 €, Zulagen und Erträge darauf): voll steuerpflichtig.
- Ungefördertes Kapital (Überzahlung, reinvestierte Steuerersparnis über 1.800 €): nur der Ertragsanteil; zur Hälfte, wenn der Vertrag mindestens 12 Jahre lief und die Auszahlung nach dem 62. Lebensjahr erfolgt.
- **Progression:** Teilkapital (bis 30 %) im ersten Jahr und Restkapital am Ende des Auszahlplans werden zusammen mit den übrigen Einkünften des Jahres besteuert. Der Rechner zeigt das in der Jahrestabelle.

### 6.4 Auszahlphase ETF

- Verkauf nach FIFO: Gewinn = Verkaufserlös − Anschaffungskosten der ältesten Anteile − bereits versteuerte VP − Verkaufskosten.
- Steuerpflichtig: Gewinn × (1 − TF) − verbleibender SPB; Günstigerprüfung mit dem zvE im Ruhestand.
- Auf den Restbestand fällt weiter jährlich VP an.

### 6.5 Einkommen im Ruhestand (Hilfsrechner)

- **Eingabe:** voraussichtliche gesetzliche Rente lt. Renteninformation (heutige Kaufkraft), Rentenbeginn, weitere Einkünfte.
- **Besteuerungsanteil** nach Jahr des Rentenbeginns (82,5 % für 2023, +0,5 %-Punkte je Jahr, 100 % ab 2058). Der steuerfreie Teil bleibt als fester Eurobetrag stehen; spätere Rentenerhöhungen sind voll steuerpflichtig.
- **Abzüge:** Pauschbeträge und Beiträge zur Kranken- und Pflegeversicherung der Rentner.
- Ergebnis ist ein **geschätztes zvE** je Ruhestandsphase. Es lässt sich jederzeit überschreiben.

### 6.6 Inflation, Tarif und Festbeträge

FF mischt nominale Renditen mit einem eingefrorenen Tarif 2026 und einem konstanten zvE. Für ein konsistentes Modell wird so gerechnet:

1. **Eingaben in heutiger Kaufkraft** (Einkommen, zvE im Ruhestand), Rechnung nominal.
2. **Tarif-Eckwerte** (Grundfreibetrag, Tarifzonen, Soli-Freigrenze) werden mit der Inflation fortgeschrieben – oder wahlweise eingefroren wie bei FF.
3. **Gesetzliche Festbeträge bleiben nominal** (1.800 €, 540 €, 300 €, 120 €, 6.840 €, SPB). Sie verlieren über die Jahre real an Wert. Ein Schalter „Förderbeträge anpassen um x % p. a." erlaubt Was-wäre-wenn-Rechnungen.
4. **Ergebnisse** nominal und in heutiger Kaufkraft.

Nachrechnung (Kap. 12, S8): Mit 2 % Inflation und fortgeschriebenem Tarif bleibt der Abstand AVD zu ETF fast gleich (1.005 € zu 874 € statt 989 € zu 872 €). In heutiger Kaufkraft sind das aber nur 523 € bzw. 455 €. Die Inflation ändert also weniger die Reihenfolge als die Einordnung der Beträge.

### 6.7 Kranken- und Pflegeversicherung im Alter (optional)

| Status im Ruhestand | AVD-Auszahlung | ETF-Entnahme |
|---|---|---|
| KVdR (pflichtversichert) | nach Ratgebern beitragsfrei (wie Riester) – Annahme | beitragsfrei |
| freiwillig gesetzlich | beitragspflichtig (ganze Auszahlung) | Kapitalerträge beitragspflichtig |
| privat | keine einkommensabhängigen Beiträge | keine |

Beitragssätze und Beitragsbemessungsgrenze kommen aus der Rechtsparameter-Datei. Wegen der offenen Rechtslage zeigt der Rechner dazu einen Hinweis.

---

## 7. Kostenmodell

**AVD**

- Laufende Kosten (TER + Plattform/Depot in % p. a.) mindern die Rendite monatlich anteilig.
- Fixgebühren in € werden dem Kapital belastet.
- Ausgabeaufschlag bzw. prozentuale Abschluss-/Vertriebskosten mindern jede Einzahlung (inkl. Zulagen).
- Abschlusskosten als Eurobetrag werden gleichmäßig auf die Monate der vereinbarten Ansparphase verteilt (so verlangt es das AltZertG).
- Ein Anbieterwechsel wird als Ereignis mit Kosten und neuen Kostensätzen ab dem Wechseldatum modelliert.
- Alternativ „Effektivkosten": eine Zahl, die alle Kosten als Renditeminderung zusammenfasst (so steht sie im Produktinformationsblatt).

**ETF-Sparplan**

- TER mindert die Rendite.
- Ausführungsgebühr je Sparplan-Ausführung: fester Betrag, Prozentsatz oder beides, mit Mindest-/Höchstbetrag. Der investierte Betrag sinkt entsprechend.
- Depotgebühr pro Jahr aus dem Depot.
- Spread als Prozentsatz bei Kauf und Verkauf.
- Verkaufskosten in der Auszahlphase mindern Erlös und Gewinn.

**Ausweis:** Summe aller Kosten in € je Produkt und als Anteil am Endkapital („Kostenquote"); Kosten getrennt nach Anspar- und Auszahlphase.

**Größenordnung** (Kap. 12): 0,8 %-Punkte mehr AVD-Kosten kosten 183 € Monatsrente; schon der Kostendeckel des Standarddepots (1,0 % inkl. Fondskosten) kostet 141 €. 1,5 % Ausführungsgebühr je Sparrate kostet den ETF 11 €, 0,2 %-Punkte TER kosten ihn 41 €.

---

## 8. Ergebnisse und Darstellung

### 8.1 Kennzahlen (für AVD und ETF nebeneinander)

- Endkapital zu Auszahlungsbeginn (nominal und real)
- Netto-Auszahlung pro Monat: erstes Jahr, Durchschnitt, Verlauf
- Summe der Eigenbeiträge, Zulagen (Grund-, Kinder-, Bonus) und Steuerersparnis
- Steuern und Kosten in Anspar- und Auszahlphase
- **Förderquote:** (Zulagen + Steuerersparnis) ÷ Eigenbeiträge
- **Rendite auf das eigene Geld:** interner Zinsfuß aus Eigenbeiträgen und Netto-Auszahlungen
- **Summe bzw. Barwert aller Netto-Auszahlungen** – wichtig, wenn die Raten nicht konstant sind
- **Vorsprung AVD gegen ETF** in € und %
- **Break-even:** ab welchen AVD-Kosten, welchem zvE im Ruhestand oder welcher Rendite der ETF vorne liegt

### 8.2 Tabellen und Grafiken

- **Jahrestabelle:** Alter, zvE, Beitrag, Zulagen je Art, Steuerersparnis, Kapital AVD (gefördert/ungefördert), Kapital ETF, VP-Steuer, Kosten; in der Auszahlphase Brutto-Rate, Steuer, ggf. KV/PV, Netto
- Kapitalverlauf beider Produkte
- Verlauf der Netto-Auszahlungen je Auszahlungsmodell
- Förderkurve (Kap. 5.5) mit eigener Position
- Sensitivitäts-Balken (Tornado): Wirkung von ±1 %-Punkt Rendite, ±0,5 %-Punkte Kosten, ±10.000 € zvE im Alter usw.

### 8.3 Erklärungen und Warnungen

- „Warum?"-Texte, z. B. „Deine Kinderzulage ersetzt teilweise die Steuerersparnis (Günstigerprüfung)".
- Warnungen: Beitrag unter 120 €; Einzahlung über 6.840 € je Vertrag; dritter Vertrag; Auszahlungsbeginn vor 65 ohne gesetzliche Rente; Kindergeld nach 18 nur bei Ausbildung; Kinderzulage dem anderen Elternteil zugeordnet.
- Sichtbarer Rechtsstand und Hinweis „keine Beratung".

---

## 9. Profile, Szenarien, Datenschutz

- **Profil** = alle persönlichen Angaben und Annahmen einer Person. Mehrere Profile sind möglich (z. B. „Ich", „Partner").
- **Szenarien** je Profil, z. B. „Basis", „Teilzeit ab 2030", „zweites Kind 2029", „AVD-Anbieter B". Szenarien lassen sich nebeneinander vergleichen.
- **Speicherung nur lokal** im Browser. Export und Import als JSON-Datei. Optional ein Link mit eingebetteten Parametern – mit dem deutlichen Hinweis, dass er persönliche Daten enthält.
- **Kein Server, kein Tracking:** Alle Berechnungen laufen im Browser.
- **Versioniertes Profilformat** mit automatischer Übernahme alter Profile, wenn neue Felder hinzukommen.
- Jedes Ergebnis nennt die verwendete Rechtsstand-Version. Beim Laden eines älteren Profils erscheint ein Hinweis, wenn neuere Rechtsparameter vorliegen.

---

## 10. Technische Leitlinien (noch ohne Code)

- **Basis:** Übernahme (Fork) der Rechenmodule aus `finanzfluss/calculators` (TypeScript, Zod). Eigene Erweiterungen in eigenen Modulen; geänderte FF-Dateien werden gekennzeichnet.
- **Bausteine:**
  1. Rechtsparameter-Dateien je Jahr (z. B. JSON) mit Gültigkeitszeitraum und Quelle je Wert
  2. Rechenkern aus reinen Funktionen (Monats-/Jahresschleife, Steuer, Zulagen, Kosten)
  3. Eingabe-Schemas mit Prüfregeln (Zod) für Profile und Szenarien
  4. Statische Web-Oberfläche, gehostet über GitHub Pages
  5. Automatische Tests
- **Tests:**
  - FF-kompatibler Modus reproduziert 228.547 € / 989 € / 163.602 € / 872–873 €
  - Zulagen-Grenzfälle: Beitrag 119 €, 120 €, 300 €, 360 €, 1.800 €, 6.840 €
  - Kinder-Grenzfälle: Geburt am 1. Januar gegen 2. Januar, Grenze 18 gegen 25, zukünftige Geburt
  - Steuerbeträge gegen den offiziellen Einkommensteuerrechner des BMF
  - VP gegen Rechenbeispiele aus BMF-Schreiben
- **Alternative:** Python (z. B. Streamlit) wäre schneller gebaut, lässt sich aber nicht einfach über GitHub Pages betreiben und kann den FF-Code nicht direkt weiterverwenden. Empfehlung: TypeScript.

---

## 11. Veröffentlichung auf GitHub und Lizenz

**AGPL-3.0 – was daraus folgt**

- Ein Rechner, der FF-Code enthält, muss ebenfalls unter **AGPL-3.0** stehen.
- Copyright-Hinweise („© 2025-present Finflow GmbH") und Lizenztext bleiben erhalten. Eigene Änderungen werden mit Datum gekennzeichnet (z. B. in einer `NOTICE`- oder `CHANGELOG`-Datei und in den Dateiköpfen).
- Der vollständige Quellcode muss verfügbar sein. Ein öffentliches GitHub-Repository erfüllt das.
- Wird der Rechner als Webseite betrieben, braucht die Oberfläche einen gut sichtbaren Link zum Quellcode (AGPL § 13).

**Name und Auftritt**

- „Finanzfluss" nicht im Produktnamen und kein FF-Logo verwenden; nicht den Eindruck erwecken, FF unterstütze das Projekt. Zulässig ist ein Hinweis wie „basiert auf dem Open-Source-Rechner von Finanzfluss".
- Haftungsausschluss („keine Steuer- oder Anlageberatung") und Rechtsstand-Datum sichtbar.

**Repository**

- Empfehlung: ein **eigenes Repository** (z. B. `avd-rechner`) statt eines Unterordners im Zertifikats-Tracker. Das Projekt liegt vorerst im Ordner `avd-checker/` und kann vollständig in ein eigenes Repository umziehen.
- Inhalt: `README` (Zweck, Annahmen, Grenzen), `LICENSE` (AGPL-3.0), `NOTICE` (Herkunft, Änderungen), `CHANGELOG`, Quellenliste der Rechtsparameter, Hinweise für Fehlermeldungen (Issues).

**Pflegekalender**

| Wann | Was |
|---|---|
| Anfang Januar | Basiszins für die VP (BMF-Schreiben) |
| jährlich (meist Dezember) | Einkommensteuertarif, Soli-Freigrenze, Pauschbeträge, SPB; Sozialversicherungswerte und Beitragssätze (für KV-Modul und Brutto-zvE-Schätzung) |
| bei Bedarf | BMF-Anwendungsschreiben zum AVD, Gesetzesänderungen (Zulagen, Kostendeckel, Kindergeld-Regeln), Urteile |

---

## 12. Sensitivitäten (Nachrechnung)

Eigene Nachrechnung mit den FF-Formeln: Jahresraster, Tarif 2026, ohne Inflation (außer S8). Grundlage sind die FF-Startwerte (Kap. 2.3); jede Zeile ändert nur die genannte Größe. Netto-Auszahlung im ersten Auszahlungsjahr pro Monat.

| Nr | Szenario | AVD Endkapital | AVD netto/Monat | ETF Endkapital | ETF netto/Monat | Vorsprung AVD |
|---|---|---|---|---|---|---|
| S0 | FF-Startwerte | 228.547 € | 989 € | 163.602 € | 872 € | +117 € |
| S1 | Basiszins 3,20 % statt 0 % | 228.547 € | 989 € | 161.116 € | 902 € | +87 € |
| S2 | Kirchensteuer 9 % | 234.941 € | 992 € | 163.602 € | 864 € | +128 € |
| S3 | zvE im Ruhestand 30.000 € | 228.547 € | 946 € | 163.602 € | 869 € | +77 € |
| S3b | zvE im Ruhestand 10.000 € | 228.547 € | 1.092 € | 163.602 € | 938 € | +154 € |
| S4a | 2 Kinder (geb. 2027, 2030), FF-Regel | 247.391 € | 1.044 € | 163.602 € | 872 € | +172 € |
| S4b | dito, Zulage bis zum Jahr des 18. Geburtstags | 248.040 € | 1.046 € | 163.602 € | 872 € | +174 € |
| S4c | dito, Kindergeld bis 25 | 251.690 € | 1.057 € | 163.602 € | 872 € | +185 € |
| S5a | ETF: 1,5 % Ausführungsgebühr je Rate | 228.547 € | 989 € | 161.148 € | 861 € | +128 € |
| S5b | ETF: TER 0,2 %-Punkte höher als im AVD | 228.547 € | 989 € | 157.498 € | 831 € | +158 € |
| S5c | AVD-Effektivkosten 1,0 % inkl. 0,2 % Fonds-TER (Kostendeckel Standarddepot) | 204.144 € | 848 € | 163.602 € | 872 € | **−24 €** |
| S5d | AVD-Kosten 1,0 % statt 0,2 % zusätzlich zur TER | 196.681 € | 806 € | 163.602 € | 872 € | **−66 €** |
| S6 | zvE 10 Jahre 35.000 €, dann 60.000 € | 226.559 € | 979 € | 163.602 € | 872 € | +107 € |
| S6b | zvE konstant 30.000 € | 214.460 € | 915 € | 163.602 € | 872 € | +43 € |
| S6c | zvE konstant 80.000 € | 253.745 € | 1.121 € | 163.602 € | 872 € | +249 € |
| S7 | Steuererstattung konsumiert statt angelegt | 204.747 € | 864 € | 163.602 € | 872 € | **−8 €** |
| S8 | 2 % Inflation, Tarif und zvE fortgeschrieben | 228.778 € | 1.005 € (real 523 €) | 163.602 € | 874 € (real 455 €) | +131 € |
| S8b | wie S8, Beitrag wächst mit der Inflation | 273.742 € | 1.249 € (real 650 €) | 209.710 € | 1.121 € (real 583 €) | +128 € |

Lesehilfe:

- **S4:** Die Kinderzulage steigt von 10.800 € (S4a) auf 15.600 € (S4c), die Steuerersparnis sinkt aber von 3.442 € auf 1.266 € (Günstigerprüfung).
- **S5c/S5d:** Schon beim Kostendeckel des Standarddepots (1,0 % inkl. Fondskosten) läge das AVD im Standardfall hinter einem kostenlosen ETF-Sparplan. Die Kosten sind die wichtigste Stellschraube neben dem Steuersatz im Alter.
- **S7:** Wer die Steuererstattung ausgibt, bekommt etwa die gleiche Rente wie mit dem ETF – plus 8.704 € Konsum während der Ansparphase.

**Auszahlungsmodelle im Vergleich:** AVD-Kapital 228.547 €, 2,8 % Rendite nach Kosten, Auszahlung von 67 bis 85; Monatsraten brutto vor Steuern.

| Modell | Jahr 1 | Jahr 7 | Jahr 13 | Jahr 18 | Restkapital mit 85 |
|---|---|---|---|---|---|
| konstante Rate (FF) | 1.324 € | 1.324 € | 1.324 € | 1.324 € | 0 € |
| gesetzlich, 100 %, jährlich neu festgelegt | 1.058 € | 1.255 € | 1.495 € | 1.766 € | 273 € |
| gesetzlich, 100 %, alle 3 Jahre | 1.058 € | 1.271 € | 1.549 € | 1.749 € | 2.681 € |
| gesetzlich, Mindestquote 80 %, alle 3 Jahre | 846 € | 1.106 € | 1.568 € | 2.098 € | 23.727 € |
| gesetzlich, 100 %, jährlich, Erträge gesondert ausgezahlt | 1.585 € | 1.409 € | 1.234 € | 1.087 € | 0 € |

Die gesetzliche Regel teilt nur das Kapital durch die Restlaufzeit, ohne künftige Erträge vorwegzunehmen. Ohne gesonderte Ertragsauszahlung steigen die Raten deshalb, mit Ertragsauszahlung fallen sie. Die konstante Rate von FF liegt dazwischen. Bei 80 % Quote bleibt ein hohes Restkapital, das im letzten Jahr auf einmal versteuert wird. Für einen fairen Vergleich sollte das ETF-Depot nach derselben Logik entnommen werden.

---

## 13. Offene Entscheidungen

| # | Frage | Empfehlung |
|---|---|---|
| 1 | Phase 1 nur für eine Person oder gleich mit Paar-Modus? | Eine Person; Paar-Modus in Phase 2 |
| 2 | Einkommen als zvE oder als Bruttogehalt? | Beides; Standard zvE, Brutto als Schätzhilfe |
| 3 | Rechenraster monatlich oder jährlich? | Monatlich, Jahresmodus nur für FF-Kompatibilität |
| 4 | Ergebnisse zuerst real (heutige Kaufkraft) oder nominal? | Real als Hauptzahl, nominal daneben |
| 5 | Standard-Auszahlungsmodell? | Konstante Rate im einfachen Modus (vergleichbar mit FF), gesetzlicher Auszahlplan im Expertenmodus – oder umgekehrt, wenn Gesetzesnähe wichtiger ist |
| 6 | Kindergeld-Standard 18 oder 25? | 18 als sichere Annahme, 25 mit einem Klick |
| 7 | Erbfall-Szenario nötig? | Ja, aber erst Phase 3 |
| 8 | Technik TypeScript-Fork oder Python? | TypeScript-Fork |
| 9 | Eigenes Repository und Name? | Eigenes Repository, Name ohne „Finanzfluss" |

**Entscheidungen vom 15.12.2026**

| # | Entscheidung |
|---|---|
| 1 | Zielgruppe sind vor allem **Ledige** (Einzelveranlagung, Grundtarif). Zusammenveranlagung bleibt als einfache Option (Splittingtarif) erhalten; Ehegatten-Sonderfälle (mittelbare Förderung, zwei Verträge) folgen später. |
| 2 | Eingabe standardmäßig als **Bruttogehalt**; das zvE wird geschätzt und kann je Phase direkt eingegeben werden. Der AVD-Beitrag wird nicht vom Brutto abgezogen (anders als bei der Entgeltumwandlung), sondern aus dem Netto gezahlt; der Steuervorteil entsteht über den Sonderausgabenabzug in der Steuererklärung. |
| 4 | Ergebnisse real und nominal nebeneinander. |
| 5 | **Beide Auszahlungsmodelle wählbar** (konstante Rate wie FF, gesetzlicher Auszahlplan). |
| 6 | Kindergeld standardmäßig **bis 18**, je Kind änderbar (Alter, letzter Monat oder unbegrenzt). |
| 9 | Name: **AVD-Checker**. |

Noch offene Rechtsfragen (Tarif 2027, Basiszins 2027, KV/PV auf Auszahlungen, BMF-Anwendungsschreiben) werden nachgetragen, sobald sie feststehen; alle betroffenen Werte stehen zentral in `src/model/recht.ts`.

---

## 14. Fahrplan

| Phase | Inhalt |
|---|---|
| 0 – Grundlage | Repository anlegen, FF-Code übernehmen (Lizenz, Hinweise), Rechtsparameter-Datei, FF-Kompatibilitätstest grün |
| 1 – Kern | Zeitachse für Einkommen, Beiträge und Förderstatus; Kinder-Modul; Steuermerkmale (KiSt, Splitting, Tarif); Kosten für ETF und AVD; Basiszins; Inflation real/nominal; Profile und Szenarien; Jahrestabelle und CSV |
| 2 – Genauigkeit | gesetzlicher Auszahlplan und Leibrente; Ruhestands-Hilfsrechner; VP in der Auszahlphase und FIFO; KV/PV im Alter; Paar-Modus |
| 3 – Ausbau | Szenarien und Monte-Carlo; Lebenszyklus; Erbfall; Förderkurve und Beitragsoptimierung; Anbieterwechsel; ggf. Riester-Übertragung |
| laufend | Rechtsparameter nach dem Pflegekalender aktualisieren |

---

## 15. Quellen

**Finanzfluss**

- Quellcode: [github.com/finanzfluss/calculators](https://github.com/finanzfluss/calculators) (v2.1.1, Commit `8c3931c`, AGPL-3.0)
- Rechner: [finanzfluss.de/rechner/altersvorsorgedepot](https://www.finanzfluss.de/rechner/altersvorsorgedepot/)
- Methodik: [Dokumentation AV-Depot-Rechner (PDF)](https://assets.finanzfluss.de/wp/2026/07/dokumentation-av-depot-rechner.pdf)

**Gesetz und Verwaltung**

- Altersvorsorgereformgesetz, BGBl. 2026 I Nr. 156: [recht.bund.de](https://www.recht.bund.de/bgbl/1/2026/156/VO.html) · Lesefassung mit Änderungen: [buzer.de – AltVRefG](https://www.buzer.de/gesetz/17547/index.htm)
- EStG: [§ 10a](https://www.buzer.de/10a_EStG.htm) · [§ 22](https://www.gesetze-im-internet.de/estg/__22.html) · [§ 32](https://www.gesetze-im-internet.de/estg/__32.html) · [§ 66](https://www.gesetze-im-internet.de/estg/__66.html) · [§ 84](https://www.buzer.de/84_EStG.htm) · [§ 85](https://www.buzer.de/85_EStG.htm) · [§ 86](https://www.buzer.de/86_EStG.htm)
- Vorabpauschale: [§ 18 InvStG](https://www.gesetze-im-internet.de/invstg_2018/__18.html) · Basiszins 2026 (BMF-Schreiben, Bericht): [otto-schmidt.de](https://www.otto-schmidt.de/news/steuerrecht/basiszins-zur-berechnung-der-vorabpauschale-gem-18-absatz-4-invstg-basiszins-zum-2-1-2026-2026-01-15.html)
- Kinderzulage, Riester-Grundlagen: [DRV-Studientext Altersvorsorge (PDF)](https://www.deutsche-rentenversicherung.de/SharedDocs/Downloads/DE/Fachliteratur_Kommentare_Gesetzestexte/Studientexte/Altervorsorge/40_altersvorsorge.pdf?__blob=publicationFile&v=1)
- Reform der privaten Altersvorsorge: [bundesregierung.de](https://www.bundesregierung.de/breg-de/aktuelles/reform-private-altersvorsorge-2400072)
- Einkommensteuerreform 2027: [bundesregierung.de](https://www.bundesregierung.de/breg-de/aktuelles/einkommensteuerreform-2027-2451192)

**Ratgeber (nicht amtlich)**

- Krankenversicherung bei freiwillig Versicherten: [Finanztip](https://www.finanztip.de/daily/web/freiwillig-versichert-av-depot-kann-beitraege-erhoehen/)

**Eigene Nachrechnungen**

- Alle Zahlen in Kap. 2.3, 5.5 und 12 stammen aus einer eigenen Nachbildung der FF-Formeln (Tarif 2026). Sie dienen nur der Einordnung und werden mit dem fertigen Rechner durch Tests abgesichert.
