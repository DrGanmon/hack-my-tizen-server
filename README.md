# hack-my-tizen: Samsung-TV (Tizen 6) mit Ambilight, Sprachassistent und Home Assistant

Eigene Erweiterungen für den Samsung QE65QN85AATXXH (QN85A, Tizen 6.0), aufgebaut als **hack-my-tizen-Server mit
Plugins**. Ursprung ist HyperTizen (Bildaufnahme → HyperHDR); daraus sind ein Plugin-Server, ein gemeinsames Overlay
und weitere Plugins geworden. Architektur und Schnittstellen: **`docs/ARCHITECTURE.md`**.

## Aktueller Aufbau

```
hack-my-tizen-Server (WGT „HyperTizen Starthelfer“, Node.js, Port 8097)
├─ Kern: Anmeldung, Plugin-Verwaltung (signierte Pakete), Supervisor, Einstellungen, Secret-Broker, Ereignisse
├─ Overlay-Kern (eigener Prozess): Sprachsymbol, Infokarten, Bild-Panels oben rechts
├─ Weboberfläche http://<TV-IP>:8097/hmt – je Plugin ein Tab (Schalter, Einstellungen, Live-Protokoll)
└─ /capture/* für die HyperTizen-UI-App (über das Plugin ambilight)

Plugins (einzeln installierbar, .hmtp-Pakete)
├─ ambilight      TV-Bild → HyperHDR → WLED „TV Light“ (SDR/PQ/HLG automatisch)
├─ homeassistant  HA-Verbindung, Benachrichtigungsregeln, Klingel mit Livebild (go2rtc)
└─ voice          Mikrofon + Echo-Unterdrückung, Wake-Word auf dem TV (openWakeWord), Home-Assistant-Assist
```

- **ambilight:** Capture-Modus 1 / VideoPost, Ziel 20 Bilder/s, Aufnahme 960 × 540, SDR als 64 × 36 PNG an
  HyperHDR (Priorität 99), HDR als NV12/YUV über FlatBuffers mit getrennten PQ-/HLG-Tabellen (`docs/HDR.md` in
  hmt-plugin-ambilight). Der Runner läuft unter dem Prozessnamen `/usr/bin/tzcapturesample`, den Samsungs Aufnahmebibliothek verlangt.
- **voice:** Aktivierungswort wählbar (Okay Nabu, Hey Jarvis, Alexa, Hey Mycroft, Hey Rhasspy oder eigenes
  `.tflite`-Modell als Upload), Erkennung vollständig auf dem TV; danach Spracherkennung, Agent und Antwort über die
  gewählte Home-Assistant-Pipeline. Die laufende App wird während der Antwort abgesenkt; „… stopp“ beendet Antwort,
  Zuhören oder Klingelbild. Details: `docs/WAKE-ON-DEVICE.md` in hmt-plugin-voice.
- **homeassistant:** eine WebSocket-Verbindung zu Home Assistant; frei konfigurierbare Regeln (Zustand, Attribut,
  Ereignis, Termin wie Müllabfuhr) erzeugen Karten; die Klingel zeigt das Kamerabild (go2rtc-MJPEG). Regeln lassen
  sich auf der Seite als JSON exportieren und importieren. Details: `docs/OVERLAY.md`.
- **Sicherheit:** Plugins sind signiert (Ed25519, Schlüssel unter `private/signing/`), laufen mit eigenem
  Prozess-Token und erreichen Geheimnisse (HA-Token, go2rtc-Passwort) nur über den Secret-Broker im privaten Speicher
  des Servers. KI-Schlüssel bleiben in Home Assistant.

Die tatsächlichen Adressen und das Geräteprofil stehen in **`private/settings.json`**.

## Repositories und Arbeitsordner

Dieses Repository enthält den **Server**. Die Plugins und die gemeinsamen Bausteine liegen in eigenen Repositories,
die nebeneinander in einem Arbeitsordner stehen (`.hmt-workspace`, siehe README von hmt-sdk):

