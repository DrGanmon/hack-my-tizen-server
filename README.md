# hack-my-tizen-server

Plugin-Server für Samsung-Fernseher mit Tizen 6 (entwickelt und getestet auf QE65QN85A). Er läuft als Tizen-Web-App
„HyperTizen Starthelfer“ (Node.js, Port 8097) auf dem TV und startet, überwacht und konfiguriert signierte Plugins.
Schnittstellen und Paketformat: **`docs/ARCHITECTURE.md`**.

## Inhalt

- **Plugin-Kern** (`src/helper/service/plugins.js`):
  - Installation signierter `.hmtp`-Pakete: Ed25519, Prüfsummen, Manifestprüfung;
  - Supervisor mit Prozess-Token, Heartbeat und Neustart mit wachsender Wartezeit;
  - Einstellungen, Upload-Bereiche, Ereignisse (Webhook oder Long-Poll), Live-Protokoll per WebSocket;
  - Reports (kleine Tabellen je Plugin).
- **Secret-Broker:** Geheimnisse der Plugins liegen nur im privaten Speicher des Servers. Plugins lesen sie über
  ihr Token, wenn ihr Manifest sie anfordert; jeder Zugriff wird protokolliert, ohne Werte.
- **Overlay-Kern** (`src/core/overlay/`, eigener .NET-Prozess): Sprachsymbol, Infokarten und Bild-Panels (MJPEG)
  oben rechts, gesteuert über die Overlay-API.
- **Setup-Seite** `http://<TV-IP>:8097/hmt` (`src/helper/service/hmt-ui.html`):
  - Tab „Kern“ (Installation, Geheimnis-Zugriffe, Overlay-Test);
  - Task-Manager (CPU/RAM eigener bzw. aller Prozesse);
  - ein Tab je Plugin, aufgebaut aus dessen UI-Beschreibung.
- **UI-App** „HyperTizen Tizen 6“ (`src/ui/`): Fernbedienungsoberfläche mit Status und `/capture/*`
  (`src/helper/service/capture-compat.js` leitet das an ein Plugin `ambilight` weiter).
- **Optionale Root-Payload** (`src/optional-root/`): wird mitgebaut, aber nicht automatisch aktiviert.
- **Overlay-Test** (`src/diagnostics/overlay/`, `tools/show_logo.py`).

