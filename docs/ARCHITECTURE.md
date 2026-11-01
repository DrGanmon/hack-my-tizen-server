# hack-my-tizen: Server und Plugins

Ziel: Der bisherige Starthelfer wird zum **hack-my-tizen-Server**. Alle Funktionen (LED-Aufnahme, Sprachassistent,
Home-Assistant-Anzeigen) werden **Plugins**, die einzeln installiert, aktiviert und entfernt werden können und sich
über eine feste API beim Server anmelden.

## Grundsätze

- **Kein Plugin-Code im Server.** Ein Plugin besteht aus einem Manifest (`plugin.json`) und eigenen Prozessen. Der
  Server startet, überwacht und beendet diese Prozesse, lädt aber nie Plugin-JavaScript in sich selbst. Ein
  nachinstalliertes Plugin kann den Server deshalb nicht verändern.
- **Signierte Plugin-Pakete.** Der Server installiert nur Pakete, deren Signatur zum mit dem Server ausgelieferten
  öffentlichen Schlüssel passt (Ed25519). Jede Datei ist zusätzlich per SHA-256 gebunden.
- **Keine Plugin-Webseiten.** Einstellungen beschreibt ein Plugin deklarativ (Schema); die Oberfläche erzeugt der
  Server. Plugin-HTML im Server-Ursprung könnte sonst mit dem gespeicherten TV-Schlüssel Server-APIs aufrufen.
- **Overlay gehört zum Kern.** Sprachsymbol, Infokarten und Bild-Panels (z. B. Klingel) zeichnet ein zum Server
  gehörender Overlay-Prozess (Node kann kein EFL). Plugins erreichen ihn nur über die Server-API.

## Bausteine

```
hack-my-tizen-Server (signiertes WGT)
├─ Kern: Anmeldung (TV-Schlüssel), HTTP, SDK-Ausführung, Staging, App-Start, Server-Update
├─ Plugin-Verwaltung: Pakete prüfen, installieren, entfernen, aktivieren
├─ Supervisor: Prozesse starten/stoppen, Heartbeat, Neustart mit Backoff
├─ Einstellungen je Plugin (Schema-geprüft) und Geheimnisse je Plugin (0600, nur SDK-Kontext)
├─ Ereignisbus zwischen Plugins (über den Server)
├─ Overlay-Kern (eigener Prozess, nur über /hmt/v1/overlay/* erreichbar)
└─ Weboberfläche: Plugin-Liste, generierte Einstellungsseiten

Plugins
├─ ambilight      HyperTizenRunner (Bild → HyperHDR), HDR-Profile
├─ voice          Mikrofon, AEC, Wake-Word-App, Sprachpipeline, Antworten (braucht homeassistant)
└─ homeassistant  HA-Verbindung (URL, Token), Regeln/Infokarten, Klingel (nutzt Overlay)
```

## Plugin-Paket (`<id>-<version>.hmtp`)

```
"HMTP1\n" | u32 big-endian Länge des Index | Index (UTF-8-JSON) | Dateidaten in Index-Reihenfolge
Index = {"signed": "<JSON-Text>", "signature": "<base64 Ed25519 über die Bytes von signed>"}
signed = {"plugin": <plugin.json>, "files": [{"path": "bin/x.dll", "size": n, "sha256": "…", "mode": "0644"}]}
```

Geprüft werden: Magic, Längen, Signatur, Manifest-Schema, Pfade (relativ, ohne `..`, erlaubte Zeichen), Größe
(Datei ≤ 32 MB, Paket ≤ 64 MB) und jede Prüfsumme. Erst danach wird nach
`/home/owner/share/tmp/sdk_tools/hmt/plugins/<id>/` geschrieben (vorherige Version wird ersetzt).
Gebaut und signiert werden Pakete mit `tools/build_plugin.py`; der private Schlüssel liegt unter `.private/signing/`.

## Manifest (`plugin.json`)

```json
{
  "id": "ambilight", "name": "Ambilight (HyperHDR)", "version": "1.0.0", "api": 1,
  "depends": [],
  "processes": [
    {"name": "runner", "run": ["dotnet", "bin/HyperTizenRunner.dll"], "restart": "always", "heartbeat": 30}
  ],
  "apps": [{"tpk": "app/wake.tpk", "id": "org.example.htwake.Probe", "launch": "with-process"}],
  "settings": {
    "fps": {"type": "int", "min": 5, "max": 60, "default": 20, "label": "Bilder pro Sekunde"},
    "url": {"type": "string", "pattern": "^ws://[A-Za-z0-9.:-]+$", "default": "", "label": "HyperHDR-Adresse"},
    "on":  {"type": "bool", "default": true, "label": "Aktiv"},
    "mode":{"type": "enum", "values": ["a", "b"], "default": "a"},
    "rules":{"type": "json", "maxBytes": 16384, "label": "Regeln"}
  },
  "secrets": {"token": {"label": "Home-Assistant-Token", "pattern": "^[A-Za-z0-9._-]{20,512}$"}},
  "uses_secrets": ["homeassistant/token"],
  "actions": ["test-card"]
}
```

