# Discount-Tracker: Vorgabe

Täglicher Kursspeicher für ein Discount-Zertifikat, seinen Basiswert (DAX-Aktie) und den DAX. Erklärt Kursänderungen regelbasiert, **ohne LLM und ohne bezahlte API** (0 Tokens im Betrieb). Läuft 10 Wochen auf GitHub Actions in einem eigenen privaten Repo. Python 3.12+, außer `openpyxl` und `tzdata` nur Standardbibliothek.

Wechsel des Zertifikats: nur `config.json` ändern. Daten liegen je ISIN getrennt.

## Dateien

```
config.json            {"isin": "DE000JE3NTM6", "demo": true, "start": "2026-11-10", "wochen": 10, "basis_suchbegriff": null}
lauf.py                Einstieg: python lauf.py [--neu-bauen]  (--neu-bauen: ohne Netz, nur Auswertung/Ausgabe neu)
tracker/onvista.py     Abruf und Umwandlung in Datensätze (onvista)
tracker/vontobel.py    Kurse und Stammdaten der Vontobel-Zertifikate direkt beim Emittenten; DAX und Aktien als Basiswert
tracker/unicredit.py   Geld- und Briefkurse der UniCredit-Zertifikate beim Emittenten (Ersatz, wenn onvista ablehnt)
tracker/jpmorgan.py    Geld- und Briefkurse der J.P.-Morgan-Zertifikate beim Emittenten (Ersatz, wenn onvista ablehnt)
tracker/gettex.py      Quote 17:30 der UniCredit-Zertifikate aus den Börsendaten von gettex (lehnen onvista und UniCredit ab)
tracker/quellen.py     Quellenwahl je Zertifikat, Sperren je Quelle (onvista je Kategorie), Marktdaten einmal je Lauf
tracker/kalender.py    Xetra-Handelstage: Wochenende und Börsenfeiertage (Ostern berechnet)
tracker/speicher.py    CSV/JSONL lesen, zusammenführen; Wochenschnitte
tracker/analyse.py     Beta, Zerlegung in Effekte, Auffälligkeit, Erklärungstext
tracker/modell.py      Delta, Theta, implizite Volatilität selbst gerechnet (Black-Scholes), wo onvista fehlt
tracker/nachrichten.py Google-News-RSS: Abruf, Einordnung, Zuordnung zum Handelstag
tracker/tagesbericht.py Zusammenfassung je Handelstag (Kurse, Einordnung, Schlagzeilen zu Aktie und Markt), speichern
tracker/excel.py       ausgabe/kurse.xlsx
tracker/seite.py       setzt daten in tracker/vorlage.html ein → ausgabe/index.html
tracker/backup.py      Zweitkopie von daten/ zusammenführen ohne Verlust (sichern, wiederherstellen)
tracker/vorlage.html   Dashboard (Agent Design), installierbar als App
tracker/app/           manifest.webmanifest, sw.js, Icons (seite.py kopiert sie neben index.html); icons_erzeugen.py erzeugt die PNGs
daten/<ISIN>/kurse.csv, nachrichten.jsonl, meta.json, tagesberichte.json, tagesberichte.md
ausgabe/index.html, ausgabe/kurse.xlsx, ausgabe/daten.json, ausgabe/status.json
.github/workflows/taeglich.yml, .github/workflows/seite.yml, requirements.txt, oeffnen.bat, .gitignore, README.md
```
Tests neben dem Modul: `tracker/test_<modul>.py`, `unittest`, Netz immer gemockt (Fixtures unter `tracker/testdaten/`). TDD: Test rot, dann grün. Ziel 80 % Kernlogik. Dateien 200–400 Zeilen, Funktionen < 50 Zeilen. Konstanten oben mit Quelle.

## Datenquelle Vontobel (seit 04.12.2026)