| Pfad | Inhalt |
|---|---|
| `src/helper/` | Server-WGT: `config.xml`, Startseite, Dienst (`service/`) |
| `src/core/overlay/` | Overlay-Kern (C#) |
| `src/ui/` | UI-App-WGT |
| `src/optional-root/`, `src/diagnostics/overlay/` | optionale Root-Payload, Overlay-Testprogramm |
| `tools/build.py` | baut und signiert beide WGTs (Payload: Overlay-Kern, Root-Payload) |
| `tools/verify_packages.py` | prüft Signaturidentitäten, Schlüsseltrennung und Prüfsummen der WGTs |
| `tools/tv.py` | Server/UI auf dem TV aktualisieren, Status, `/capture/*` |
| `tests/` | Plugin-Kern, WebSocket, Task-Manager, Capture-Weiterleitung, SDK-Ausgabe, UI-Start |
| `docs/` | Architektur, Overlay, Autostart, Verifikation, Entwicklungsverlauf |
| `sdk/` | Submodul **hmt-sdk** (Overlay-Symbol, Bau-/Signier-/TV-Werkzeuge, Commit-Schutz) |

## Abhängigkeiten

- **hmt-sdk** als Submodul `sdk/`: Overlay-Symbol und Overlay-Fenster (im Overlay-Kern), Bau-, Signier- und
  TV-Werkzeuge, Commit-Schutz.
- **Auf dem TV:** Tizen 6 mit .NET-3.1-Laufzeit (vorhanden) und Entwicklermodus. Die Plugins sind getrennte Pakete;
  der Server läuft auch ohne sie.

## Voraussetzungen zum Bauen

- Linux x64, **Python 3** mit `cryptography`, **Node.js** (Tests), **OpenSSL**.
- **.NET SDK** (getestet 8.0.427) unter `local/toolchain/dotnet/` oder im PATH. Dazu ein NuGet-Cache unter
  `local/nuget/` mit **Tizen.NET.SDK 1.1.9** und den .NET-3.1-Referenzpaketen. Der Bau läuft offline
  (`sdk/config/NuGet.offline.config`).
- **Arbeitsordner** mit `private/`, `local/` und `dist/` (README von hmt-sdk). In `private/` liegen:

| Datei | Inhalt | Anlegen |
|---|---|---|
| `settings.json` | `tv_ip`, `hyperhdr_url` (Vorgabe der UI-App), Capture-Profil, Pfade der Signaturdateien | aus `config/settings.example.json` kopieren und anpassen |
| `signing/author.p12` + Kennwortdatei | Tizen-Autorzertifikat | Tizen Studio → Certificate Manager (Samsung-Zertifikat, Profil TV) |
| `signing/samsung-partner-distributor.p12` + Kennwortdatei | Distributorzertifikat des Servers (an die DUID des TV gebunden) | ebenda, mit der DUID des TV |
| `signing/ui-distributor.p12` + Kennwortdatei | Distributorzertifikat der UI-App | ebenda |
| `secrets/control-token.txt`, `secrets/capture-token.txt` | Zugriffsschlüssel für Wartung (nur Rechner) und für die UI-App | je `python3 -c 'import secrets;print(secrets.token_urlsafe(32))'`, Modus 600 |
| `signing/plugin-signing.pub` | öffentlicher Plugin-Schlüssel, wird ins WGT übernommen | `python3 sdk/tools/build_plugin.py --init-key` (README von hmt-sdk) |

Ohne `plugin-signing.pub` baut der Server trotzdem, nimmt dann aber keine Plugins an.

Updates bereits installierter Apps müssen mit derselben Autoridentität signiert sein. Bei dieser Installation ist das
das Test-Autorzertifikat aus Tizen Studio.

## Bauen und testen

```sh
git submodule update --init
python3 sdk/tools/git_guard.py --install   # Commit-Schutz
make test
make build                                 # dist/HyperTizen-Starthelfer.wgt, dist/HyperTizen-Tizen6-UI.wgt, dist/SHA256SUMS.json
python3 tools/verify_packages.py           # Signaturidentitäten, Schlüsseltrennung, Prüfsummen
```

Erst im Build-Staging (`local/stage/`) werden die beiden Zugriffsschlüssel und die Geräteadressen eingesetzt.
**Signierte WGTs enthalten daher Schlüssel und sind privat.** Kennwörter werden aus Dateien gelesen, nie als
Argumente übergeben; Build-Logs werden geschwärzt.

## Auf dem TV

Alle Eingriffe am TV nur nach den Regeln in `AGENTS.md` (Zustand erfassen, Freigabe einholen).

```sh
python3 tools/tv.py update-helper   # Server neu installieren; beendet die Prozesse der vorherigen Instanz
python3 tools/tv.py status
```

Plugins werden auf der Setup-Seite installiert (Tab „Kern“) oder per API (`POST /plugins/install`, Bearer-Token =
TV-Schlüssel).

**Erstinstallation nach Zurücksetzen des TV:**

1. Am TV unter **Apps → 1 2 3 4 5** den Entwicklermodus einschalten. Als Host-PC-IP die LAN-IP des Rechners
   eintragen und den TV neu starten.
2. `make build`.
3. Beide WGTs mit `sdb` aus Tizen Studio installieren: `sdb connect <TV-IP>`, dann `sdb install <Datei>.wgt`.
   Dieser Weg ist mit der aktuellen Struktur noch nicht erneut durchgespielt.
4. Am TV die Host-PC-IP auf **127.0.0.1** ändern, den TV neu starten und **HyperTizen Starthelfer** öffnen.

Der Server ist mit `on-boot` und `auto-restart` registriert und startet Overlay-Kern und aktivierte Plugins selbst
(frühere Messung: ~110 s nach dem Boot, `docs/AUTOSTART.md`). Im echten Standby startet der TV das Hauptsystem neu,
dort laufen keine eigenen Prozesse.

## Herkunft und Lizenzen Dritter

- **HyperTizen** (<https://github.com/reisxd/HyperTizen>, GPL-3.0, `LICENSE`): UI-App und Ursprung des Projekts.
- **Vetro** (<https://github.com/andrearicci93/vetro>, MIT, `licenses/VETRO-LICENSE`): Teile des Starthelfers
  (u. a. Debloat-Befehle).
- **samsung-tv-root** (<https://github.com/chris-ritsen/samsung-tv-root>, Unlicense, `licenses/ROOT-UNLICENSE`):
  optionale Root-Payload und Root-Agent-Protokoll.

## Lizenz

**GPL-3.0** (`LICENSE`), weil die UI-App aus HyperTizen (GPL-3.0) stammt. Die Teile aus Vetro (MIT) und
samsung-tv-root (Unlicense) behalten ihre Lizenzen (`licenses/`). Das eingebundene hmt-sdk steht unter MIT, sein
Lizenztext liegt im WGT als `LICENSE-hmt-sdk`.
