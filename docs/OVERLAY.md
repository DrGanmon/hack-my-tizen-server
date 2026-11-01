# Systemweites Overlay: erster Nachweis

Auf dem vorhandenen QN85A/Tizen 6 wurde ein natives EFL-Benachrichtigungsfenster über einer laufenden Netflix-Wiedergabe angezeigt. Der Nutzer bestätigte Sichtbarkeit und ununterbrochene Wiedergabe. Der Prozess lief als SDK-Benutzer UID 901, Gruppe display, Smack-Kontext System. Kein neuer Root-Versuch, keine App-Installation und keine Änderung der Wiedergabe waren nötig.

Verwendet wurden Elementary/Evas, Wayland-SHM, Fensterart 12 und `efl_util_set_notification_window_level(..., 40)` mit Rückgabecode 0. Das transparente 1920×1080-Fenster zeichnet nur oben rechts einen Testbanner. Fokus wird übersprungen, der Eingabebereich ist leer. Ecore beendet die Anzeige nach fünf Sekunden; ein separater Thread beendet den Prozess spätestens nach neun Sekunden. Nach Ende schließt die Wayland-Verbindung das Fenster. Der Diagnoseprozess übernimmt keine App-Steuerung.

Quellcode: `src/diagnostics/overlay/OverlayProbe.cs`. Die Signaturen und der grundlegende Fensteransatz wurden aus dem Unlicense-Projekt chris-ritsen/samsung-tv-root, Datei `payloads/qn90f/Qn90fEflTextOverlayProbe.cs`, abgeleitet. Der hier erfolgreiche Test wurde an Tizen 6 angepasst. Der fremde Code behauptet nur QN90F-Unterstützung; der lokale Live-Test liefert den separaten Nachweis für dieses Gerät.

## Grenzen

Bestätigt sind ein statisches Grafik-/Textfenster über Netflix und dessen selbstständiges Schließen. HDMI, YouTube, Kamerabilder, Video-Dekodierung, Ton und interaktive Fenster sind damit noch nicht getestet. SDK-Gruppenrechte und das Vorhandensein der Bibliotheken allein sind keine allgemeine Kompatibilitätszusage. Die EFL-Protokolle enthalten Warnungen über SDK-Konfigurationspfade und einen internen Safety-Check; der Test lief dennoch mit Exitcode 0. Keine System-Konfigurationsdateien wurden dafür geändert.

## Erneuter Test

Vor jedem Lauf zwingend AGENTS.md beachten: aktuelle Quelle/App und Wiedergabezustand erfassen, Zustimmung zum Testfenster und gegebenenfalls Wiederherstellung einholen. Nicht automatisch im Rahmen allgemeiner Tests ausführen. Nicht `tv.py update` verwenden: das Produktionspaket braucht keine Änderung.

Mit dem lokalen .NET-SDK und privaten Offline-Paketen das Diagnoseprojekt als netcoreapp3.1 bauen. DLL, deps.json und runtimeconfig.json über den vorhandenen authentifizierten Staging-Endpunkt übertragen und nach ausdrücklicher Zustimmung mit dem bestehenden SDK-Zugang starten. Keine dauerhafte Installation. Keine erweiterte Berechtigung vorweg anfordern: der bestätigte Lauf funktionierte ohne Root.

Der Prozess muss `OVERLAY_SHOWN`, `OVERLAY_CLOSED` und Exitcode 0 melden; anschließend Sichtbarkeit und laufende Wiedergabe vom Nutzer bestätigen lassen. Falls die Wiedergabe verdrängt wurde, die vereinbarte Quelle/App wiederherstellen. Danach nur die eigenen Diagnose-Artefakte entfernen. Die privaten Vorher-/Nachher-Statusdaten und Testprotokolle bleiben unter `.private/backups/overlay-preflight-*/` und werden nicht committed.

## Animiertes Assistenten-Symbol ohne Kasten (vorbereitet, 31.10.2026)