onvista lehnt seit 04.12.2026 alle Zertifikatsabrufe mit HTTP 429 ab, ab dem Abend auch Aktien, seit der Nacht zum 05.12. auch Indizes. Plan B (Entscheidungslog 09.11.2026): Kurse beim Emittenten. Vontobel-Zertifikate kommen von `https://markets.vontobel.com/api/v1` (robots.txt erlaubt alles, ohne Anmeldung, geprüft 04.12.2026): `prices/{ISIN}/latest` (Geld/Brief jetzt; 204 leer = kein Vontobel-Produkt), `charts/products/{ISIN}/detail/4` (ein Geldkurs je Tag = Balken vor 17:30 Berlin), `.../detail/1` (5-Minuten-Balken heute und Vortag; daraus der Schluss von heute, erst ab 17:30 und nur wenn ein Balken ab 17:30 existiert). Ein Tagespunkt von heute zählt nie. Stammdaten einmalig aus der Produktseite (`__NEXT_DATA__`), geprüft (ISIN, WKN, Länge, Bezug). Diese Kurse ersetzen vorhandene onvista-Werte (`z_quelle` = `emittent`): eine einheitliche Reihe zum selben Zeitpunkt. Den Basiswert liefert dieselbe Chart-Antwort als einzige Reihe mit `isProduct` = false (Feld `close`, gleicher Zeitpunkt vor 17:30; SAP 03.12.2026: 186,29 bei Vontobel, Xetra-Schluss 186,02). Er ersetzt bei Vontobel-Zertifikaten den onvista-Basiswert ebenso; heute zählt er, sobald der Zertifikatstag abgeschlossen ist. Gibt es keine eindeutige Basiswertreihe oder liegt Basiswert/Cap außerhalb 0,2 bis 5 (falsche Reihe), kommt er von onvista. DAX: Vontobel-Basiswert 64 (`/v1/charts/underlyings/64/detail/4` und `/1`, Kennung aus `/v1/underlyings/search?Query=DAX`, Adresse aus dem Seitenskript, geprüft 05.12.2026), Tageswert = Balken vor 17:30 (03.12.2026: 25.826,61; Xetra-Schluss 25.812,68), Plausibilität 1.000 bis 100.000. Er ersetzt die onvista-Werte aller Zertifikate: Diese waren uneinheitlich (20.11.2026: vier verschiedene Werte über sieben Zertifikate, Abweichung bis 1,9 %). Brief = letzter Briefkurs des Handelstags aus `prices/{ISIN}/latest`: Vontobel stellt bis 17:30, danach bleibt dieser Preis bis zum nächsten Handelsbeginn stehen (05.12.2026: 04.12. 17:29:59, Geld 146,73 wie der Schlusskurs, Brief 146,79). Er zählt nur, wenn sein Datum der Handelstag ist. Leere Kursreihen (seit 06.12.2026 zeitweise: `series` leer oder ohne Punkte, `isSuccess` true; volle Antworten kamen nur noch aus dem Zwischenspeicher des Servers, gültig bis Mitternacht UTC; der Preis wird nie zwischengespeichert): bis zu drei Anfragen, Pause 5 und 10 s (`_hole_reihen`). Bleibt die Tagesreihe des Zertifikats leer, ist das nur ein Hinweis. Liegt der letzte Preis vor 17:30 und ist sein Tag vorbei, ist sein Geldkurs der Schlusskurs dieses Tags (`preis_schluss`, 04.12.2026 bei allen fünf Vontobel-Zertifikaten gleich der Tagesreihe); er füllt einen Tag, der in den Reihen fehlt, nur an Xetra-Handelstagen (nicht 24.12. und 31.12.). Bleibt die DAX- oder Basiswertreihe leer, ist das ein Fehler (dann onvista); eine leere Minutenreihe wird übergangen. Ein leerer Preis heißt sonst „kein Vontobel-Produkt“ (204). Bei einem laut meta.json bekannten Vontobel-Produkt ist er eine Störung (06.12.2026 01:46: DE000VY25MH8 leer, wenige Minuten später wieder da; der Lauf fragte deshalb onvista und scheiterte an 429): bis zu drei Anfragen, danach Kurse allein aus den Reihen ohne Briefkurs, nie onvista. Liefert Vontobel weder Preis noch Tagesreihe, ist das ein Fehler. Delta, Theta, IV liefert Vontobel nicht (siehe „Delta, Theta, IV“).

Aktie als Basiswert der übrigen Zertifikate (seit 05.12.2026, onvista lehnt Aktien ab): ebenfalls von Vontobel. Kennung über `/v1/underlyings/search?Query={ISIN}` (genau ein Treffer mit ganzzahligem `key`, sonst kein Vontobel-Wert; SAP DE0007164600 → 82, dieselbe Kennung wie die Basiswertreihe in den SAP-Zertifikaten), Kurse wie beim DAX aus `/v1/charts/underlyings/{Kennung}/detail/4` und `/1`, Tageswert = Balken vor 17:30 (SAP 03.12.2026: 186,29 wie bei den Vontobel-Zertifikaten). Die Reihe hat einzelne Lücken (SAP: 02.11.2026 fehlt), dort bleibt der vorhandene Wert. Liegt Basiswert/Cap außerhalb 0,2 bis 5 oder liefert Vontobel nicht, kommt er von onvista (Aktien). Er ersetzt wie der DAX die onvista-Werte (alle SAP-Zertifikate zeigen denselben Wert je Tag; Abweichung zum Xetra-Schluss bis 0,7 %). Alte Werte stehen in der Git-Historie und im Branch `kurse-backup`.

## Datenquellen UniCredit und J.P. Morgan (seit 05.12.2026)

Am 05.12.2026 lehnte onvista Zertifikate schon bei der ersten, ehrlich gekennzeichneten Anfrage von einem fremden Anschluss ab (429, `errorCode` 1500, ohne `Retry-After`; Aktien ebenso, Indizes nicht; robots.txt: „Spidering is not allowed by our terms and conditions“). Es liegt also nicht an unserer Menge oder unserem Anschluss, und es lässt sich ohne Umgehen nicht beheben. Entscheidung des Nutzers am 05.12.2026: Kurse direkt von den Webseiten der Emittenten holen; Delta, Theta und IV dürfen fehlen und werden später nachgetragen. UniCredit-Zertifikate (Emittent laut meta.json) fragen weiter zuerst onvista (mehr Daten: Brief, Delta, Theta, IV); lehnt onvista ab, kommen die Geldkurse von `https://www.onemarkets.de` (kein robots.txt, ohne Anmeldung, geprüft 05.12.2026): Die Produktseite `/de/productpage.html/{ISIN}` nennt in `data-chart-src` und `data-chart-intraday-src` die Kursreihe `/bin/onemarkets-relaunch/multi-chartdata.csv?…` (alle Parameter der Seite nötig, sonst 404; nur dieser Pfad, nur diese ISIN). Tagesreihe `TT.MM.JJJJ;Zertifikat;Basiswert;Cap` = Geldkurs zum Handelsschluss (gleich dem onvista-Wert `historie`), `z_quelle` = `historie`, nur Tage vor heute. Minutenreihe (`intraday=true`) = letzter Handelstag, aber mit dem Datum des Dienstes beschriftet (am Samstag die Freitagswerte als Samstag). Den echten Tag nennt die Produktseite im Kurskasten der ISIN (`data-ls-name`): Geld (`span.bid`), Brief (`span.ask`) und darunter „Zeitpunkt der zuletzt erfolgten Aktualisierung: 04.12.2026 - 22:14:43“. Trägt die Reihe den Tag dieses Stands, gilt sie; trägt sie einen späteren Tag, gehört sie zum Tag des Stands, wenn ihr letzter Geldkurs gleich dem der Seite ist (04.12.2026: 156,47 um 21:59 und laut Seite), sonst zählt sie nicht. Ohne Stand gilt sie nur mit heutigem Datum an einem Werktag. Enthält sie einen Wert aus der Zukunft, zählt sie nicht. Daraus der Geldkurs vor 17:30 des abgeschlossenen Tags als `emittent` (04.12.2026: 156,76), auch in der Nacht und am Wochenende danach. Brief = Briefkurs der Seite, nur wenn der Tag des Stands der Handelstag ist (bis 22:00 notiert, nach einem späten Lauf also der Schluss-Brief; er kann dann unter dem Geldkurs von 17:30 liegen: 04.12.2026 Geld 156,76, Brief 156,66). Werte über Cap × Bezug × 1,5 → Fehler (falsche Reihe). Delta, Theta, IV liefert UniCredit nicht; Kennzahlen (Discount, Maximalertrag) rechnet der Lauf selbst. Der Status nennt den Grund („Kurse von UniCredit, weil onvista nicht lieferte (…)“).

