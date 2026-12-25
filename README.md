# Cut Tracker

Eigenständige Web-App (PWA) für die Definitionsphase: Gewicht, Schritte, Kalorien, Protein, Training.
Kein Build, kein Server. Die Einträge liegen im Speicher des Geräts und auf Wunsch zusätzlich im eigenen Google Sheet.

- Lokal starten: `python3 -m http.server 8000`, dann http://localhost:8000
- Veröffentlichen: den Ordner auf einen statischen Webspace mit HTTPS legen
- iPhone: Adresse in Safari öffnen, Teilen, „Zum Home-Bildschirm“. Das Backup danach in der installierten App einspielen, denn sie hat einen eigenen Speicher
- Google Sheet: `sheet-sync.gs` im Sheet unter Erweiterungen, Apps Script einfügen, als Web-App bereitstellen (Ausführen als: Ich, Zugriff: Jeder) und die Adresse in der App unter „Ziele“ eintragen. Die Adresse ist geheim und gehört nicht in diesen Ordner
- Nach Änderungen: Versionsnummer in `sw.js` hochzählen und nach `main` und `gh-pages` pushen (`gh-pages` ist die veröffentlichte Fassung)

Backups enthalten persönliche Daten und gehören nicht in diesen Ordner.
