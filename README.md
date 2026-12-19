# Discount-Tracker

Täglicher Kursspeicher für bis zu 10 Discount-Zertifikate, ihre Basiswerte und den DAX. Erklärt Kursänderungen regelbasiert, ohne LLM und ohne bezahlte API (0 Tokens im Betrieb). Vorgabe: `SPEC.md`.

## Einrichten (einmalig, Windows)

```
py -3 -m venv .venv
.venv\Scripts\pip install -r requirements.txt
```

## Benutzen

- `.venv\Scripts\python lauf.py` ruft heute alle Zertifikate ab (je Zertifikat höchstens ein erfolgreicher Abruf pro Tag), wertet aus und baut `ausgabe/`. `--isin <ISIN>` ruft nur eines ab. Vor Xetra-Schluss (17:35) speichert ein Lauf nur die Schlusskurse der Vortage (höchstens ein Abruf bis 17:35); die Kurse von heute holt erst ein Lauf ab 17:35.
- `.venv\Scripts\python lauf.py --neu-bauen` baut ohne Netz nur Auswertung und Ausgabe neu.
- `.venv\Scripts\python -m tracker.luecken` zeigt, ob an einem Handelstag seit dem Start Geldkurs, Basiswert oder DAX fehlt (wie das Widget; Exit 1 bei überfälligen Lücken).
- `oeffnen.bat` baut neu und öffnet `ausgabe/index.html`.
- Tests: `.venv\Scripts\python -m unittest discover -s tracker -t .` und `node --test tracker/app/logik.test.mjs`

## Zertifikate verwalten

**Für andere Nutzer:** Menü „Suchen“ → WKN oder ISIN eingeben → „bei onvista nachsehen“ → „Hinzufügen anfragen“. Das teilt WKN und ISIN per Nachricht an den Betreiber. Alle teilen sich dieselben 10 Plätze.

**Betreiber:** Gleicher Weg, dann „Über GitHub hinzufügen (Betreiber)“. Das öffnet ein vorbereitetes Issue (`Zertifikat hinzufügen: <ISIN>`); absenden genügt, dafür bei GitHub angemeldet sein. Der Workflow `zertifikat-verwalten.yml` prüft das Zertifikat bei onvista (nur Discount-Zertifikate), trägt es mit Start heute und 10 Wochen ein, holt die ersten Kurse, baut die App neu und antwortet im Issue. Entfernen geht genauso über „Entfernen“ (`Zertifikat entfernen: <ISIN>`); die Kurse bleiben unter `daten/<ISIN>/`. Nur Issues des Repo-Besitzers zählen. Kommt nach 5 Minuten kein Kommentar, das Issue schließen und wieder öffnen.

**Von Hand:** `config.json`:

```json
{"repo": "babraler/zertifikats-tracker-",
 "sprung_pct": {"z": 2, "basis": 5, "dax": 3},
 "zertifikate": [{"isin": "DE000JE3NTM6", "start": "2026-11-10", "wochen": 10, "demo": false, "basis_suchbegriff": null}]}
```

`sprung_pct` sind die Schwellen in % für den Vermerk „Kurssprung“ (global, je Zertifikat überschreibbar). Das alte Format mit nur einem Zertifikat wird weiter gelesen. Höchstens 10 Zertifikate, damit die Abrufe bei onvista klein bleiben (3 s Pause zwischen zwei Zertifikaten).

## Lücken holt der Tracker selbst nach

Fehlt an einem Handelstag seit dem Start Geldkurs, Basiswert oder DAX (ab 9:00 des nächsten Handelstags zeigt das Widget Rot), muss niemand etwas tun:

1. Jeder Lauf prüft alle Tage seit dem Start und ruft bei einer Lücke ab, auch wenn heute schon erledigt ist (höchstens stündlich). Die Emittenten liefern ganze Reihen, die Lücke schließt sich, sobald die Quelle wieder liefert. Ein zusätzlicher Lauf um 09:13 Uhr holt Lücken vom Vortag gleich nach Fristende nach.
2. Fehlt der Wert dort weiter: Ersatzquellen nur für die Lückentage (DAX und Basiswert von Yahoo Finance, Geldkurs von onvista oder der anderen Emittentenreihe).
3. Bleibt die Lücke, wird der Lauf rot (Mail von GitHub), und die geplante Claude-Prüfung (werktags 09:47 und 21:47) sucht den Kurs von Hand im Web und trägt ihn mit Quellenangabe ein. Dafür hat „Kurse abrufen“ beim manuellen Start das Feld `nachtraege` (`ISIN;DATUM;FELD;WERT;QUELLE`, mehrere durch `|`). Die Werte landen in `daten/<ISIN>/nachtrag.csv`, die kein Lauf überschreibt; jeder Lauf trägt sie in leere Felder von `kurse.csv` ein.