J.P. Morgan (`www.jpmorgan-zertifikate.de`, robots.txt erlaubt alles, ohne Anmeldung, geprüft 05.12.2026), ebenso nur wenn onvista ablehnt: Die Produktseite `/zertifikate-detail/{ISIN}` zeigt Kurse erst nach Bestätigung eines Hinweises (Wohnsitz in Deutschland oder Österreich, keine US-Person, Nutzungsbedingungen). Der Nutzer hat am 05.12.2026 ausdrücklich erlaubt, ihn zu bestätigen; der Abruf schickt dafür das Cookie, das die Seite selbst setzt (`DisclaimedOn` = Ablaufzeit in ms, ein Tag), nur an die Produktseite. Aus ihr: Kennung der Kursreihe (`CreateDetailChart('1,{ISIN},1,814', …)`, nur genau diese ISIN) und Briefkurs mit Datum (Kasten „BRIEF“). Kurse: `/ChartData/GetChartData.json?instruments={Kennung}&chartPeriod=OneYear` = ein Geldkurs je Tag, der letzte des Tages (~22:00, gleich dem onvista-Wert `historie`: 56 von 58 Tagen vom 07.09. bis 30.11.2026 genau), `z_quelle` = `historie`, nur Tage vor heute; `chartPeriod=Intraday` = Minutenwerte des letzten Handelstags mit echten Zeitstempeln, daraus der Geldkurs vor 17:30 als `emittent` (04.12.2026: 139,75), auch in der Nacht und am Wochenende danach (die Reihe zeigt den letzten Handelstag bis zum nächsten Handelsbeginn). Brief = Briefkurs der Produktseite, nur wenn sein Datum der Handelstag ist (bis 22:00 notiert, nach einem späten Lauf der Schluss-Brief: 04.12.2026 139,93). Delta und Theta zeigt die Seite nach eigenem Modell (04.12.: Delta 0,0831; onvista 03.12.: 0,117); sie werden nicht übernommen, damit die Reihen nicht springen. Werte über Cap × Bezug × 1,5 → Fehler.

gettex (seit 08.12.2026): Am Abend des 08.12.2026 lehnte auch onemarkets.de den Abruf ab (HTTP 403), DE000UN3TQH3 blieb ohne Geldkurs. Entscheidung des Nutzers am 08.12.2026: Die Kurse sollen eigenständig und zuverlässig ankommen. Sperren werden weiterhin nicht umgangen (Börse Stuttgart: Cloudflare-Prüfung für Skripte, daher nicht genutzt). Dritte Quelle für UniCredit-Zertifikate sind deshalb die verzögerten Vorhandelsdaten der Börse gettex (Bayerische Börse), die EU-Handelsplätze nach MiFIR kostenlos veröffentlichen müssen (`www.gettex.de/handel/delayed-data/pretrade-data/`, geprüft 08.12.2026, vom GitHub-Runner ohne Sperre abrufbar): `https://erdk.bayerische-boerse.de:8000/delayed-data/MUNC-MUND/pretrade/pretrade.JJJJMMTT.HH.MM.mund.csv.gz`, je 15 Minuten eine Datei (HH.MM = Ende des Zeitraums in UTC), höchstens 15 Minuten verzögert, mindestens 24 Stunden abrufbar. Zeilen ohne Kopf: `ISIN,Zeit UTC,Währung,Geld,Geldmenge,Brief,Briefmenge`, nur Änderungen des Quotes (08.12.2026: DE000UN3TQH3 um 16:04:11 UTC 156,85 / 156,87, von 16:15 bis 16:30 UTC keine Zeile). Eine Datei hat gepackt ca. 700 MB (ca. 40 Mio. Zeilen, ca. 40 s Download); sie wird nur gestreamt und nur gelesen, wenn onvista und UniCredit ablehnen. Vontobel-, J.P.-Morgan- und BNP-Zertifikate standen nicht darin, deshalb nur für UniCredit (`quellen.BOERSE`). Wert: letzter Quote vor 17:30 Berlin des letzten Handelstags, dessen 17:30-Datei schon veröffentlicht ist (ab 17:50), rückwärts in höchstens vier Dateien (eine Stunde); Geld als `emittent` (HVB stellt dort die Quotes ihrer Produkte), Brief desselben Quotes. Keine Historie (Dateien nur ca. 24 Stunden). Werte über Cap × Bezug × 1,5 → Fehler. 404 (noch nicht veröffentlicht oder schon gelöscht) → Fehler, der nächste Lauf fragt wieder. Der Status nennt den Grund („Kurse von gettex, weil onvista und UniCredit nicht lieferten (…)“).

