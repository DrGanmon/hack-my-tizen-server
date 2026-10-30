# Samsung-TV: HyperTizen / Tizen 6 und HyperHDR

Dieser Ordner enthält den reproduzierbaren Stand vom **29.10.2026** für den Samsung QE65QN85AATXXH (QN85A, Tizen 6.0), einschließlich der tatsächlich verwendeten Signaturdateien, Zugriffsschlüssel und einer lokalen Build-Umgebung. Die Entwicklungsschritte sind nachträglich in thematischen Commits dokumentiert; die Commit-Zeitpunkte entsprechen der Repository-Anlage.

## Aktueller Aufbau

TV → HyperHDR auf dem Intel-Server → WLED „TV Light“.

Die tatsächlichen IP-Adressen und das Geräteprofil stehen in **`.private/settings.json`**. Der bisherige Raspberry Pi ist als Ausgabegerät deaktiviert und für diesen Aufbau nicht mehr erforderlich. Echte Netzwerkadressen stehen nur im privaten Profil und in den privaten Sicherungen.

Bewährtes Profil für **YouTube direkt auf dem TV**:

- Capture-Modus **1 / VideoPost**, Aufnahmeziel **20 FPS**.
- Vollständige Aufnahmeanforderung **960 × 540**, danach für SDR Reduktion auf **64 × 36** und PNG-Übertragung an HyperHDR, Priorität **99**. Für HDR gibt es einen umschaltbaren NV12-Pfad mit **256 × 144** über Port 19400; siehe `docs/HDR.md`. Die native HDR-/SDR-Erkennung wählt auf dem geprüften TV automatisch den Übertragungsweg; eine zusätzliche, mit Testclips geprüfte Abfrage zeigt SDR, HDR10/PQ oder HLG an. Das HDR-Farbprofil bleibt eine empirische Capture-Korrektur.
- LED-Zuordnung, Farbverarbeitung und ggf. Glättung erfolgen in HyperHDR. Glättung war zum Zeitpunkt des Serverumzugs deaktiviert und wurde so übernommen.
- TV-Entwicklermodus: **Host-PC-IP 127.0.0.1** für den laufenden lokalen Starthelfer.

Die frühere Bildschirmaufnahme zeigte ungefähr alle zehn Sekunden 1–2 Sekunden lange Standbilder. VideoPost zusammen mit begrenzter Aufnahmerate beseitigte diese regelmäßigen Hänger im Test. Ein 60-Sekunden-Test und die Nutzerbeobachtung bestätigten das. Einzelne kurze Aufnahmeausreißer sind weiterhin möglich. Diese Aussage gilt für das getestete YouTube-Szenario, nicht pauschal für alle TV-Apps, HDMI-Signale oder HDR-Inhalte.

## Ordner und Git-Schutz

| Bereich | Inhalt | Für Git vorgesehen? |
|---|---|---|
| `src/` | Capture-Runner, Starthelfer, UI, gemeinsamer Code; optionale Root-Payload-Quellen | Ja |
| `tools/`, `tests/`, `config/`, `licenses/`, `docs/` | Build, Einrichtung, Tests, öffentliche Vorlagen, Lizenzen | Ja |
| `.private/` | Signaturen, Kennwortdateien, API-Schlüssel, echte Einstellungen, HyperHDR-Sicherungen | **Nein** |
| `.local/` | .NET SDK, NuGet-Cache, Python-Bibliotheken, Build-Staging, Logs | **Nein** |
| `dist/` | Signierte WGT-Dateien und Prüfsummen | **Nein** |

**Signierte WGT-Dateien enthalten die lokalen API-Schlüssel.** Sie sind ebenfalls privat und werden ignoriert. `.gitignore` gibt nur die vorgesehenen öffentlichen Projektteile frei und schließt Schlüssel-/Signatur-/Build-Dateien zusätzlich unabhängig vom Verzeichnis aus.

Prüfung vor jedem Commit:

```sh
python3 tools/git_guard.py --public
python3 tools/security_audit.py
```

Der zusätzliche Pre-Commit-Guard ist in diesem Repository aktiviert. Nach einem Klonen bzw. bei einer neuen lokalen Git-Einrichtung erneut aktivieren:

```sh
python3 tools/git_guard.py --install
python3 tools/git_guard.py --staged
```

Der Guard prüft auch versehentlich in Quellcode kopierte bekannte lokale Schlüssel. `.gitignore` entfernt keine bereits getrackten Dateien aus einer bestehenden Historie; siehe `SECURITY.md`. Das Sicherheitsaudit verwendet einen temporären Git-Index und verändert den regulären Index nicht. Die nachträglich aufgebaute Commit-Historie ist in `docs/ENTWICKLUNG.md` eingeordnet.

## Voraussetzungen und lokaler Neubau