`OverlayProbe.dll --logo`: gleiches transparentes Benachrichtigungsfenster (Fensterart 12, Ebene 40, kein Fokus, keine Eingaben), aber ohne Kasten und Text. Unten rechts (Mitte 1770/930) ein Haus-Symbol in HA-Blau (24/188/242) mit weißem „Schaltkreis“ und drei nach außen laufenden, ausblendenden Wellen (Evas-Polygone, Farben vormultipliziert, ca. 30 Bilder/s über `ecore_timer`). Anzeige 6 s, Watchdog 12 s; Log `LOGO_SHOWN`/`LOGO_CLOSED frames=… seconds=…`. HA-ähnliches Symbol, nicht das Originallogo. Auf dem TV gezeigt (31.10.2026, vom Nutzer selbst gestartet mit `tools/show_logo.py`, das nur die drei Probe-Dateien überträgt, 6 s anzeigt und danach aufräumt): `LOGO_SHOWN`, `LOGO_CLOSED frames=181 seconds=6.0` (30 Bilder/s), Exitcode 0, keine Dateien zurückgeblieben, HyperTizen vorher/nachher PID 23992 verbunden. Der Nutzer sah das Symbol unten rechts; YouTube lief unverändert weiter. Die `ERR<…>`-Zeilen von `ecore_evas`/`ecore_wl2` zur Fenstergeometrie 1920×1080 sind Statusmeldungen, kein Fehlschlag.

## Status-Symbole für den Assistenten (vorbereitet)

`src/diagnostics/overlay/AssistantIcon.cs` ist eine eigenständige Klasse (eigene Evas-Imports) für Overlays: HA-ähnliches Haus mit zustandsabhängiger Farbe und Animation, ohne Text. Zustände: **Zuhören** (HA-Blau, Wellen nach außen), **Denken** (Violett, umlaufende Punkte), **Antworten** (Grün, Pegelbalken links neben dem Haus), **Fehler** (Rot, „!“ statt Schaltkreis, langsames Blinken), sowie verborgen. `Set(state, now)` schaltet um, `Tick(now)` animiert (etwa 30-mal je Sekunde aus einem Ecore-Timer). Demo: `OverlayProbe.dll --states` zeigt die vier Zustände je 3 s (12 s, Watchdog 16 s); `tools/show_logo.py --states` überträgt, startet einmal und räumt auf. Lokal gebaut; auf dem TV noch nicht gezeigt.

## Benachrichtigungen und Klingel (1.11.2026)

- **Regeln** (`notifications` in `ht-voice-settings.json`, Einrichtungsseite `~/notifications`, max. 30): Entität, Zielzustand oder `attr:<Attribut>`, Titel (≤ 60), Text (≤ 100, `{state}`), Symbol (`info`, `lock`, `unlock`, `fish`, `washer`, `dryer`, `dishwasher`, `oven`, `bell`), Dauer 3–60 s. Erster Zustand nach dem Verbinden sowie `unavailable`/`unknown` lösen nie aus.
- **Beobachtung:** eine WebSocket-Verbindung (`subscribe_entities`, keine Admin-Rechte) für alle Regel-Entitäten und die Klingel; neu abonniert, sobald sich die Regeln ändern.
- **Karten:** `CardArt` rastert abgerundete Karten mit Schatten, Verlauf, Farbleiste und dem Home-Assistant-Haus mit „i“-Abzeichen (vormultipliziertes ARGB, 4×4-Abtastung, je Symbol zwischengespeichert); Text per Evas. Unten rechts über dem Sprachsymbol gestapelt (neueste unten, höchstens drei), 300 ms Einschieben, 400 ms Ausblenden. Entwurfsprüfung am Rechner: `EchoProbe.dll --card-preview <ordner>`.
- **Klingel:** Livebild (go2rtc-MJPEG, sonst HA-Einzelbilder) in derselben Kartenoptik mit Kopfzeile, Seitenverhältnis erhalten (max. 640×560), „Okay Nabu, stopp“ blendet aus.
- **Testauslöser** (nur mit Freigabe): `sdk_tools/ht-notify.test` (Zeilen `Titel|Text|Symbol`), `sdk_tools/ht-doorbell.test`.
- Am TV (1.11., freigegeben, YouTube lief): drei Testkarten und Klingelbild vom Nutzer gesehen und für gut befunden.