Quellenwahl je Zertifikat (`quellen.py`): Emittent laut meta.json Vontobel → Vontobel; UniCredit bzw. J.P. Morgan → onvista, sonst der Emittent (UniCredit danach gettex); anderer Emittent → onvista; unbekannt → erst Vontobel fragen, sonst onvista. DAX und Basiswert (Aktie) kommen von Vontobel, nur wenn das scheitert von onvista (Indizes bzw. Aktien, Xetra); ein Index als Basiswert nur von onvista. Je Wert eine Abfrage für alle Zertifikate des Laufs, vor den Zertifikatsabrufen. 403/429 sperrt nur die eine Quelle für den Rest des Laufs (Vontobel, UniCredit, J.P. Morgan, gettex, onvista Zertifikate, onvista Aktien, onvista Indizes, Google News): onvista sperrt je Kategorie. Handelstag (seit 06.12.2026, `lauf._handelstag`): Zeugen sind die letzten Tage mit Kursen von DAX, Basiswert (bei Vontobel-Zertifikaten aus deren Kursreihe) und dem Zertifikat selbst (Vontobel: letzter Preis und Kursreihe; J.P. Morgan, UniCredit: Tag des 17:30-Kurses und Stand des Briefkurses; onvista: Snapshot). Es zählen nur Xetra-Handelstage laut `kalender.py` (Montag bis Freitag ohne Neujahr, Karfreitag, Ostermontag, 1. Mai, 24., 25., 26. und 31.12.; Handelskalender der Deutschen Börse, geprüft 06.12.2026), denn Vontobel stellt am 24.12. und 31.12. Preise. Zeigt ein Zeuge heute, ist heute Handelstag. Sonst gilt der neueste Zeuge, wenn heute kein Handelstag ist oder der Xetra-Schluss noch bevorsteht (Nacht, Morgen); der neueste, weil einzelne Quellen hinterherhinken. Nach Xetra-Schluss an einem Handelstag ohne Kurs von heute ist der Handelstag unklar, ein Lauf versucht es frühestens nach einer Stunde erneut (ein früherer Tag würde die übrigen Abendläufe sperren). Bis 05.12.2026 entschied der DAX: Am 06.12.2026 fehlte er (Vontobel leer, onvista 429), und kein Lauf holte den Freitag nach. Was ankam, wird gespeichert; fehlt ein Teil, ist der Status rot und `meta.abruf` bleibt alt, damit der nächste Lauf es erneut versucht.

## Datenquelle onvista (Abruf getestet am 09.11.2026)

User-Agent ehrlich: `discount-tracker/1.0 (privat)`. Kein Umgehen von Sperren, keine Proxys, kein Browser-Vortäuschen. Bei 403/429: Abbruch mit klarer Meldung (mit `Retry-After`, falls genannt), danach in diesem Lauf keine Anfrage für weitere Zertifikate. Timeout 20 s, 2 Wiederholungen bei 5xx/Netzfehler. Höchstens ein erfolgreicher Tagesabruf: liegt die Zeile für heute schon vollständig vor, ohne Netz beenden.

Basis: `https://api.onvista.de/api/v1`
- Zertifikat: `GET /derivatives/ISIN:{isin}/snapshot`
  - `instrument.name|wkn|isin|entityValue`; `quote.bid|ask|last|datetimeLast`, `quote.market.idNotation` (Emittenten-Notierung, die nehmen)
  - `derivativesIssuer.name`; `derivativesDetails.datetimeMaturity`, `.derivativesSubCategory.entitySubType` (muss `DISCOUNT_CERTIFICATE` sein, sonst Fehler)
  - `derivativesFigure.deltaBid|thetaDay|impliedVolatilityAsk|theoreticalValue|maximumEarningBid|maximumEarningBidPct|discountPct`
  - `derivativesUnderlyingList.list[0]`: `.instrument.entityValue|isin|name|entityType`, `.market.idNotation`, `.coverRatio`, `.derivativesBarrierList.list[]` mit `typeBarrier == "CAP"` → `.barrier`
- Basiswert: `GET /stocks/ISIN:{isin}/snapshot`, Xetra-Eintrag aus `quoteList.list` (`market.codeMarket == "_GER"`), Felder `last`, `datetimeLast`
- DAX: `GET /indices/ISIN:DE0008469008/snapshot`, Xetra-Eintrag aus `quoteList.list` (`market.name == "Xetra"`, idNotation 20735, entityValue 20735)
- Historie: `GET /instruments/{STOCK|INDEX|DERIVATIVE}/{entityValue}/eod_history?idNotation={n}&range=M1&startDate=YYYY-MM-DD`. Antwort: parallele Listen `datetimeLast` (Unix-Sekunden, 12:00 UTC), `first`, `last`, `high`, `low`. Längere `range`-Werte (M3, M6, Y1) einmal prüfen, sonst mehrere M1-Abrufe. Zertifikats-Historie endet einen Tag früher als Aktien-Historie.

Abfolge eines Laufs: Snapshot Zertifikat → Historie Zertifikat/Basiswert/DAX ab `start − 90 Tage` (Lücken füllen, auch verpasste Tage) → heutige Zeile aus Snapshots → Nachrichten → Auswertung → Ausgabe. Handelstag siehe Quellenwahl (Zeugen, Xetra-Kalender); ist es nicht heute: keine heutige Zeile (Feiertag). Vor Xetra-Schluss (17:35 Berlin) keine heutige Zeile: der Lauf füllt nur die Historie, und weder Zwischenkurs noch „kein Handelstag“ sperren einen späteren Lauf desselben Tages (GitHub startet geplante Läufe teils Stunden zu spät). „Kein Handelstag“ gilt an Werktagen erst ab einem Lauf nach 17:35 als erledigt, am Wochenende sofort. Vor 17:35 höchstens ein erfolgreicher Abruf je Tag (verspätete Läufe kommen gebündelt; onvista sperrt sonst mit 429).