Auf diesem Linux-x64-Rechner werden **Python 3** und **Node.js** benötigt. Das verwendete **.NET SDK 8.0.427**, der NuGet-Cache mit **Tizen.NET.SDK 1.1.9** und den .NET-3.1-Referenzpaketen sowie die Python-Abhängigkeiten liegen bereits unter `.local/`. Der TV besitzt die benötigte .NET-3.1-Laufzeit.

```sh
cd /pfad/zum/tv-projekt
make test
python3 tools/build.py
python3 tools/verify_packages.py
```

Der Build läuft mit dem mitgelieferten Cache und deaktivierten NuGet-Feeds, also ohne Paket-Download und ohne Abhängigkeit vom ursprünglichen Codex-Arbeitsordner. Auf einem anderen Betriebssystem bzw. einer anderen CPU muss das lokale SDK durch ein passendes SDK ersetzt werden. Die eigentlichen TV-Payloads sind Framework-abhängige .NET-3.1-Assemblies.

Ergebnis:

- `dist/HyperTizen-Starthelfer.wgt`
- `dist/HyperTizen-Tizen6-UI.wgt`
- `dist/SHA256SUMS.json`
- `.local/stage/profile/` mit den zu installierenden TV-Profilwerten

Die Quellen bleiben frei von echten Schlüsseln. Erst im ignorierten Build-Staging werden Schlüsseldateien und die UI-Konfiguration eingesetzt. Kennwörter werden aus privaten Dateien gelesen und nicht als Kommandozeilenargumente übergeben. Build-Logs werden bereinigt und privat abgelegt. Funktionaler Neubau ist getestet; bitidentische signierte Archive werden wegen Signatur-/ZIP-Zeitstempeln nicht zugesichert.

## Signaturen und Zugriffsschlüssel

Die tatsächlich verwendeten Dateien liegen unter `.private/signing/`; die Zuordnung steht in `.private/settings.json`:

- `author.p12` und `author-password.txt`: die bestehende Autoridentität. Bei dieser Installation wurde das **SDK-Test-Autorzertifikat** verwendet, kein neu erzeugtes persönliches Autorzertifikat. Für Updates derselben installierten Apps muss die Autoridentität passen.
- `samsung-partner-distributor.p12` und zugehörige Kennwortdatei: das für den Starthelfer verwendete Samsung-Partner-Distributorzertifikat.
- `ui-distributor.p12` und zugehörige Kennwortdatei: das bisher für die UI verwendete SDK-Distributorzertifikat.
- `.private/signing-manifest.json`: SHA-256-Prüfsummen der abgelegten Signaturdateien.

Die beiden getrennten Starthelfer-Schlüssel liegen in `.private/secrets/`: Der Capture-Schlüssel ist für die UI gedacht, der Control-Schlüssel ermöglicht Wartungsaktionen und gehört nicht in die UI. Das aktuelle HyperHDR-Administratorkennwort liegt ebenfalls nur dort. Ein ursprünglicher Quellcode-Snapshot und Konfigurationssicherungen sind unter `.private/archive/` bzw. `.private/backups/` abgelegt.

Zertifikate können ablaufen und Samsung-Distributorzertifikate können an TV/DUID gebunden sein. Für einen anderen TV ggf. über das eigene Samsung-Konto ein passendes Zertifikat erzeugen. Kennwörter ausschließlich in den privaten Dateien anpassen.

## Vorhandenen TV aktualisieren

Die folgenden Befehle verbinden sich mit dem TV; `build` und `test` tun das nicht:

```sh
python3 tools/tv.py status
python3 tools/tv.py update
python3 tools/tv.py configure
```

`update` überträgt die neu gebauten WGT-Dateien, installiert Starthelfer und UI und wendet anschließend das private Geräteprofil an. Der kurze Verbindungsabbruch während des Starthelfer-Updates wird berücksichtigt. `configure` setzt Capture-Modus, Aufnahmeziel und Größe, deaktiviert den diagnostischen direkten WLED-Ausgang und speichert das HyperHDR-Ziel. Der Profilwert `capture_enabled` entscheidet über den gewünschten Laufzustand. `hdr_automatic` aktiviert auf dem geprüften Tizen-6-TV die native HDR-/SDR-Erkennung; `hdr_enabled` setzt den manuellen Startwert, `hdr_profile` dessen PQ-/HLG-Profil. Die Automatik wählt getrennte, am VideoPost-Ausgang vermessene PQ- und HLG-Tabellen; LUT-Erzeugung und Serverinstallation sind unter `docs/HDR.md` beschrieben.

Weitere Befehle:

```sh
python3 tools/tv.py start
python3 tools/tv.py stop
python3 tools/tv.py open-ui
python3 tools/hyperhdr.py status
python3 tools/hyperhdr.py backup
```

## Erstinstallation nach Zurücksetzen des TV