- `id`: `^[a-z][a-z0-9-]{1,31}$`; `version`: `x.y.z`; `api`: Version dieser Schnittstelle (1).
- `run[0]` ist `dotnet` (→ `/usr/bin/dotnet`) oder eine Datei im Plugin-Ordner; alle Argumente sind Pfade im
  Plugin-Ordner oder einfache Werte (`^[A-Za-z0-9._:/=-]{1,200}$`). Es gibt keine Shell-Ausdrücke.
- `restart`: `always` (Supervisor hält den Prozess am Leben, solange das Plugin aktiv ist) oder `never`.
- `heartbeat`: Sekunden; bleibt der Heartbeat länger aus, gilt der Prozess als hängend und wird neu gestartet.

## Laufzeit-API (Plugin → Server), Basis `http://127.0.0.1:8097/hmt/v1`

Beim Start übergibt der Server `HMT_ROOT` (hack-my-tizen-Ordner), `HMT_PLUGIN` und `HMT_PROCESS`; das
Arbeitsverzeichnis ist der Plugin-Ordner. Das Prozess-Token liegt in `$HMT_ROOT/secrets/<plugin>/.token-<prozess>`
(0600, SDK-Benutzer, bei jedem Start neu). Eigene Daten legt ein Plugin in `$HMT_ROOT/data/<plugin>/` ab (vom Server
angelegt, SDK-Benutzer, 0700); der Plugin-Ordner selbst ist schreibgeschützt. Die Befehle bleiben kurz und ohne
Skriptdateien: Die Firmware begrenzt SDK-Befehlszeilen (~430 Zeichen) und führt nur signierte Skriptdateien aus (UEP).

**Secret-Broker:** Geheimnisse (z. B. HA-Token, go2rtc-Passwort) liegen ausschließlich im privaten Speicher des
Servers (`/opt/usr/home/owner/apps_rw/Ht6RtLocal/data/hmt/secrets.json`, Benutzer `owner`, 0600; der SDK-Benutzer der
Plugins kann ihn nicht lesen). Ein Plugin legt eigene, im Manifest deklarierte Geheimnisse an
(`POST /hmt/v1/secrets/<name>`) und liest eigene oder per `uses_secrets` (`"<abhängigkeit>/<name>"`) freigegebene
(`GET /hmt/v1/secrets/<besitzer>/<name>`); der Wert lebt nur im Speicher des Plugins. Jeder Zugriff wird ohne Wert
protokolliert (`GET /plugins/audit`), Änderungen gehen als `secrets.changed` an alle Berechtigten (Rotation). Grenze:
Alle Plugins laufen als derselbe SDK-Benutzer; echte Trennung zwischen Plugins bräuchte eigene Benutzer (nur mit Root).
Schutz vor fremden Plugins bietet die Signaturpflicht.

Alle Aufrufe tragen
`Authorization: Bearer <Prozess-Token>`; ein Token gilt nur für sein Plugin.

| Methode | Pfad | Zweck |
|---|---|---|
| POST | `/register` | `{pid, version, endpoint?, capabilities?}` – Prozess meldet sich an |
| POST | `/heartbeat` | `{status?}` – Lebenszeichen mit frei formbarem Status (≤ 4 KB) |
| GET | `/settings` | aktuelle Einstellungen des Plugins |
| GET | `/events?since=<n>&wait=<s>` | Ereignisse (Long-Poll), z. B. `settings.changed`, `action`, Ereignisse anderer Plugins |
| POST | `/events` | `{type, data}` – Ereignis veröffentlichen (Typ beginnt mit der eigenen Plugin-ID) |
| POST | `/overlay/state` | Sprachsymbol: `{state: hidden|listening|thinking|answering|error}` |
| POST | `/overlay/card` | Infokarte: `{title, text, icon, seconds}` |
| POST | `/overlay/panel` | Bild-Panel: `{id, title, subtitle, icon, seconds, mjpeg:{url, auth:{type: basic|bearer, user?, secret}}}` / `{id, hide:true}` |

Der Overlay-Kern ist ein Kernprozess des Servers (gleiche Überwachung, eigenes Token, ID `overlay`). Er holt die
geprüften Befehle per `GET /hmt/v1/core/overlay/commands?since=<n>&wait=<s>`; diese Route ist nur mit dem
Kern-Token erlaubt, Plugin-Routen umgekehrt nicht. Befehle (einschließlich Zugangsdaten eines Panels) liegen höchstens
60 s im Speicher des Servers und werden nirgends geschrieben.