Nachholen (seit 05.12.2026): GitHub startete die Abendläufe im Nov./Dez. 2026 meist erst zwischen 23:50 und 06:00 Berlin, teils gar nicht; Brief, Delta, Theta und IV gab es bis dahin nur aus einem Lauf am Abend selbst. Die Quellen zeigen aber die Kurse des letzten Handelstags bis zum nächsten Handelsbeginn: Vontobel den letzten Preis (17:29:59), J.P. Morgan und UniCredit die Minutenreihe und den letzten Brief des Tages, onvista den letzten Snapshot. Daher schließt jeder Lauf den letzten abgeschlossenen Handelstag ab (heute ab 17:35, sonst der letzte Handelstag vor heute, also auch in der Nacht, am Morgen vor Handelsbeginn und am Wochenende): Geldkurs 17:30 aus der Minutenreihe (J.P. Morgan, UniCredit; ersetzt den Abendwert der Tagesreihe), Brief und bei onvista Delta, Theta, IV, jeweils nur Werte, deren Datum dieser Tag ist (nur Leeres füllen). Kennt die onvista-Historie den Tag schon, gilt der Snapshot desselben Tages (gleicher letzter Kurs, dazu der Brief vom selben Zeitpunkt, `z_quelle` = `snapshot`). Ist der Tag nach einem Lauf noch unvollständig (oder der Handelstag unklar), versucht es ein späterer Lauf erneut, frühestens nach einer Stunde (`NACHHOLEN_PAUSE`). Vergangene Briefkurse gibt es bei keiner Quelle (keine Reihe mit Briefkursen): Was nicht bis zum nächsten Handelsbeginn geholt wurde, bleibt leer. Nach Laufende (`start + wochen*7 − 1`, also 18.01.2027): Meldung, keine Abrufe, Exit 0.

## kurse.csv

Spalten, ein Handelstag je Zeile, sortiert, Punkt als Dezimaltrenner:
`datum,z_geld,z_brief,z_quelle,basis,dax,delta,theta_tag,iv`
`z_quelle` = `snapshot`, `historie` oder `emittent`. Bei `historie` ist `z_geld` der Schlusswert der Emittenten-Notierung, `z_brief`, `delta`, `theta_tag`, `iv` bleiben leer. Bei `emittent` ist `z_geld` der Geldkurs 17:30 beim Emittenten (Vontobel, UniCredit, J.P. Morgan); nur diese Werte (und Basiswert/DAX von Vontobel) ersetzen Vorhandenes, sonst nur Leeres füllen. Fehlt ein Wert: Feld leer, Zeile trotzdem speichern. `delta`, `theta_tag`, `iv` enthalten nur abgerufene Werte (onvista); selbst berechnete stehen nur in der Ausgabe (siehe „Delta, Theta, IV“).

## Delta, Theta, IV

onvista lieferte sie im Abend-Snapshot; seit 04.12.2026 lehnt onvista ab, und schon vorher fehlten sie an Tagen ohne Abendlauf. Entscheidung des Nutzers am 05.12.2026: nachtragen. Fehlen alle drei in einer Zeile, rechnet `modell.py` sie beim Erzeugen der Ausgabe aus Geldkurs und Basiswert der Zeile (`kurse.csv` bleibt unverändert). Modell: Discount-Zertifikat = Bezug × (Aktie − Kaufoption mit Basispreis Cap), Black-Scholes, keine Dividende (SAP und Beiersdorf zahlen erst nach den Fälligkeiten), Laufzeit Kalendertage bis Fälligkeit / 365, Zins 0 %. Implizite Volatilität per Halbierung (0,01 % bis 500 %), Delta = Bezug × (1 − N(d1)), Theta = Wertänderung über einen Kalendertag (€). Zins 0 % passt am besten zu onvista: an allen 24 Tagen mit onvista-Werten (6 Zertifikate, 09.11. bis 03.12.2026) Abweichung im Median Delta 1 %, Theta 2 %, IV im Mittel +0,9 Punkte (mit 1 % Zins: Delta 6 %, Theta 3 %, IV −0,5). Liegt der Geldkurs auf oder über min(Aktie, Cap), gibt es keine Lösung, dann bleibt alles leer (DE000BE4S0F9 Ende November 2026; onvista zeigte dort Delta 1, Theta 0). Kennzeichnung: `tage[].kz_berechnet`, `aktuell.delta_berechnet`; die App schreibt „Delta (berechnet)“, Excel nennt je Tag die Herkunft („onvista“ oder „berechnet“). Die Kennzahlen von J.P. Morgan (eigenes Modell, 04.12.: Delta 0,0831 statt 0,117 bei onvista am 03.12.) werden nicht übernommen.

## Analyse (analyse.py, reine Funktionen)