Damit nichts verloren geht: Vor jedem Lauf kommt aus dem Backup zurück, was `main` fehlt (19.12.2026 scheiterte ein Push an einer Zeitüberschreitung); Pull und Push versuchen es bis zu fünfmal.

## Ergebnis

`daten/<ISIN>/tagesberichte.md` (und `.json`): je Handelstag eine Zusammenfassung, was mit Zertifikat, Aktie und DAX passierte und welche Schlagzeilen es zur Aktie und zum Gesamtmarkt gab (neuester Tag oben, wird dauerhaft gespeichert und mitcommittet). Derselbe Text steht in der App unter „Zusammenfassung des Tages“ und im Excel-Blatt „Erklärungen“.

`ausgabe/index.html` (App mit Menü: je Zertifikat eine eigene Übersicht, dazu Suchen; die App öffnet das zuletzt gewählte Zertifikat; „Link teilen“ führt direkt auf ein Zertifikat, `#/z/<ISIN>`), `kurse.xlsx` (Blatt „Übersicht“ plus je Zertifikat Tage, Wochen, Erklärungen), `daten.json` (alle Zertifikate), `status.json` (Gesamtstatus plus `je_zertifikat`). Die App-Skripte liegen in `tracker/app/*.js` und werden in `index.html` eingebettet.

## App am Handy

Adresse: https://babraler.github.io/zertifikats-tracker-/ (nach dem Einrichten, siehe `app-einrichten.md`). Aktualisiert sich nach jedem Lauf selbst, auch wenn der PC aus ist. Ohne Netz zeigt die App den zuletzt geladenen Stand.

- iPhone: Adresse in Safari öffnen → Teilen → „Zum Home-Bildschirm“.
- Android: Adresse in Chrome öffnen → Menü → „App installieren“.

Lokal testen: `python -m http.server 4420 --directory ausgabe`, dann http://localhost:4420 (unter `file://` läuft der Service Worker nicht).

## GitHub Actions

`.github/workflows/taeglich.yml` läuft werktags um 09:13 (Lücken vom Vortag), 17:50, 19:10, 20:30 und 21:40 Uhr Berlin (Winterzeit; die späteren Läufe sind Sicherungen), dazu nachts um 00:23, 02:47 und 05:13 Uhr und am Wochenende um 11:37 Uhr. GitHub startet geplante Läufe teils Stunden zu spät oder gar nicht, im Nov./Dez. 2026 meist erst nachts. Das schadet nicht mehr: Die Quellen zeigen die Kurse des letzten Handelstags bis zum nächsten Handelsbeginn, und jeder Lauf bis dahin trägt Geldkurs 17:30 und Brief dieses Tages nach (am Wochenende den Freitag). Ein Lauf vor 17:35 nimmt keinen Zwischenkurs von heute und sperrt den Abend nicht; ein schon erledigter Tag kostet keinen Abruf, ein unvollständiger wird frühestens nach einer Stunde erneut versucht. Fällt eine Quelle aus (06.12.2026: Vontobel lieferte leere Kursreihen, onvista sperrte auch den DAX), erkennt der Lauf den letzten Handelstag an den Kursen der Emittenten (und am Xetra-Kalender), und bei Vontobel ersetzt der letzte Preis vor 17:30 den Schlusskurs. Der Workflow ruft ab, committet `daten` und `ausgabe` nur bei Änderung, sichert die Kurse (siehe „Backup der Kurse“) und führt danach die Tests aus, damit ein roter Test keine Tagesdaten kostet. Schlägt der Abruf oder das Backup fehl, wird der Job rot (GitHub schickt dann eine Mail). Hinweis: Im Sommer (MESZ) verschieben sich die UTC-Zeiten um eine Stunde nach vorn, die Cron-Zeiten dann je eine Stunde früher eintragen. Nach dem Laufende ruft das Skript nichts mehr ab; den Workflow dann unter Actions deaktivieren.