**Anmeldung mit UI und Webhook:** `POST /hmt/v1/register` nimmt zusätzlich `ui` und `webhook` an. `ui` beschreibt die
Einstellungsseite des Plugins (`{"sections":[{"title","fields":[Einstellungs- oder Geheimnisnamen],"widget":"rules"?,"hint"?}],"live":true}`);
die Werte prüft der Server weiter gegen das signierte Manifest-Schema. Optional `choices` (`{"<einstellung>":[{"value","label"}]}`), z. B. die Pipelines des verbundenen Home Assistant, erscheinen als Auswahlliste. `webhook` ist eine lokale Adresse
(`http://127.0.0.1:<port>/<pfad>`), an die der Server Ereignisse (z. B. `settings.changed`, `secrets.changed`, `action`)
mit `Authorization: Bearer <Prozess-Token>` schickt; ohne Webhook holt das Plugin sie per Long-Poll. Gemeinsame
Client-Klasse für C#-Plugins: `src/plugins/common/HmtClient.cs`.

## Weboberfläche

`GET /hmt` liefert die Einstellungsseite (statisch, ohne Geheimnisse): ein Tab für den Kern (Kernprozesse, Plugin
installieren, Zugriffsprotokoll, Overlay-Test, Live-Protokoll) und je ein Tab pro installiertem Plugin mit
Kippschalter (aktivieren/deaktivieren), Status, Einstellungen nach der registrierten UI-Beschreibung (sonst alle
Manifest-Felder), Geheimnissen (nur setzen), Aktionen und einer Live-Ansicht. Die Live-Ansicht ist ein WebSocket
`/plugins/<id>/live` (bzw. `/plugins/core/live`), den der Server durchreicht: Ereignisse des Plugins und die letzten
Zeilen seiner Prozessprotokolle. Der TV-Schlüssel wird als Subprotokoll `hmt.<schlüssel>` übergeben. Das Widget
`rules` bearbeitet Benachrichtigungsregeln und kann sie als JSON exportieren und importieren
(`{"notifications":[…]}`).

## Verwaltungs-API (Browser/Werkzeuge → Server, TV-Schlüssel)

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/plugins` | installierte Plugins, Zustand, Prozesse, letzter Heartbeat |
| POST | `/plugins/install` | Paket (Rohbytes) installieren |
| DELETE | `/plugins/<id>` | Plugin stoppen und entfernen |
| POST | `/plugins/<id>/enable` / `disable` | aktivieren/deaktivieren (Autostart) |
| GET/POST | `/plugins/<id>/settings` | Einstellungen lesen/setzen (fehlende Felder bleiben) |
| POST | `/plugins/<id>/secrets` | Geheimnis setzen (wird nie zurückgegeben) |
| GET | `/plugins/audit` | Zugriffe auf Geheimnisse (Zeit, Plugin, Name, Ergebnis; ohne Werte) |
| POST | `/plugins/<id>/actions/<name>` | deklarierte Aktion auslösen (als Ereignis an das Plugin) |
| POST | `/overlay/state|card|panel` | Overlay-Test mit denselben Prüfungen wie für Plugins |

## Etappen

1. **Kern:** Paketformat, Signatur, Manifest-Prüfung, Installation, Einstellungen/Geheimnisse, Supervisor,
   Laufzeit- und Verwaltungs-API, Tests. Bestehende Funktionen bleiben unverändert.
2. **Overlay-Kern:** eigener Prozess (C#, aus EchoProbe herausgelöst) mit lokaler Schnittstelle; Server-API
   `/hmt/v1/overlay/*`.
3. **Plugin ambilight:** HyperTizenRunner meldet sich an und sendet Heartbeats; Einstellungen aus dem Manifest.
4. **Plugin homeassistant:** HA-Verbindung, Regeln, Klingel aus EchoProbe herausgelöst; nutzt den Overlay-Kern.
5. **Plugin voice:** Sprachdienst ohne Overlay/HA-Regeln, Wake-Word-App als Teil des Pakets; nutzt Overlay und die
   HA-Verbindung des homeassistant-Plugins (Ereignis/Abhängigkeit).
6. **Aufräumen (erledigt, 1.11.):** alte Controller (`capture-controller.js`, `voice-controller.js`, `assistant.js`) und `/assistant/*` entfernt; `/assistant` leitet auf `/hmt`; `/capture/*` bedient weiter die HyperTizen-UI-App und `tools/tv.py`, jetzt über das Plugin ambilight (`capture-compat.js`). Der Server löscht beim Start alte Stoppdateien und – sobald das HA-Token im Secret-Broker liegt – die alten Geheimnis- und Einstellungsdateien im SDK-Bereich.

Jede Etappe wird am Rechner getestet; Einspielen auf den TV nur mit Freigabe (siehe AGENTS.md).
