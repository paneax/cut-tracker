# Cut Tracker

Eigenständige Web-App (PWA) für die Definitionsphase: Gewicht, Schritte, Kalorien, Protein, Training.
Kein Build, kein Server, kein Konto. Alle Einträge bleiben im Speicher des Geräts.

- Lokal starten: `python3 -m http.server 8000`, dann http://localhost:8000
- Veröffentlichen: den Ordner auf einen statischen Webspace mit HTTPS legen
- iPhone: Adresse in Safari öffnen, Teilen, „Zum Home-Bildschirm“. Das Backup danach in der installierten App einspielen, denn sie hat einen eigenen Speicher
- Nach Änderungen: Versionsnummer in `sw.js` hochzählen

Backups enthalten persönliche Daten und gehören nicht in diesen Ordner.