| Repository / Ordner | Inhalt | Für Git vorgesehen? |
|---|---|---|
| `hack-my-tizen-server/` (dieses) | Server (`src/helper`), Overlay-Kern (`src/core`), HyperTizen-UI-App (`src/ui`), optionale Root-Payload (`src/optional-root`), Overlay-Test (`src/diagnostics/overlay`), Bau- und TV-Werkzeuge, Tests | Ja |
| `hmt-sdk/` (hier als Submodul `sdk/`) | Plugin-Client, Overlay-Symbol, Bau-/Signier-/TV-Werkzeuge, Commit-Schutz | Ja |
| `hmt-plugin-ambilight/`, `hmt-plugin-homeassistant/`, `hmt-plugin-voice/` | je ein Plugin mit Quellen, Bauwerkzeug und Doku | Ja |
| `private/` | Signaturen, Kennwortdateien, API-Schlüssel, echte Einstellungen, Sicherungen, Übergabenotizen | **Nein** |
| `local/` | .NET SDK, NuGet-Cache, Python-Bibliotheken, Build-Staging, Logs, Forschungsdaten, Plugin-Pakete (`local/plugins/*.hmtp`) | **Nein** |
| `dist/` | Signierte WGT-/TPK-Dateien und Prüfsummen | **Nein** |

`private/`, `local/` und `dist/` liegen außerhalb aller Repositories und haben Modus 700.

**Signierte WGT-Dateien enthalten die lokalen API-Schlüssel.** Sie sind ebenfalls privat und werden ignoriert. `.gitignore` gibt nur die vorgesehenen öffentlichen Projektteile frei und schließt Schlüssel-/Signatur-/Build-Dateien zusätzlich unabhängig vom Verzeichnis aus.

Prüfung vor jedem Commit:

```sh
python3 sdk/tools/git_guard.py --public
python3 sdk/tools/security_audit.py
```

Der zusätzliche Pre-Commit-Guard ist in diesem Repository aktiviert. Nach einem Klonen bzw. bei einer neuen lokalen Git-Einrichtung erneut aktivieren:

```sh
git submodule update --init                # SDK nach dem Klonen holen
python3 sdk/tools/git_guard.py --install
python3 sdk/tools/git_guard.py --staged
```

Der Guard prüft auch versehentlich in Quellcode kopierte bekannte lokale Schlüssel. `.gitignore` entfernt keine bereits getrackten Dateien aus einer bestehenden Historie; siehe `SECURITY.md`. Das Sicherheitsaudit verwendet einen temporären Git-Index und verändert den regulären Index nicht. Die nachträglich aufgebaute Commit-Historie ist in `docs/ENTWICKLUNG.md` eingeordnet.

## Voraussetzungen und lokaler Neubau

Auf diesem Linux-x64-Rechner werden **Python 3** und **Node.js** benötigt. Das verwendete **.NET SDK 8.0.427**, der NuGet-Cache mit **Tizen.NET.SDK 1.1.9** und den .NET-3.1-Referenzpaketen sowie die Python-Abhängigkeiten liegen bereits unter `local/`. Der TV besitzt die benötigte .NET-3.1-Laufzeit.

```sh
cd hack-my-tizen-repos/hack-my-tizen-server
make test
python3 tools/build.py
python3 tools/verify_packages.py
```

Der Build läuft mit dem mitgelieferten Cache und deaktivierten NuGet-Feeds, also ohne Paket-Download und ohne Abhängigkeit vom ursprünglichen Codex-Arbeitsordner. Auf einem anderen Betriebssystem bzw. einer anderen CPU muss das lokale SDK durch ein passendes SDK ersetzt werden. Die eigentlichen TV-Payloads sind Framework-abhängige .NET-3.1-Assemblies.

Plugins baut jedes Plugin-Repository selbst (`python3 tools/build.py` dort, Ergebnis `local/plugins/<id>-<version>.hmtp`,
geprüft mit dem Paket-Parser dieses Servers). Der Signierschlüssel wird einmalig mit
`python3 sdk/tools/build_plugin.py --init-key` angelegt.

