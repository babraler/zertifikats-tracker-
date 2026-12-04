# Kurse-Backup

Automatische Zweitkopie von `daten/` und `config.json` aus `main`, nach jedem Lauf von „Kurse abrufen“.
Wird nur ergänzt: Tage oder Werte, die in `main` fehlen, bleiben hier stehen. Jeder frühere Stand
liegt in der Historie dieses Branches. Dieselben Dateien liegen als `kurse-backup.zip` im Release
„kurse-backup“.

Wiederherstellen (im Repo-Ordner auf `main`), ergänzt nur Fehlendes, ändert nichts Vorhandenes:

    git fetch origin refs/heads/kurse-backup
    git worktree add ../kurse-backup FETCH_HEAD
    python -m tracker.backup wiederherstellen ../kurse-backup/daten daten
    python lauf.py --neu-bauen