Für jeden Tag t mit Vortag t−1 (nur Zeilen mit allen drei Kursen):
- `z_pct, basis_pct, dax_pct` in Prozent. `dz = z_t − z_{t-1}` in €.
- `beta`: Regression der Basiswert- auf DAX-Tagesrenditen, 60 Tage rollierend vor t, mindestens 20 Punkte, sonst 1,0 mit `beta_geschaetzt=true`.
- `delta` = Wert aus t, sonst letzter bekannter (auch später bekannter) Wert, sonst Näherung 0,5 mit `delta_geschaetzt=true`.
- `effekt_basis = delta * bezug * (S_t − S_{t-1})`
- `effekt_markt = delta * bezug * S_{t-1} * beta * dax_ret`; `effekt_aktie = effekt_basis − effekt_markt`
- `effekt_zeit = theta_tag * Kalendertage seit t−1` (theta positiv = Zertifikat gewinnt Zeitwert; fehlt: letzter bekannter)
- `effekt_rest = dz − effekt_basis − effekt_zeit` (Spread, Volatilität, Zinsen, Dividendenerwartung)
- `haupttreiber`: betragsgrößter unter markt/aktie/zeit/rest, Namen „DAX-Bewegung“, „Aktie selbst“, „Zeitwert“, „Sonstiges (Spread, Vola, Zinsen)“
- `auffaellig`: |aktienspez. Rendite| / Std.-Abw. der aktienspez. Renditen der 60 Tage davor ≥ 1,5 (`z_score`, null bei < 20 Punkten)
- `spruenge`: Liste `{wert, pct, schwelle}` für jeden Kurs, dessen Tagesänderung betragsmäßig ≥ Schwelle ist. Schwellen in % (`daten.SPRUNG_PCT`, Quelle: Std.-Abw. der Tagesrenditen 12.08.–12.11.2026): Zertifikat 2, Basiswert 5, DAX 3; überschreibbar mit `config.json` → `sprung_pct` (Schlüssel `z`, `basis`, `dax`, Werte > 0 bis 100). Dashboard: Vermerk am Tag und Marke „Sprung“ in der Tagesliste; Excel: Spalte „Kurssprung“.
- `cap_abstand_pct = (S − Cap)/Cap*100`. Über dem Cap und Delta klein ⇒ Satz: Zertifikat nahe Höchstwert, Aktienbewegungen kommen kaum an.

`text` (reines Deutsch, 2–4 kurze Sätze, keine Fachkürzel ohne Erklärung; Zahlen deutsch formatiert): Was passierte mit Zertifikat in € und %; Bewegung der Aktie, davon DAX-Anteil; wie viel durch Delta ankam; Zeitwert; Haupttreiber.

## Nachrichten

Google News RSS, zwei Abfragen je Handelstag (nur für Tage ohne gespeicherte Nachrichten und höchstens die letzten 14 Tage):
`https://news.google.com/rss/search?q={Begriff}+after:{t-1}+before:{t+1}&hl=de&gl=DE&ceid=DE:de`, Begriff 1: `basis_suchbegriff` oder `"<Basisname> Aktie"`, Begriff 2: `DAX`. Felder `title`, `link`, `pubDate`, `source`. Titel ohne angehängte Quelle. Fehler hier brechen den Lauf nie ab. Nur Titel, Quelle, Zeit, Link speichern, keinen Artikeltext.

Fenster eines Handelstags: Xetra-Schluss des Vortags (17:35 Berlin) bis 17:35 am Tag t, Wochenenden gehen in den Montag.
Einordnung per Stichwort, Konstanten-Tabelle:
- `kategorie`: Quartalszahlen, Prognose, Analyst/Kursziel, Übernahme/Beteiligung, Dividende/Rückkauf, Recht/Regulierung, Personalie, Makro (EZB, Zins, Inflation, Zoll, Konjunktur), Sonstiges
- `richtung`: positiv/negativ/neutral aus Wörtern (hebt, erhöht, übertrifft, Kurssprung, Rekord / senkt, verfehlt, Gewinnwarnung, bricht ein, Absturz, Klage)
- `passt`: `true`, wenn Richtung zur Bewegung passt (Unternehmensnews zur aktienspez. Rendite, Makro/DAX-Treffer zur DAX-Rendite), `false` gegenläufig, `null` neutral
- `relevanz`: Name im Titel, Kategorie ≠ Sonstiges, passt, Top 3 je Tag
`verdikt`: `"Wahrscheinlicher Zusammenhang"` (auffällig und mind. eine passende Unternehmensnews), `"Marktbewegung"` (|DAX-Anteil| > |Aktienanteil|, Makro-Treffer oder große DAX-Änderung), `"Möglicher Zusammenhang"` (auffällig, News ohne klare Richtung), `"Im normalen Rauschen"` (nicht auffällig), `"Keine Erklärung gefunden"` (auffällig, keine News). Nie als Beweis formulieren; Zusatz in der Oberfläche: zeitlicher Zusammenhang, kein Beweis.

## Tagesbericht

Jeder Lauf (auch `--neu-bauen`) legt je Zertifikat eine Zusammenfassung jedes Handelstags ab: `daten/<ISIN>/tagesberichte.json` (Objekt `{datum: Bericht}`) und lesbar `daten/<ISIN>/tagesberichte.md` (neuester Tag oben). Berichte entstehen für alle Tage im Lauf und für Vorlauftage mit gespeicherten Schlagzeilen. Gleiches Datum wird aktualisiert (z. B. wenn Kurse nachgefüllt wurden), nichts wird gelöscht; ohne Zeitstempel, damit unveränderte Berichte keinen Commit erzeugen. Fehler hier brechen den Lauf nie ab.