1. `.private/settings.json`, Zertifikate und Schlüssel prüfen. Nur für den eigenen, autorisierten TV verwenden.
2. TV und Rechner im lokalen Netz verbinden. Unter **Apps → 1 2 3 4 5** den Entwicklermodus einschalten und als Host-PC-IP zunächst die LAN-IP dieses Rechners eintragen; TV neu starten.
3. `python3 tools/build.py` ausführen.
4. `python3 tools/bootstrap.py` ausführen. Das Skript nutzt den beigefügten Python-SDB-Client, überträgt beide WGTs und installiert sie mit `vd_appinstall`.
5. Am TV die Host-PC-IP auf **127.0.0.1** ändern, TV neu starten und **HyperTizen Starthelfer** öffnen.
6. `python3 tools/tv.py configure` ausführen. Anschließend in **HyperTizen Tizen 6** den Status prüfen und zur eigentlichen Videoquelle zurückkehren.
7. In HyperHDR die passende private Konfigurationssicherung importieren, falls dort noch keine Einrichtung vorhanden ist. Aktiv ist **TV Light**, Priorität 99 von HyperTizen. Die Instanzen „tv board“ und „nanoleafs“ waren beim Umzug gestoppt und wurden so belassen.
8. Kontrollieren, dass WLED den neuen HyperHDR-Server als Sender zeigt. Den alten Raspberry nur als Sender reaktivieren, wenn die Ausgabe des neuen Servers vorher ausgeschaltet wurde.

Der lokale SDK-Startweg ist ein privilegierter Entwicklerzugriff. Im produktiv getesteten Aufbau wurde **kein UID-0-Root-Agent gestartet**. Die optionalen ArchiveRoot-/RootAgent-Payloads sind enthalten, weil sie zum vorhandenen Helper-Paket gehören; sie werden mitgebaut, aber nicht automatisch aktiviert. Die früheren Debloat-/Root-Endpunkte sind keine notwendigen Einrichtungsschritte.

## Autostart und Grenzen

Der Starthelfer ist mit `on-boot=true` und `auto-restart=true` registriert. Der Dienststart beim Booten wurde am TV beobachtet. Ab Version 0.3.1 überwacht der Dienst den gewünschten Capture-Zustand dauerhaft: verspätetes SDB, ein beendeter Runner oder ein später verfügbarer Server dürfen den Autostart nicht dauerhaft abschalten. Fehlversuche werden mit bis zu 30 Sekunden Abstand wiederholt. Manuelles Ausschalten deaktiviert diese Wiederanläufe.

Die Oberfläche zeigt den gespeicherten Einschaltwunsch auch während eines noch ausstehenden Starts an. Der Runner wartet bei fehlender Videoquelle und versucht Serververbindungen ohne das frühere Acht-Versuche-Limit erneut. Der automatische Prozessneustart und anschließend ein vollständiger TV-Neustart ohne manuelles Öffnen der HyperTizen-Apps wurden live bestätigt. Der neue Prozess startete rund 110 Sekunden nach dem Boot; HyperHDR bestätigte anschließend Bilder und WLED empfing vom neuen Server. Der Tizen-Dienst wird auf diesem TV erst relativ spät geladen. Siehe `docs/AUTOSTART.md`.

Kleinere native Aufnahmeanforderungen wurden verworfen, weil sie einen Bildausschnitt statt einer zuverlässigen Vollbildverkleinerung lieferten. **960 540 beibehalten.** Die Ausgabeauflösung 64×36 ist davon unabhängig.

## Diagnose: Sprachassistent und Wake Word (in Arbeit)

Ziel ist ein Aktivierungswort direkt auf dem TV mit dessen Mikrofon und Echo-Unterdrückung; Home Assistant übernimmt später Erkennung und Befehle. Der produktive Capture-Weg wird dafür nicht verändert. Alle TV-Tests laufen nur nach ausdrücklicher Freigabe (siehe `AGENTS.md`).

- Mikrofon, TV-Tonreferenz und Echo-Unterdrückung: `docs/AUDIO-MICROPHONE.md`, `docs/AUDIO-CHANNELS.md`, `docs/AUDIO-AEC*.md`.
- Home-Assistant-Spracherkennung als begrenzter Test: `docs/ASSIST-RECOGNITION-TEST.md`.
- openWakeWord auf dem TV (eigene TFLite-Laufzeit, Testpaket, Featurekette, Messungen): `docs/WAKE-ON-DEVICE.md`.

TensorFlow Lite, XNNPACK, openWakeWord-Modelle und das openwakeword-Referenzpaket werden nur lokal unter `.local/` geladen bzw. gebaut und nicht im Repository verteilt; Lizenzbedingungen vor einer Weitergabe prüfen.

## Herkunft

- HyperTizen: <https://github.com/reisxd/HyperTizen> – GPL-3.0, `LICENSE`.
- Vetro: <https://github.com/andrearicci93/vetro> – MIT, `licenses/VETRO-LICENSE`.
- Samsung-TV-Root-Payloads: <https://github.com/chris-ritsen/samsung-tv-root> – Unlicense, `licenses/ROOT-UNLICENSE`.
- PPI-Layout-Referenz: <https://github.com/rpf16rj/q80a-debloat>.
