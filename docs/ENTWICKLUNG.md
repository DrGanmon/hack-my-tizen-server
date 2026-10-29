# Nachträglich gegliederte Entwicklungshistorie

Das Repository wurde am 29.10.2026 aus dem bereits geprüften lokalen Projekt angelegt. Die Commits gliedern die dokumentierten Änderungen thematisch; sie behaupten weder ursprüngliche Commit-Zeitpunkte noch eine lückenlose Aufzeichnung aller Zwischenstände. Es wurden keine Daten rückdatiert.

## Gliederung

1. **Git-Schutz und Herkunft**: Freigabeliste in .gitignore, Pre-Commit-Guard, Geheimnisprüfung, lokale Sicherheitsprüfung und Lizenzen.
2. **Capture-Grundlage**: separater .NET-3.1-Runner für Tizen 6; PPI-Aufnahme, NV12-/RGB-Verarbeitung, PNG-Übertragung, Wiederanlauf, Messungen und lokale Aufzeichnung. Die Grundlage verwendet noch den zuvor eingesetzten festen Bildschirmaufnahme-Modus und keine konfigurierbare Aufnahmerate.
3. **Korrektur der regelmäßigen Stillstände**: Wahl des Videopfades über ht-capture-mode.txt sowie Begrenzung der Aufnahme über ht-capture-fps.txt. Der dokumentierte Vorher-/Nachher-Unterschied wird als eigener Commit erhalten. Das getestete Geräteprofil liegt privat: VideoPost-Modus 1 und Zielrate 20 FPS; das vollständige Bild bleibt erhalten.
4. **TV-Integration**: Starthelfer, Fernbedienungs-UI, lokale SDK-Kommunikation und vorhandene optionale Payload-Quellen samt UI-/SDK-Tests. Im getesteten Betrieb wurde kein UID-0-Root-Agent aktiviert.
5. **Reproduzierbarer Build und Einrichtung**: lokale Offline-Toolchain, private Signaturzuordnung, Build-/Paketprüfung, Erstinstallation, Aktualisierung und HyperHDR-Sicherung. Die Binärpakete, Zertifikate, Schlüssel, lokalen Einstellungen und Toolchains bleiben außerhalb der Git-Historie.
6. **Betriebs- und Einrichtungsdokumentation**: bewährtes YouTube-Profil, Wechsel auf den Intel-HyperHDR-Server, privater Datenbestand und noch offene Kaltstartvalidierung.

## Wesentliche Erkenntnisse

- Erfolgreiche Capture-Aufrufe und hohe Übertragungsraten beweisen keine fortlaufend neuen Videobilder.
- Lokale 30-Sekunden-Aufnahmen des Spielstreams zeigten anfangs etwa alle zehn Sekunden 1–2 Sekunden Stillstand. Das war bereits vor der Netzwerkübertragung sichtbar.
- VideoPost zusammen mit begrenzter Aufnahmerate beseitigte die regelmäßigen langen Standbilder im anschließenden 60-Sekunden-Test; vom Nutzer am Fernseher bestätigt. Einzelne kurze Ausreißer blieben möglich.
- Kleinere native Aufnahmeanforderungen lieferten einen Ausschnitt und wurden verworfen. Die Vollbildanforderung bleibt 960 × 540; die Übertragung verwendet 64 × 36.
- Der abschließende Quelle-Test betraf YouTube direkt auf dem Samsung-TV. Er ist keine neue allgemeine HDMI-/HDR-Freigabe.
- Das HyperHDR-Ziel wurde anschließend auf den Intel-Server umgestellt. LED-Zuordnung und zuletzt aktiver Zustand wurden übernommen; die Raspberry-Ausgabe ist deaktiviert.

Aktuelle Geräteadressen, Zertifikate, Kennwörter, Token, signierte WGT-Dateien und vollständige Sicherungen sind absichtlich nicht Bestandteil der Commits. Sie liegen lokal in den ignorierten Bereichen; siehe README.md und SECURITY.md.
