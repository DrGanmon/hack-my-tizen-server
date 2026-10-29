# Autostart ab Starthelfer 0.3.1

## Befund und Korrektur

Der TV startete den Webdienst bereits automatisch; der Capture-Prozess lief nach dem gemeldeten Fehlstart aber erst nach erneutem Einschalten in der UI. Der bisherige Starthelfer gab nach vier Versuchen auf. Manuelle Startfehler konnten außerdem den gespeicherten Einschaltwunsch löschen. Der Runner beendete sich nach acht fehlgeschlagenen Serververbindungen.

Korrekturen:

- Dauerhafte Prozessüberwachung statt vier einmaliger Versuche, Wiederholabstand maximal 30 Sekunden.
- Einschaltwunsch vor dem Startversuch speichern und bei vorübergehenden Fehlern beibehalten.
- Manuelles Ausschalten weiterhin respektieren; während eines Zielwechsels keine konkurrierenden automatischen Starts.
- Runner verbindet sich bei fehlendem HyperHDR weiter neu, statt nach acht Fehlern zu enden.
- Statusdatei atomar ersetzen, damit die Überwachung keine halbfertige JSON-Datei als fehlenden Prozess interpretiert.
- UI-Schalter zeigt den gespeicherten Wunsch, nicht nur den momentan laufenden Prozess.
- Autostart-Ereignisse im authentifizierten Capture-Status; zusätzlich begrenztes lokales Protokoll auf dem TV unter sdk_tools/ht-autostart.log.

## Prüfung

`make test` prüft unter anderem verspätetes SDB mit sechs Fehlern und anschließendem Erfolg, doppelte Monitorinitialisierung, Prozessabsturz, manuellen Startfehler sowie explizites Ausschalten. Die korrigierten Pakete wurden gebaut, ihre Signaturidentitäten geprüft und auf dem TV installiert.

Live wurde der Runner gezielt beendet. Der Starthelfer startete einen neuen Prozess selbstständig; sein Ereignisprotokoll bestätigt den Wiederanlauf. Zu diesem Prüfzeitpunkt wartete die Bildaufnahme noch auf von der TV-Bibliothek nutzbare Bilder. Der Prozessneustart allein ist daher kein Beleg für erfolgreichen Bildempfang nach einem Kaltstart.

## Vollständiger Neustarttest

1. Capture muss in der Oberfläche eingeschaltet sein; Host-PC-IP des Entwicklermodus bleibt 127.0.0.1.
2. Den TV vollständig neu starten. Keine HyperTizen-App und keinen Starthelfer manuell öffnen.
3. YouTube direkt auf dem TV öffnen und ein bewegtes Video abspielen.
4. Bis zu drei Minuten für den verzögerten Tizen-Dienst-/SDK-Start warten.
5. Vom Rechner `python3 tools/tv.py status` abfragen. Erwartet: enabled=true, running=true, connected=true, zunehmende accepted-Zähler und autostart.monitoring=true.

Bei disabled/enabled=false wurde der gespeicherte Einschaltwunsch deaktiviert. Bei running=true und Bildaufnahmefehlern läuft der Prozess, aber der TV liefert noch keine nutzbaren Videodaten. Bei autostart-Fehlern das Ereignisprotokoll im Status prüfen. Dieser vollständige Kaltstarttest wurde anschließend tatsächlich durchgeführt und bestanden; siehe Nachweis unten.

## Bestätigter Neustarttest am 29.10.2026

Der Nutzer startete den TV vollständig neu und öffnete nur YouTube mit laufendem Video. HyperTizen und Starthelfer wurden nicht manuell geöffnet oder aktiviert. Eine geänderte Kernel-Boot-ID bestätigt den neuen Bootvorgang.

Der Starthelfer protokollierte einen automatischen Startversuch bei Dienstlaufzeit fünf Sekunden und einen laufenden Prozess bei sechs Sekunden. Aus Prozessstartzeit und Kernel-Tickrate ergibt sich ein Runner-Start etwa 110,5 Sekunden nach dem TV-Boot. Bei der Prüfung liefen Aufnahme und Verbindung; HyperHDR hatte bereits mehr als 1700 Bilder bestätigt. WLED war aktiv und meldete den neuen HyperHDR-Server als Sender. Der Nutzer bestätigte eingeschaltete LEDs.

Damit sind automatischer Dienststart, automatischer Capture-Start und anschließender Bild-/LED-Betrieb nachgewiesen. Die beobachtete Verzögerung liegt hauptsächlich vor dem Start des Tizen-Webdienstes. Die Rohdaten einschließlich Boot-ID bleiben lokal in `.private/backups/autostart-coldboot-test.json` und werden nicht committet.