Ergebnis:

- `dist/HyperTizen-Starthelfer.wgt`
- `dist/HyperTizen-Tizen6-UI.wgt`
- `dist/SHA256SUMS.json`
- `local/stage/profile/` mit den zu installierenden TV-Profilwerten

Die Quellen bleiben frei von echten Schlüsseln. Erst im ignorierten Build-Staging werden Schlüsseldateien und die UI-Konfiguration eingesetzt. Kennwörter werden aus privaten Dateien gelesen und nicht als Kommandozeilenargumente übergeben. Build-Logs werden bereinigt und privat abgelegt. Funktionaler Neubau ist getestet; bitidentische signierte Archive werden wegen Signatur-/ZIP-Zeitstempeln nicht zugesichert.

## Signaturen und Zugriffsschlüssel

Die tatsächlich verwendeten Dateien liegen unter `private/signing/`; die Zuordnung steht in `private/settings.json`:

- `author.p12` und `author-password.txt`: die bestehende Autoridentität. Bei dieser Installation wurde das **SDK-Test-Autorzertifikat** verwendet, kein neu erzeugtes persönliches Autorzertifikat. Für Updates derselben installierten Apps muss die Autoridentität passen.
- `samsung-partner-distributor.p12` und zugehörige Kennwortdatei: das für den Starthelfer verwendete Samsung-Partner-Distributorzertifikat.
- `ui-distributor.p12` und zugehörige Kennwortdatei: das bisher für die UI verwendete SDK-Distributorzertifikat.
- `private/signing-manifest.json`: SHA-256-Prüfsummen der abgelegten Signaturdateien.

Die beiden getrennten Starthelfer-Schlüssel liegen in `private/secrets/`: Der Capture-Schlüssel ist für die UI gedacht, der Control-Schlüssel ermöglicht Wartungsaktionen und gehört nicht in die UI. Das aktuelle HyperHDR-Administratorkennwort liegt ebenfalls nur dort. Ein ursprünglicher Quellcode-Snapshot und Konfigurationssicherungen sind unter `private/archive/` bzw. `private/backups/` abgelegt.

Zertifikate können ablaufen und Samsung-Distributorzertifikate können an TV/DUID gebunden sein. Für einen anderen TV ggf. über das eigene Samsung-Konto ein passendes Zertifikat erzeugen. Kennwörter ausschließlich in den privaten Dateien anpassen.

## Vorhandenen TV aktualisieren

Alle Eingriffe am TV nur nach den Regeln in `AGENTS.md` (vorher Zustand erfassen und Freigabe einholen).

```sh
python3 tools/tv.py update-helper     # Server (Starthelfer) neu installieren; räumt alte Prozesse auf
python3 tools/tv.py status
```

Plugins installiert und konfiguriert man auf **`http://<TV-IP>:8097/hmt`** (Tab „Kern“ → Plugin installieren, dann
im Plugin-Tab Schalter, Einstellungen und Geheimnisse) oder per API (`POST /plugins/install` mit dem Paket,
`POST /plugins/<id>/settings`, `POST /plugins/<id>/enable`, TV-Schlüssel als Bearer-Token). Das voice-Paket enthält die
Wake-Word-App und installiert sie mit. `tools/tv.py configure|start|stop` wirken über `/capture/*` auf das Plugin
ambilight.

## Erstinstallation nach Zurücksetzen des TV

