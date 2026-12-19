# Installation und Betrieb

[English](../../README.md) | [Français](fr.md) | [Español](es.md) | [Italiano](it.md) | [Deutsch](de.md)

Das [MAX! Cube-Benutzerhandbuch](de.md) beschreibt Installation und tägliche Bedienung, einschließlich der Bildschirmfotos auf der HACS-Repository-Seite.

**Installation über den Marketplace:** Suchen Sie bei bereits installiertem HACS / Marketplace im Standardkatalog nach **MAX! Cube**, öffnen Sie **MAX! Cube - Direct MQTT** von **fensoft** in der Kategorie **Integration** und laden Sie die neueste stabile Version herunter. Starten Sie Home Assistant neu und öffnen Sie **MAX! Cube** in der Seitenleiste. Ein benutzerdefiniertes Repository ist nicht erforderlich. Fehlt der Eintrag, fügen Sie **MAX! Cube** unter **Einstellungen → Geräte & Dienste → Integration hinzufügen** hinzu. [Marketplace-Eintrag öffnen](https://my.home-assistant.io/redirect/marketplace_repository/?owner=fensoft&repository=ha-max-cube&category=integration).

- [In Home Assistant installieren](de.md#install-in-home-assistant)
- [Ihren Cube verbinden und MQTT konfigurieren](de.md#connect-your-cube)
- [Geräte und tägliche Bedienung](de.md#devices)
- [Wochenprogramme](de.md#weekly-schedules)
- [Partner und Funkgruppen](de.md#partners-and-radio-groups)
- [Geräteeinstellungen](de.md#device-settings)
- [Cube-Einrichtung](de.md#cube)
- [Sicherungen und manuelle Wiederherstellung](de.md#configuration-backups-and-manual-restoration)
- [Heizbedarf](de.md#room-heating-demand) und [Entscheidung](de.md#heating-decision)
- [Passive thermische Profile](de.md#passive-thermal-profiles)
- [Recovery-Firmwareaktualisierungen](de.md#firmware-updates)
- [Diagnose](de.md#diagnostics) und [Fehlerbehebung](de.md#troubleshooting)

<a id="which-firmware-procedure-should-i-use"></a>
## Welches Firmwareverfahren soll ich verwenden?

Auf dem Cube wird die **auf a-culfw basierende Firmware dieses Projekts** mit direkter MQTT-Unterstützung installiert. Sie wird in [fensoft/a-culfw](https://github.com/fensoft/a-culfw) gepflegt und ersetzt die ursprüngliche eQ-3-Firmware. Die Installation der Integration über HACS flasht den Cube nicht automatisch.

Für automatische Ethernet-Aktualisierungen öffnen Sie **Cube → Firmware installieren → Installierte Firmware aktualisieren → Aktualisierung prüfen**. Das Installationsprogramm wählt die vorhandene Variante Normal / No credit automatisch, lädt sie von GitHub herunter und prüft den Cube nach der Installation. Weder USB-Verbindung noch neue MQTT-Einrichtung sind nötig. Dies setzt Recovery voraus.

Für einen Cube, der bereits Recovery verwendet, nutzen Sie die Firmware-Aktualisierungsentität von Home Assistant oder **Cube → Recovery-Firmwareaktualisierungen**. USB-Aktualisierungen verwenden eine signierte UF2 auf dem Recovery-Laufwerk. Der Assistent **Firmware installieren** im Panel kann MQTT über Ethernet mit Cube-Suche und manuell eingegebenen Zugangsdaten eines eigenen Cube-Kontos einrichten; er kopiert niemals die MQTT-Zugangsdaten von Home Assistant. Siehe [Ihren Cube verbinden](de.md#connect-your-cube) für die Broker-Einrichtung. Dieser Assistentenpfad ist nicht das Erstinstallationsverfahren für aktuelle signierte Versionen.

Für einen Cube mit Originalfirmware folgen Sie den [Migrations- und Hardwarestatus-Anweisungen](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#migration-and-hardware-status) des Firmwareprojekts. Firmware-Quelltext und Migrationsanleitung bleiben in jenem Projekt.

<a id="development-and-verification"></a>
## Entwicklung und Überprüfung

Siehe [Erstellen, paketieren und veröffentlichen](../../HACS.md) für Entwickler-Paketierung und Testbefehle, [Frontend-Implementierungshinweise](../../frontend/README.md) zum Import- und Zeitplanverhalten und [Tests und Stabilität](../TESTING.md) für dokumentierte simulierte Prüfungen und das Verfahren für einen eigenen Hardware-Teststand.