Bericht: `datum`, `phase`, `zusammenfassung` (Text), `kurse` (`z_geld, basis, dax, z_pct, basis_pct, dax_pct, dz, haupttreiber, verdikt, auffaellig`), `spruenge`, `nachrichten_unternehmen` (Basiswert im Titel), `nachrichten_markt` (übrige, meist aus der DAX-Abfrage), je höchstens 3 mit `kategorie`, `richtung`, `passt`, dazu `nachrichten_gesamt` und `hinweis` („Zeitlicher Zusammenhang, kein Beweis.“). `passt` misst Unternehmensmeldungen an der Rendite der Aktie ohne Marktanteil, Marktmeldungen an der DAX-Rendite. Rangfolge: Unternehmen nach Name im Titel und Kategorie ≠ Sonstiges, Markt nach „DAX“ im Titel und Kategorie Makro; jeweils +1 für passende, −1 für gegenläufige Richtung, +1 für erkennbare Richtung. Text: Kursänderungen (Zertifikat in % und €, Aktie, DAX), Haupttreiber, Einordnung, Kurssprünge, wichtigste Meldung zur Aktie und zum Gesamtmarkt (bevorzugt eine, die nicht gegen die Bewegung läuft). `daten.json` enthält den Text je Tag als `zusammenfassung`; App (Kasten „Zusammenfassung des Tages“) und Excel („Erklärungen“, Spalte „Zusammenfassung des Tages“) zeigen ihn.

## Wochenschnitte

ISO-Woche, Mittelwert der Tageskurse z_geld, basis, dax, dazu `tage`, `von`, `bis`, Änderung des Schnitts zur Vorwoche in % (`z_vorwoche_pct`). Je Kurs zusätzlich Wochenschluss (`z_schluss`, `basis_schluss`, `dax_schluss`: letzter vorhandene Wert der Woche) und Änderung Schluss zu Vorwochenschluss (`z_woche_pct`, `basis_woche_pct`, `dax_woche_pct`); Bezug der ersten Woche ist der letzte Schluss vor `start`, ohne Vorlauf `null`. Nur Zeilen ab `start`, unvollständige Woche mit `tage < 5` kennzeichnen.

## daten.json (Vertrag zwischen Logik und Dashboard)

Gesamtobjekt (mehrere Zertifikate, Reihenfolge wie `config.json`):

```json
{"stand": "<neuester Abruf>", "repo": "besitzer/name", "konfig": "<Fingerabdruck von config.json>",
 "zertifikate": [<Objekt je Zertifikat, siehe unten>],
 "status": {"ok": true, "meldung": "", "letzter_lauf": "...", "je_zertifikat": {"<ISIN>": {"ok": true, "meldung": ""}}}}
```
`status.json` = `status` des Gesamtobjekts. Ändert sich `config.json`, baut der nächste Lauf `ausgabe/` neu, auch wenn heute schon abgerufen wurde (Vergleich über `konfig`). Je Zertifikat liegt der letzte Abrufstatus in `daten/<ISIN>/status.json`.

Objekt je Zertifikat:

```json
{
  "stand": "2026-11-09T18:40:00+01:00",
  "produkt": {"isin":"","wkn":"","name":"","emittent":"","cap":142.5,"bezug":1.0,"faellig":"2027-03-19","basis_name":"SAP","basis_isin":"","demo":true,"lauf_start":"2026-11-10","lauf_ende":"2027-01-18"},
  "aktuell": {"z_geld":140.17,"z_brief":140.67,"max_ertrag_eur":2.33,"max_ertrag_pct":1.66,"delta":0.07,"discount_pct":33.65,"cap_abstand_pct":48.5,
             "seit_start":{"bezug_datum":"2026-11-09","z_eur":0.03,"z_pct":0.02,"basis_pct":0.43,"dax_pct":1.92}},
  "fortschritt": {"tag":1,"tage_gesamt":70,"woche":1},
  "tage": [{
    "datum":"2026-11-09","phase":"vorlauf","z_geld":140.17,"z_brief":140.67,"z_quelle":"snapshot","basis":211.65,"dax":26267.19,
    "z_pct":0.12,"basis_pct":0.43,"dax_pct":1.73,"dz":0.17,"delta":0.07,"beta":1.1,"effekt_markt":0.3,"effekt_aktie":-0.2,"effekt_zeit":0.03,"effekt_rest":0.04,
    "haupttreiber":"DAX-Bewegung","auffaellig":false,"z_score":0.4,"text":"…","verdikt":"Im normalen Rauschen","zusammenfassung":"…",
    "nachrichten":[{"titel":"","quelle":"","zeit":"2026-11-09T14:09:00+01:00","url":"https://…","kategorie":"Analyst/Kursziel","richtung":"positiv","passt":true}]
  }],
  "wochen": [{"woche":"2026-W46","von":"2026-11-10","bis":"2026-11-13","tage":4,"z_schnitt":140.2,"basis_schnitt":212.0,"dax_schnitt":26200.0,"z_vorwoche_pct":null,
              "z_schluss":140.17,"basis_schluss":212.55,"dax_schluss":26771.88,"z_woche_pct":0.02,"basis_woche_pct":0.43,"dax_woche_pct":1.92}],
  "status": {"ok":true,"meldung":"","letzter_lauf":"2026-11-09T18:40:00+01:00"}
}
```
`seit_start`: letzter Schluss vor `start` bis zum letzten bekannten Kurs; ohne Vorlauf alle Felder `null`. `--neu-bauen` übernimmt `stand` aus `meta.json` (Zeit des letzten Abrufs).
`phase` = `vorlauf` (vor `start`, höchstens 30 Kalendertage anzeigen) oder `lauf`. Felder dürfen `null` sein; Dashboard muss das aushalten.

`seite.py`: ersetzt in `vorlage.html` genau den Platzhalter `/*__DATEN__*/null` durch JSON mit maskiertem `<`, `>`, `&`, U+2028, U+2029 (`<` → `<` usw.), damit Schlagzeilen kein Skript einschleusen können.

## Excel