1. `private/settings.json`, Zertifikate und Schlüssel prüfen. Nur für den eigenen, autorisierten TV verwenden.
2. TV und Rechner im lokalen Netz verbinden. Unter **Apps → 1 2 3 4 5** den Entwicklermodus einschalten und als Host-PC-IP zunächst die LAN-IP dieses Rechners eintragen; TV neu starten.
3. `python3 tools/build.py` ausführen.
4. Beide WGTs aus `dist/` des Arbeitsordners mit `sdb` aus Tizen Studio installieren (`sdb connect <TV-IP>`, dann `sdb install <Datei>.wgt`). Dieser Weg ist mit der neuen Struktur noch nicht erneut durchgespielt.
5. Am TV die Host-PC-IP auf **127.0.0.1** ändern, TV neu starten und **HyperTizen Starthelfer** öffnen.
6. `python3 tools/tv.py configure` ausführen. Anschließend in **HyperTizen Tizen 6** den Status prüfen und zur eigentlichen Videoquelle zurückkehren.
7. In HyperHDR die passende private Konfigurationssicherung importieren, falls dort noch keine Einrichtung vorhanden ist. Aktiv ist **TV Light**, Priorität 99 von HyperTizen. Die Instanzen „tv board“ und „nanoleafs“ waren beim Umzug gestoppt und wurden so belassen.
8. Kontrollieren, dass WLED den neuen HyperHDR-Server als Sender zeigt. Den alten Raspberry nur als Sender reaktivieren, wenn die Ausgabe des neuen Servers vorher ausgeschaltet wurde.

Der lokale SDK-Startweg ist ein privilegierter Entwicklerzugriff. Im produktiv getesteten Aufbau wurde **kein UID-0-Root-Agent gestartet**. Die optionalen ArchiveRoot-/RootAgent-Payloads sind enthalten, weil sie zum vorhandenen Helper-Paket gehören; sie werden mitgebaut, aber nicht automatisch aktiviert. Die früheren Debloat-/Root-Endpunkte sind keine notwendigen Einrichtungsschritte.

## Autostart und Grenzen

Der Server (Starthelfer) ist mit `on-boot=true` und `auto-restart=true` registriert und startet den Overlay-Kern und
alle aktivierten Plugins; der Supervisor überwacht Heartbeats und startet ausgefallene Prozesse mit wachsender Wartezeit
neu. Nach einem Server-Update beendet er zuerst die Prozesse der vorherigen Instanz. Ein Kaltstart des TV mit der neuen
Struktur ist noch zu beobachten (frühere Messung: Dienst ~110 s nach dem Boot, siehe `docs/AUTOSTART.md`).

Grenzen: Im echten Standby startet der TV das Hauptsystem neu, eigene Prozesse laufen dort nicht (`docs/AUDIO-STANDBY.md` in hmt-plugin-voice).
Der Hardware-Videoplayer verdrängt die Wiedergabe der Vordergrund-App, daher zeigt die Klingel MJPEG im Overlay.
Kleinere native Aufnahmeanforderungen liefern einen Bildausschnitt statt einer Verkleinerung: **960 × 540 beibehalten.**

## Diagnose und Hintergrund

Im Repository **hmt-plugin-voice**: Mikrofon, TV-Tonreferenz und Echo-Unterdrückung (`docs/AUDIO-MICROPHONE.md`,
`docs/AUDIO-CHANNELS.md`, `docs/AUDIO-AEC*.md`), Wake-Word auf dem TV (`docs/WAKE-ON-DEVICE.md`), Standby
(`docs/AUDIO-STANDBY.md`) und private Samsung-Schnittstellen (`docs/PRIVATE-VOICE-APIS.md`); HDR in
**hmt-plugin-ambilight** (`docs/HDR.md`). TensorFlow Lite, XNNPACK, openWakeWord-Modelle und das Referenzpaket werden nur lokal
unter `local/` geladen bzw. gebaut und nicht im Repository verteilt; Lizenzbedingungen vor einer Weitergabe prüfen.

## Herkunft

- HyperTizen: <https://github.com/reisxd/HyperTizen> – GPL-3.0, `LICENSE`.
- Vetro: <https://github.com/andrearicci93/vetro> – MIT, `licenses/VETRO-LICENSE`.
- Samsung-TV-Root-Payloads: <https://github.com/chris-ritsen/samsung-tv-root> – Unlicense, `licenses/ROOT-UNLICENSE`.
- PPI-Layout-Referenz: <https://github.com/rpf16rj/q80a-debloat>.
