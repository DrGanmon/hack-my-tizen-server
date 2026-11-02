# Private Daten und Git

`private/`, `local/` und `dist/` gehören vollständig zum privaten lokalen Arbeitsstand. Insbesondere P12-Dateien, Kennwortdateien, Samsung-/TV-Schlüssel, Gerätezugriffsschlüssel und HyperHDR-Sicherungen dürfen nicht in ein Repository oder einen öffentlichen Upload gelangen. Auch signierte WGT-Dateien enthalten Zugriffsschlüssel.

Private Verzeichnisse haben Modus 700, Signatur-/Kennwort-/Schlüsseldateien Modus 600. Der Name eines versteckten Ordners allein ist kein Schutz. Wer Zugriff auf dein Benutzerkonto oder dessen unverschlüsselte Datensicherung hat, kann diese Daten lesen. Eine Sicherung der privaten Verzeichnisse deshalb getrennt vom Quellcode und bei Bedarf verschlüsselt aufbewahren.

Die Root-`.gitignore` arbeitet mit einer Freigabeliste für öffentliche Projektteile. `sdk/tools/security_audit.py` prüft das Verhalten von normalem `git add` mit einem temporären Git-Index; der eigentliche Index und die Git-Historie bleiben dabei unberührt. Ein erzwungen hinzugefügtes synthetisches Schlüsselfile wird gegen den Pre-Commit-Guard getestet. Echte private Schlüssel werden für diesen Negativtest nicht gestaged.

Zusätzlicher Schutz für ein initialisiertes Git-Repository:

```sh
python3 sdk/tools/git_guard.py --install
python3 sdk/tools/git_guard.py --staged
```

Git-Hooks sind lokal und lassen sich bewusst umgehen; sie ersetzen keine Prüfung. `.gitignore` schützt keine Dateien, die bereits getrackt wurden. Falls vertrauliche Daten schon in einem bestehenden Repository liegen: zunächst weitere Commits/Pushes stoppen, die betroffenen Dateien aus dem Index nehmen und bei bereits veröffentlichter Historie die Schlüssel erneuern und die Historie gezielt bereinigen. Die Build-/Einrichtungsskripte erstellen keine Commits oder Pushes und führen keine solche Historienänderung automatisch aus.

Die vorhandene Autoridentität ist ein SDK-Testzertifikat. Sie ist für Bestandsupdates nötig, aber nicht als persönliche, geheime Produktions-Autoridentität einzustufen. Die tatsächlichen API-Schlüssel und das Samsung-Partner-Distributorzertifikat bleiben dennoch vollständig privat.

Der lokale HTTP-Starthelfer ist für das vertrauenswürdige Heimnetz vorgesehen und hat getrennte Bearer-Schlüssel für Bedienung und Wartung. Keine Portweiterleitung zum Internet einrichten. Das Projekt verändert bei einem reinen Build weder TV noch HyperHDR.