Gesamtdatei (`schreibe_gesamt`): „Übersicht“ (eine Spalte je Zertifikat: Stammdaten, Kurs, Seit Start, Max. Ertrag, Discount, Abstand zum Cap, Handelstage, Status; darunter Quelle und Abrufzeit), dann je Zertifikat „<WKN> Tage“, „<WKN> Wochen“, „<WKN> Erklärungen“ (ohne WKN die ISIN). Einzeldatei (`schreibe`, nur Tests): Blätter: „Tageskurse“ (Datum echt, Zertifikat Geld/Brief, Basiswert, DAX, % je Tag, Phase, Delta, Theta je Tag, Implizite Vola und deren Herkunft), „Wochenschnitte“, „Erklärungen“ (Datum, Text, Verdikt, Top-Nachricht), „Info“ (Stammdaten, Quelle, Abrufzeit). Kopfzeile fixiert, Autofilter, deutsche Zahlenformate, Spaltenbreiten, nativer Linien-Chart für Zertifikat und Wochenschnitt.

## App (GitHub Pages)

`seite.yml` lädt `ausgabe/` als Pages-Seite hoch: nach jedem Lauf von „Kurse abrufen“ (`workflow_run`, auch bei rotem Lauf, dann zeigt die Seite die Störung), bei Pushes auf `ausgabe/**` und von Hand. Paketname `github-pages-<run_attempt>` (ein „Re-run“ fände sonst zwei Pakete), 15 s warten, `deploy-pages` bis zu dreimal (Pause 45 s, dann 120 s), weil GitHub ein frisch hochgeladenes Paket teils erst verzögert findet. Voraussetzung: Repo öffentlich, unter Settings → Pages die Quelle „GitHub Actions“. Service Worker: zuerst Netz, ohne Netz der zuletzt geladene Stand; neue Fassung über `CACHE` in `sw.js`.

Seite: Menü oben (je Zertifikat ein Eintrag, Suchen), Hash-Routen `#/z/<ISIN>`, `#/suche`; `#/` oder unbekannte ISIN → Startzertifikat (zuletzt gewähltes, `localStorage` `discount-tracker-start`, sonst das erste). Jede Ansicht zeigt genau ein Zertifikat, keine Vergleichstabelle. „Link teilen“ teilt `…/#/z/<ISIN>` (Teilen-Menü, sonst Zwischenablage, sonst Textfeld). Suche filtert die verfolgten Zertifikate; eine gültige WKN/ISIN fragt auf Knopfdruck den onvista-Snapshot direkt aus dem Browser ab (CORS erlaubt). „Hinzufügen anfragen“ teilt WKN und ISIN als Nachricht an den Betreiber; „Über GitHub hinzufügen (Betreiber)“ öffnet das vorbereitete Issue (nur Issues des Repo-Besitzers wirken). Skripte: `tracker/app/logik.js` (reine Logik, `node --test`), `ansicht.js` (Detailansicht), `app.js` (Menü, Routen, Teilen, Suche); `seite.py` bettet sie ein. Content-Security-Policy als Meta-Tag: Netz nur zur eigenen Seite und `api.onvista.de`.

## Zertifikat verwalten (Issue)

`zertifikat-verwalten.yml` startet bei `issues: opened/reopened`, nur wenn Autor = Repo-Besitzer (`author_association OWNER`) und der Titel mit `Zertifikat ` beginnt. Titel nur über die Umgebungsvariable `ISSUE_TITLE` an `verwalten.py`. Erlaubt: `^Zertifikat (hinzufügen|entfernen): ([A-Z0-9]{6}|[A-Z0-9]{12})$`, ISIN mit Prüfziffer. Hinzufügen: onvista-Snapshot per WKN/ISIN, nur `DISCOUNT_CERTIFICATE`, Start heute (Berlin), 10 Wochen, dann `lauf.py --isin`. Entfernen: aus `config.json`, Daten bleiben, Ausgabe neu ohne Netz. Antwort als Issue-Kommentar, bei Erfolg Issue schließen. Gleiche Concurrency-Gruppe `kurse` wie der tägliche Lauf.

## Workflow

Cron `50 16`, `10 18`, `30 19` und `40 20 * * 1-5` (UTC, also 17:50, 19:10, 20:30 und 21:40 Berlin im Winter; die späteren sind Sicherungen gegen verspätete Starts), dazu zum Nachholen `23 23 * * 1-5`, `47 1 * * 2-6`, `13 4 * * 2-6` (00:23, 02:47, 05:13 Berlin, vor Handelsbeginn) und `37 10 * * 0,6` (Wochenende, für den Freitag), dazu `workflow_dispatch`. `permissions: contents: write`, `actions/checkout@v4`, `actions/setup-python@v5` mit Python 3.12. `git add daten ausgabe`, Commit nur bei Änderung mit `daten: Kurse <datum>`, Autor github-actions[bot]. Fehlgeschlagener Abruf ⇒ `status.json` mit Meldung wird trotzdem committet, dann Job rot.

Backup nach dem Commit (auch nach rotem Abruf): `python -m tracker.backup sichern daten <worktree>/daten` in einen Worktree des Branches `kurse-backup` (immer als `refs/heads/kurse-backup` holen, der Release-Tag heißt gleich; verwaist angelegt, falls er fehlt), dazu `config.json` und `LIESMICH.md`, Commit `backup: Kurse <datum>` nur bei Änderung; danach `kurse-backup.zip` als Asset des Releases `kurse-backup` (`--clobber`). Zusammenführen: `kurse.csv` je Datum und Feld, Wert aus `daten/` geht vor, Leeres füllt das Backup; `nachrichten.jsonl` Zeilen vereinigt; `tagesberichte.json` je Datum vereinigt; übrige Dateien neuester Stand. Nichts wird gelöscht. Exit 3, wenn das Backup Tage oder Werte kennt, die `daten/` fehlen ⇒ Job rot. `wiederherstellen <backup>/daten daten` ergänzt `daten/` auf dieselbe Weise.