`seite.yml` veröffentlicht die App. GitHub findet das eben hochgeladene Paket manchmal erst nach einigen Sekunden („No artifacts named github-pages were found“, so am 03.12.2026); darum wartet der Job kurz und versucht es bis zu dreimal. Bleibt er trotzdem rot: unter Actions „App veröffentlichen“ → „Run workflow“ (oder „Re-run jobs“).

## Backup der Kurse

Die Kurse liegen doppelt, zusätzlich zu `daten/` in `main`:

1. Branch `kurse-backup`: Kopie von `daten/` und `config.json` mit eigener Historie. Wird nach jedem Lauf nur ergänzt, nie gekürzt; Tage oder Werte, die in `main` verloren gehen, bleiben dort stehen.
2. Release „Kurse-Backup“: dieselben Dateien als `kurse-backup.zip` (Repo-Seite → Releases), auch am Handy herunterladbar.

Das Release legt einen Tag mit demselben Namen `kurse-backup` an, der auf `main` zeigt. Deshalb den Branch immer ausdrücklich als `refs/heads/kurse-backup` holen; `kurse-backup` allein holt den Tag.

Vor jedem Lauf ergänzt der Workflow `daten/` automatisch aus dem Backup (nur Fehlendes). Fehlen danach trotzdem Kurse in `daten/`, die das Backup noch hat, wird der Job rot mit dem Hinweis „In daten/ fehlen Kurse“ (fehlen nur Schlagzeilen, ist es nur eine Warnung). Von Hand zurückholen (ergänzt nur Fehlendes, ändert nichts Vorhandenes):

```
git fetch origin refs/heads/kurse-backup
git worktree add ../kurse-backup FETCH_HEAD
.venv\Scripts\python -m tracker.backup wiederherstellen ../kurse-backup/daten daten
.venv\Scripts\python lauf.py --neu-bauen
```

Statt des Branches geht auch der entpackte Ordner `daten` aus `kurse-backup.zip`. Danach `daten` committen und pushen.

## Hinweise

- Datenquellen mit ehrlichem User-Agent: Vontobel-Zertifikate direkt beim Emittenten (markets.vontobel.com, Geldkurs 17:30). Basiswert (Aktie) und DAX für alle Zertifikate ebenfalls von Vontobel (Wert vor 17:30), nur ersatzweise von onvista. Übrige Zertifikate bei onvista; lehnt onvista ab, UniCredit-Zertifikate direkt bei UniCredit (onemarkets.de) und J.P.-Morgan-Zertifikate direkt bei J.P. Morgan (jpmorgan-zertifikate.de; den Hinweis der Seite bestätigt der Abruf mit Erlaubnis des Nutzers), je Geld- und Briefkurs. Lehnt auch UniCredit ab, kommt der Quote 17:30 der UniCredit-Zertifikate aus den frei veröffentlichten, verzögerten Börsendaten von gettex (seit 08.12.2026). Nur für Lücken: DAX und Basiswert von Yahoo Finance (Xetra-Schluss, seit 19.12.2026). Delta, Theta und implizite Volatilität rechnet die Auswertung selbst (Black-Scholes, an onvista geprüft), wo onvista sie nicht lieferte; App und Excel kennzeichnen sie als berechnet. Seit 04.12.2026 lehnt onvista Zertifikate und Aktien mit 429 ab, schon bei der ersten Anfrage und auch von anderen Anschlüssen (geprüft 05.12.2026); das lässt sich ohne Umgehen nicht beheben (siehe SPEC.md, „Datenquellen UniCredit und J.P. Morgan“). Bei 403/429 wird nichts umgangen: Die eine Quelle (bei onvista die Kategorie) wird in diesem Lauf nicht mehr angefragt (jede Anfrage würde die Sperre verlängern), die anderen laufen weiter, und was ankam, wird gespeichert. Nennt onvista eine Wartezeit (`Retry-After`), steht sie in der Meldung. Die Schlusskurse verpasster Tage holt der nächste erfolgreiche Lauf aus der Historie nach.
- Schlagzeilen (Google News RSS) zeigen einen zeitlichen Zusammenhang, keinen Beweis. Je Tag werden höchstens 30 gespeichert.
- Nach dem Xetra-Schluss ist der Aktienkurs im Snapshot ein Nachbörsenwert; gespeichert wird dann der Schlusskurs aus der Historie.
- Messfehler an der Nahtstelle: Tage vor dem ersten Abruf und nachgefüllte Tage nutzen den Schlusskurs der Historie, abgerufene Tage den Geldkurs. Beim Übergang landet die Differenz in „Sonstiges“.
