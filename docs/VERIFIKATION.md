# Verifikation dieses Projektordners

Der Neubau wurde direkt in diesem Ordner mit der mitkopierten .NET-/NuGet-Umgebung geprüft. Runner, optionale bestehende Payloads, Starthelfer und UI wurden neu gebaut bzw. signiert. Die UI-/Fehlerstatus-Tests und der SDK-Ausgabe-/Doppelaufruf-Test wurden ausgeführt.

Der Git-Schutz wurde mit einem temporären Git-Index und bekannten lokalen Geheimnissen getestet. Die Ergebnisse stehen privat in `.local/security-audit.json`. Die Paketprüfung kontrolliert getrennte UI-/Control-Schlüssel und das Vorhandensein beider WGT-Signaturen.

Dieser Archivierungsauftrag hat keine neue Installation auf dem TV vorgenommen. `bootstrap.py` beschreibt die Erstinstallation über den mitgelieferten, bereits verwendeten SDB-Client; ein Zurücksetzen/Neuaufsetzen des TV wurde dafür nicht durchgeführt. Auch der noch ausstehende TV-Kaltstarttest wurde hier nicht vorweggenommen.

## Nachtrag zum Autostart

Nach dem gemeldeten Autostartfehler wurden der persistente Wiederanlauf, die Anzeige des Einschaltwunschs und die Statusübermittlung korrigiert. Der kontrollierte Prozessneustart wurde live beobachtet. Anschließend wurde der vollständige TV-Neustart ohne manuellen App-Start mit geänderter Boot-ID, zunehmenden HyperHDR-Bestätigungen und aktivem WLED-Sender bestätigt. Details stehen in AUTOSTART.md.
