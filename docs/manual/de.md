# MAX! Cube - Direct MQTT

[English](../../README.md) | [Français](fr.md) | [Español](es.md) | [Italiano](it.md) | [Deutsch](de.md)

<a id="who-am-i"></a>
## Wer bin ich?

Ich nutze MAX! seit 14 Jahren zum Heizen. Angefangen hat alles mit einer selbst entwickelten Node.js-Anwendung, die den Cube mit [Jeedom](https://web.archive.org/web/20210304160344/https://forum.jeedom.com/viewtopic.php?f=133&t=11227) verband. Danach folgte eine [Node-RED-Lösung mit MQTT und automatischer Erkennung in Home Assistant](https://community.home-assistant.io/t/eq-3-max-integration/628530/52?u=fensoft), bevor ich mehrere Jahre lang **a-culfw** nutzte.

<a id="the-project"></a>
## Das Projekt

**MAX! Cube - Direct MQTT** führt diesen Weg weiter: alltägliche Bedienung, Wärmebedarf der Räume und thermische Beobachtungen in Home Assistant vereinen, während der Cube direkt über lokales MQTT kommuniziert.

**Ihre MAX! Heizung, vernetzt und zentral in Home Assistant.**

Behalten Sie Ihre Räume im Blick, stellen Sie Temperaturen ein, bearbeiten Sie Wochenprogramme und prüfen Sie den Gerätezustand – am Computer oder auf dem Smartphone. Das Panel übernimmt Ihre Home-Assistant-Sprache und unterstützt 65 Sprachen.

<a id="what-you-can-do"></a>
### Was Sie damit tun können

Über die alltägliche Bedienung hinaus können Sie:

- **Den Wärmebedarf jedes Raums verfolgen**, anhand verfügbarer Temperaturen und Ventilstellungen.
- **Optional einen Heizungsausgang steuern**, mit Simulation zum Prüfen Ihrer Regeln vor der ausdrücklichen Aktivierung des gespeicherten Ausgangs.
- **Das thermische Verhalten der Räume beobachten**: Erwärmung, Abkühlung und Restwärmeanstieg anhand historischer Messungen. Dieses Lernen bleibt passiv und steuert niemals die Heizung.
- **Ihre Konfiguration sichern und wiederherstellen**, eine kompatible MAX!-Sicherung importieren und die Cube-Diagnose einsehen.

<a id="how-it-works"></a>
### So funktioniert es

Die auf den Cube geflashte Firmware basiert auf **a-culfw**. Die Anpassungen dieses Projekts für die direkte MQTT-Kommunikation werden in [fensoft/a-culfw](https://github.com/fensoft/a-culfw) gepflegt. Sie ersetzt die ursprüngliche eQ-3-Firmware des Cubes und ist keine Herstellerfirmware. Die Installation der Home-Assistant-Integration über HACS flasht den Cube nicht automatisch.

Der Cube kommuniziert direkt mit Ihrem **lokalen MQTT-Broker**. Im Steuerungspfad gibt es weder einen zwischengeschalteten MAX!-Gateway-Dienst noch eine Cloud-Verbindung. Ohne diesen zusätzlichen Dienst bleiben Befehle lokal; Softwareaufwand und zu pflegende Verbindungen werden reduziert. Funkbedingungen, schlafende Geräte und Sendebeschränkungen bestimmen weiterhin, wie schnell ein Thermostat reagiert.

```text
MAX! Thermostate, Fensterkontakte und Eco-Taster
                  ↕ Funk
           Cube mit MQTT-Firmware
                  ↕ Ethernet
             Lokaler MQTT-Broker
                  ↕
             Home Assistant
```

![Nach Räumen gruppierte Geräte mit Temperaturen, Ventilöffnung und Batteriestatus](../images/native-devices.png)

*Die Bildschirmfotos in diesem Handbuch zeigen das aktuelle Panel mit fiktiven Geräten und Beispieladressen. Die Beschriftungen in den Beispielbildern sind auf Englisch.*

[Installieren](#install-in-home-assistant) · [Verbinden](#connect-your-cube) · [Tägliche Bedienung](#devices) · [Zeitpläne](#weekly-schedules) · [Einstellungen](#device-settings) · [Cube](#cube) · [Hilfe](#troubleshooting)

[Räume](#rooms) · [Geräte](#devices) · [Heizung](#room-heating-demand) · [Thermik](#passive-thermal-profiles) · [Sicherungen](#configuration-backups-and-manual-restoration)

<a id="before-you-start"></a>
## Bevor Sie beginnen

Sie benötigen:

- **Home Assistant 2026.11 oder neuer** und HACS / Marketplace.
- Die **MQTT-Integration** von Home Assistant, verbunden mit einem lokalen MQTT-Broker wie Mosquitto.
- Einen MAX! Cube mit der zugehörigen MQTT-Firmware. Die folgenden Aktualisierungsschritte setzen **Recovery** voraus.
- Die **LAN-IPv4-Adresse**, den Port und die Zugangsdaten Ihres Brokers.

Der Cube verwendet unverschlüsseltes MQTT über Ethernet, normalerweise auf **Port 1883**. TLS und Broker-Hostnamen werden nicht unterstützt. Home Assistant und Cube müssen denselben Broker verwenden; MQTT-Discovery muss aktiviert sein.

Läuft auf Ihrem Cube noch die Originalfirmware, führen Sie zuerst die [Anleitung zur Recovery-Installation / Migration](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#migration-and-hardware-status) aus. Das Installieren dieser Integration ersetzt die Cube-Firmware nicht. Sie können das Panel bereits installieren, bevor der Cube bereit ist.

<a id="before-the-first-flash-save-your-max-configuration"></a>
### Vor dem ersten Flashen: MAX-Konfiguration sichern

**Verwenden Sie vor J1 oder jeglichem Löschen [MAX! home automation von Dmitry Kazakov](https://www.dmitry-kazakov.de/ada/max_home_automation.htm), solange die Originalfirmware noch läuft.**

1. Öffnen Sie das Werkzeug im LAN des Cubes; wählen Sie Ihren Cube oder fügen Sie seine IP manuell hinzu.
2. Warten Sie, bis Räume, Geräte, Wochenprogramme und Einstellungen geladen sind.
3. Wählen Sie **Konfiguration speichern** und bewahren Sie die exportierte **`.max`**-Datei auf Ihrem Computer auf.
4. Schließen Sie das Werkzeug vor dem Flashen. Nach der Migration können Sie die Datei unter **Sicherungen → Sicherung importieren (.max)** prüfen; die Wiederherstellung bleibt ein separater, bewusst zu prüfender Vorgang.

Dieser Konfigurationsexport ist weder die Originalfirmware noch ein vollständiges Abbild des Flash-Speichers.

<a id="install-in-home-assistant"></a>
## In Home Assistant installieren

[![MAX! Cube zum Home Assistant Marketplace hinzufügen](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=fensoft&repository=ha-max-cube&category=integration)

**MAX! Cube - Direct MQTT ist im Standardkatalog von HACS / Marketplace enthalten. Ein benutzerdefiniertes Repository ist nicht erforderlich.** HACS / Marketplace muss bereits in Home Assistant installiert sein.

1. Öffnen Sie **HACS / Marketplace** in Home Assistant und suchen Sie nach **MAX! Cube**, oder klicken Sie oben auf die Schaltfläche und wählen Sie Ihre Home-Assistant-Instanz.
2. Öffnen Sie **MAX! Cube - Direct MQTT** von **fensoft** (Kategorie **Integration**) und laden Sie die neueste stabile Version herunter.
3. **Starten Sie Home Assistant neu.**
4. Öffnen Sie **MAX! Cube** in der Seitenleiste, sobald Start und MQTT-Discovery abgeschlossen sind.

Funktioniert die Schaltfläche nicht, verwenden Sie direkt die Suche im Marketplace. Installieren Sie die **Integration**, keine Dashboard-Ressource und keine Home-Assistant-App bzw. kein Add-on.

Fehlt der Seitenleisteneintrag, öffnen Sie **Einstellungen → Geräte & Dienste → Integration hinzufügen → MAX! Cube**. Es gibt keine Konfigurationsfelder: Das Panel verwendet die bestehende MQTT-Verbindung und die angemeldete Sitzung von Home Assistant.

Dashboard-YAML, JavaScript-Ressourcen oder Entitäts-IDs müssen nicht konfiguriert werden.

<a id="connect-your-cube"></a>
## Ihren Cube verbinden

Bereits über MQTT verbunden? Ihre erkannten Geräte sollten automatisch erscheinen. Fahren Sie mit [Geräte](#devices) fort.

So geben Sie die Broker-Einstellungen des Cubes ein oder ändern sie:

1. Öffnen Sie **Cube → Firmware installieren**.
2. Wählen Sie **Nur MQTT einrichten**, dann **Weiter**.
3. Das Panel sucht im lokalen Subnetz von Home Assistant nach kompatiblen Cubes. Wählen Sie den Cube aus der Liste; seine MAC-Adresse wird vor dem Senden von Einstellungen geprüft. Bei mehreren Ergebnissen ist eine ausdrückliche Auswahl erforderlich.
4. Erstellen Sie auf demselben Broker wie Home Assistant ein **eigenes MQTT-Konto für diesen Cube**. Bei der offiziellen Mosquitto-Broker-App legen Sie unter **Einstellungen → Personen → Benutzer** einen Benutzer ohne Administratorrechte an (aktivieren Sie den erweiterten Modus in Ihrem Profil, falls Benutzer ausgeblendet ist). Bei einem externen Broker erstellen Sie das Konto mit dessen Verwaltungswerkzeugen und erlauben die vom Cube verwendeten Topics, einschließlich `max/#` und `homeassistant/#`. Die [Dokumentation der Mosquitto-App](https://github.com/home-assistant/addons/blob/master/mosquitto/DOCS.md) erläutert die Authentifizierungsmöglichkeiten.
5. Geben Sie die erreichbare **LAN-IPv4-Adresse** des Brokers, den Port (normalerweise **1883**) sowie Benutzername und Passwort des eigenen Kontos ein. Läuft Mosquitto auf dem HA-Rechner, verwenden Sie dessen LAN-Adresse, nicht `localhost` oder `core-mosquitto`. Der Cube unterstützt unverschlüsseltes TCP-MQTT, nicht TLS, WebSockets oder Broker-Hostnamen. Die Integration liest oder kopiert keine in Home Assistant gespeicherten MQTT-Zugangsdaten.
6. Wählen Sie **MQTT-Einstellungen auf Cube speichern** und fahren Sie mit **Überprüfen** fort. Warten Sie vor dem Abschluss auf eine neue MQTT-Meldung desselben Cubes.

Die MQTT-Einrichtung verwendet **ausschließlich Ethernet** und funktioniert über Home Assistant in jedem Browser. Es gibt keine Auswahl eines seriellen Anschlusses. USB-Firmwareinstallation und signierte UF2-Downloads bleiben separat verfügbar.

**Wenn die Suche nichts findet:** Öffnen Sie **Adresse manuell eingeben**, geben Sie LAN-IPv4-Adresse und Konsolenport des Cubes ein (normalerweise **2323**) und wählen Sie **Einstellungen laden**. Die Suche prüft bekannte Cube-Meldungen und bis zu 256 Adressen in den aktivierten lokalen IPv4-Netzen von HA. Sie durchsucht nicht jedes VLAN oder ein gesamtes großes Netzwerk.

**Vor dem Speichern:** Geben Sie die Zugangsdaten des Cube-Kontos ein, auch wenn Sie nur Broker-Adresse oder Port ersetzen. Leere Felder für Benutzername und Passwort löschen zuvor gespeicherte Zugangsdaten; sie erhalten sie nicht. Das Laden der Cube-Einstellungen kann deren Werte nicht auslesen und lässt bereits eingegebene Zugangsdaten unverändert. Ändert sich das Passwort des Cube-Kontos, führen Sie die Einrichtung mit den neuen Zugangsdaten erneut aus.

Bereits verbundene Cubes funktionieren ohne Neukonfiguration weiter. Haben Sie früher die MQTT-Zugangsdaten von Home Assistant auf einen Cube kopiert, empfehlen wir ein eigenes Cube-Konto und dessen Übernahme über diesen Einrichtungsablauf. Es findet keine automatische Migration oder Änderung der Zugangsdaten statt.

Das Speichern bestätigt, dass der Cube die Einstellungen gespeichert hat. Die abschließende Prüfung bestätigt die aktive MQTT-Verbindung. Bei Suche und Identifizierung werden keine Einstellungen gesendet.

![Erkannter Cube und manuelle MQTT-Einrichtung mit eigenem Cube-Konto](../images/mqtt-setup.png)

<a id="rooms"></a>
## Räume

Das Panel öffnet mit **Räume**: ein kompaktes Widget je Raum und eine anklickbare Zeile je Gerät. Raumüberschriften zeigen bekannte Temperaturen/Sollwerte und den nativen Raumbedarf (Unbekanntes bleibt nicht verfügbar). Ein Geräteklick öffnet die üblichen Bedienelemente und Einstellungen. Nicht zugewiesene Geräte bleiben zusammen gruppiert; **Geräte** behält die detaillierten Gerätekarten.

![Kompakte Raum-Widgets mit einer Zeile pro Gerät](../images/native-rooms.png)

Das Panel hat sieben Registerkarten: **Räume**, **Geräte**, **Heizung**, **Thermik**, **Sicherungen**, **Cube** und **Diagnose**. Heizung vereint Raumbedarf und Entscheidung; Thermik enthält passive Profile; Sicherungen enthält JSON-Schnappschüsse/Wiederherstellung und den alten `.max`-Import. Die feststehende Navigation lässt sich auf Mobilgeräten horizontal scrollen. Beim Registerwechsel bleiben ungespeicherte Formulare und die jeweilige Scrollposition erhalten. Alte `/overview`-Links führen zu Diagnose, alte `/maintenance`-Links zu Cube.

<a id="devices"></a>
## Geräte

**Geräte** zeigt die detaillierten Gerätekarten. Karten zeigen gemeldete Temperatur und Sollwert, Betriebsart, Batteriestatus, Signalstärke, gegebenenfalls Ventilöffnung und die Zeit seit der letzten Meldung.

- Suchen Sie nach Name, Raum, Seriennummer oder Funkadresse.
- Wählen Sie **Aufmerksamkeit erforderlich**, um schwache Batterien, nicht verfügbare Geräte oder gemeldete Fehler zu sehen.
- Mit **Räume anordnen** ändern Sie die Reihenfolge; ein Klick auf eine Raumüberschrift klappt den Raum ein. Layout-Einstellungen werden für diesen Browser und Home-Assistant-Benutzer gespeichert.
- Klicken Sie auf ein Gerät, um dessen Registerkarten **Gerät**, **Zeitplan**, **Partner** und **Einstellungen** zu öffnen.

Die Raumgruppierung folgt den Home-Assistant-Bereichen. Ist kein Bereich zugewiesen, liefert der gespeicherte MQTT-Wert **Raum** des Geräts die Zuordnung. Ein Raumname erzeugt weder Funkverbindungen noch Gruppenmitgliedschaften.

<a id="change-a-temperature-or-mode"></a>
### Temperatur oder Betriebsart ändern

Passen Sie in **Gerät** den Sollwert an und wählen Sie **Sollwert anwenden**. Das Bearbeiten der Zahl allein sendet nichts. Schaltflächen für Betriebsarten und Voreinstellungen senden ihren Befehl beim Anklicken. **Eco**, **Komfort** und **Boost** hängen vom Gerät und seiner bekannten Konfiguration ab.

Der gemeldete Wert ändert sich, nachdem das Gerät geantwortet hat. Batteriegeräte benötigen möglicherweise Zeit zum Empfang eines Befehls; wiederholen Sie einen Vorgang nicht allein deshalb, weil sich der angezeigte Wert noch nicht geändert hat.

![Geräte-Registerkarte mit Solltemperatur, Betriebsarten, Voreinstellungen und zuletzt gemeldeten Informationen](../images/device-control.png)

**Unbekannt** bedeutet, dass ein Wert noch nicht erfasst wurde. **Offline** bedeutet, dass das Gerät nicht verfügbar ist; seine letzte Messung kann sichtbar bleiben. Ein geschlossener Fensterkontakt ist ein normaler Zustand, kein nicht verfügbares Gerät.

<a id="weekly-schedules"></a>
## Wochenprogramme

Schalten Sie zuerst **Zeitplan ausblenden** unter Cube **AUS** und öffnen Sie dann **Zeitplan** eines Thermostats.

1. Wählen Sie einen Tag oder farbigen Abschnitt und dann **Zeitplan bearbeiten**.
2. Stellen Sie Temperatur und Endzeit ein. Ziehen Sie die Grenzen oder verwenden Sie Fünf-Minuten-Schritte; Temperaturen werden in Schritten von 0,5 °C eingestellt.
3. Mit **Abschnitt teilen** oder **Abschnitt löschen** sind bis zu dreizehn Abschnitte pro Tag möglich. Der letzte Abschnitt endet um Mitternacht.
4. Kopieren Sie einen Tag auf ausgewählte Tage, Werktage, das Wochenende oder die gesamte Woche. Auch das Kopieren auf andere Thermostate kann vorab geprüft werden.
5. Wählen Sie **Geänderte Tage speichern**, um die Entwürfe zu senden. Warten Sie auf die Bestätigung jedes Tages.

Änderungen und Kopien bleiben bis zum Speichern lokal. **Alle Entwürfe verwerfen** sendet nichts. Entwürfe bleiben nach dem Neuladen des Browsers nicht erhalten. Beim Speichern wird auf Funkquittierung und das übereinstimmende gemeldete Profil gewartet; ein Home-Assistant-Dienstaufruf allein ist keine Bestätigung.

![Wochenprogramm-Editor mit sieben Zeitachsen, lokalem Entwurf und Steuerelementen zum Kopieren von Tagen](../images/device-schedule.png)

Unbekannte Tage werden nie mit angenommenen Programmen gefüllt. Der Cube kann ein bestehendes Wochenprogramm nicht automatisch aus einem Thermostat zurücklesen. Importieren Sie eine unterstützte Sicherung oder erstellen Sie ausdrücklich das gewünschte Programm. Angezeigte bekannte Zeitpläne sind der zuletzt erfasste oder quittierte Cache des Cubes.

Urlaubseinstellungen folgen ebenfalls **Zeitplan ausblenden** und erscheinen hier, wenn das Gerät sie bereitstellt. Programmzeiten sollten zur lokalen Uhr des Thermostats passen.

<a id="partners-and-radio-groups"></a>
## Partner und Funkgruppen

Schalten Sie **Netzwerkeinstellungen ausblenden** unter Cube **AUS**, um **Partner** zu verwenden.

**Funkgruppe** zeigt die Gruppe des ausgewählten Geräts und andere bekannte Mitglieder. Mit **Gruppe ändern** wählen Sie eine bestehende Gruppe anhand ihrer Mitglieder oder geben eine eigene ID ein. **Gruppe verlassen** entfernt nur die Mitgliedschaft dieses Geräts.

Partnereinträge unterscheiden **konfigurierte Verbindungen**, **beobachtete Kommunikation** und nur durch eine gemeinsame Gruppe bekannte Gegenstellen. Eine gemeinsame Gruppe beweist keine direkte Verbindung. Verbindungen sind gerichtet: Das Hinzufügen oder Entfernen einer Richtung ändert nicht automatisch das andere Gerät.

Prüfen Sie benanntes Gerät und Partner, bevor Sie eine Gruppen- oder Verbindungsänderung bestätigen.

![Partner-Registerkarte mit Gruppenmitgliedschaft und konfiguriertem gerichteten Partner](../images/device-partners.png)

<a id="device-settings"></a>
## Geräteeinstellungen

Bearbeiten Sie unter **Einstellungen** Gerätename und Raum. Schalten Sie **Erweiterte Einstellungen ausblenden** unter Cube **AUS**, um unterstützte Temperatur-, Ventil-, Anzeige- und Uhreinstellungen einzublenden.

Temperatureinstellungen umfassen Komfort-/Eco-Temperaturen, Grenzwerte, Messwertkorrektur und Verhalten bei offenem Fenster. Heizkörpergeräte können außerdem Boost-, Entkalkungs- und Ventileinstellungen anbieten. Verfügbare Felder hängen vom Gerät und den erkannten Entitäten ab.

**Prüfen und senden…** zeigt vor dem Senden den vollständigen Konfigurationsblock. Leere Felder bleiben unbekannt; füllen Sie vor dem Senden alle erforderlichen Werte aus. Ein Informationssymbol neben einem importierten Wert bedeutet **Importierte Sicherung — nicht funkbestätigt**; zeigen Sie mit der Maus darauf oder fokussieren Sie es für den Hinweis. Vom Gerät gemeldete Werte haben Vorrang.

![Einstellungen mit Gerätenamen, Temperatur- und Ventilkonfiguration](../images/device-settings.png)

Zurücksetzen und Entfernen folgen **Netzwerkeinstellungen ausblenden**:

- **Gerät vergessen** entfernt den Gateway-/Home-Assistant-Eintrag, setzt aber das physische Gerät nicht auf Werkseinstellungen zurück.
- **Werkseinstellungen** löscht die Konfiguration des physischen Geräts; möglicherweise muss es neu angelernt werden.

Beide Aktionen erfordern eine Bestätigung. Verwaltungsfunktionen stehen Home-Assistant-Administratoren zur Verfügung; normale Entitätsberechtigungen und MQTT-Zugriffsregeln gelten weiterhin.

<a id="cube"></a>
## Cube

**Cube** vereint Firmware- und MQTT-Einrichtung, Anlernen, Anzeigeeinstellungen und erweiterte Funkeinstellungen (standardmäßig eingeklappt). Die gerätespezifische Konfiguration bleibt im jeweiligen Gerätebereich.

![Cube-Firmwareaktualisierung und Anzeigeeinstellungen](../images/native-cube.png)

<a id="add-a-device"></a>
### Ein Gerät hinzufügen

Wählen Sie **Gerät anlernen · 60 Sekunden** und versetzen Sie dann Thermostat, Fensterkontakt oder Eco-Taster in den Anlernmodus. Warten Sie auf Funkmeldungen und MQTT-Discovery.

<a id="show-the-controls-you-need"></a>
### Benötigte Bedienelemente anzeigen

Bei einer ersten Firmwareinstallation stehen alle drei Ausblendschalter standardmäßig auf **EIN**:

| Einstellung | Bei EIN ausgeblendet |
| --- | --- |
| **Zeitplan ausblenden** | Wochenprofile und Urlaubseinstellungen. |
| **Netzwerkeinstellungen ausblenden** | Gruppen, direkte Verbindungen, Zurücksetzen und Entfernen. |
| **Erweiterte Einstellungen ausblenden** | Temperatur-, Ventil- und Uhrkonfiguration. |

Diese Einstellungen speichert der Cube; sie gelten im gesamten Panel. Das Ausschalten eines Ausblendschalters zeigt Bedienelemente, ändert aber keine Thermostateinstellungen.

<a id="restore-a-max-backup"></a>
## Eine `.max`-Sicherung wiederherstellen

Öffnen Sie **Sicherungen → Sicherung importieren (.max)** und wählen Sie einen unterstützten binären Export aus [MAX! home automation](https://www.dmitry-kazakov.de/ada/max_home_automation.htm).

Um die Datei vor dem Ersetzen der Originalfirmware zu erstellen, folgen Sie [den Sicherungsschritten oben](#before-the-first-flash-save-your-max-configuration). Gemeint ist der Export **Konfiguration speichern** dieses Werkzeugs, kein Home-Assistant-JSON-Schnappschuss und kein Rohspeicherabbild.

Die Vorschau ordnet Geräte anhand der exakten Funkidentität zu. Prüfen Sie ausgewählte Geräte und Aktionen:

| Aktion | Was sich ändert |
| --- | --- |
| **Namen / Bereiche** | In der Vorschau gewählte Home-Assistant-Namen und Raumzuordnungen. |
| **Sicherungswerte speichern** | Bewahrt unterstützte Einstellungen und Zeitpläne als gespeicherte MQTT-Werte auf, ohne Thermostatbefehle zu senden. Unvollständige Datensätze sind erlaubt. |
| **An Gerät senden** | Sendet ausdrücklich geprüfte vollständige Einstellungsblöcke oder Programmtage und wartet auf Bestätigung. |
| **Fehlende Geräte wiederherstellen** | Stellt bei kompatibler Firmware ausgewählte Identitäten im Cube-Verzeichnis wieder her, sofern angeboten. Erfindet weder Messwerte noch physische Verbindungen. |

Nicht jede `.max`-Datei enthält jede Option. In Wandthermostat-Datensätzen können Felder fehlen; Anzeigemodus, Urlaubsdaten und Uhreinstellungen sind nicht enthalten. Fehlende Werte bleiben unbekannt. Bewahren Sie die Originaldatei auf und prüfen Sie jede Wiederherstellungsvorschau.

Bestätigte Geräteeinstellungen, Zeitpläne und Verzeichnisdaten werden auf dem **MQTT-Broker** gespeichert und nach einem Neustart vom Cube erneut geladen. Aktivieren Sie die Festplattenpersistenz des Brokers und sichern Sie neben Home Assistant auch die Broker-Daten. Eine `.max`-Datei ist keine vollständige Sicherung des laufenden Systems.

<a id="configuration-backups-and-manual-restoration"></a>
## Konfigurationssicherungen und manuelle Wiederherstellung

Öffnen Sie **Sicherungen → Konfigurationssicherung**, um einen JSON-Schnappschuss zu erstellen oder herunterzuladen, einen der fünf gespeicherten Schnappschüsse zu laden oder eine zuvor exportierte JSON-Datei zu importieren. Der Schnappschuss enthält bekannte Geräteidentitäten, Firmware-Namen, Home-Assistant-Namensüberschreibungen, Räume, Gruppen, konfigurierte Partner, Temperatur-/Ventileinstellungen, Anzeigeeinstellungen und Wochenprogramme. Auch das gespeicherte Firmware-Verzeichnis wird dekodiert; das Ausblenden erweiterter Funktionen oder Zeitpläne entfernt daher keine bekannten Werte aus der Sicherung. Unbekannte Werte und die Herkunft importierter/gespeicherter Daten bleiben erhalten.

Bevor Home Assistant seine Konfiguration sichert, erstellt und speichert der Sicherungs-Hook der Integration einen neuen Schnappschuss im HA-Speicher. Nehmen Sie **Home-Assistant-Konfiguration** in die Sicherung auf; eine reine Add-on-Sicherung kann den Integrationsspeicher nicht enthalten. Verwendet werden das bestehende HA-Sicherungssystem und der MQTT-Client, ohne separaten Server oder Sicherungs-Add-on.

Laden Sie zur Wiederherstellung einen Schnappschuss, wählen Sie **Wiederherstellungsvorschau**, prüfen Sie alle Unterschiede und Warnungen, wählen Sie **Konfigurationswiederherstellung bestätigen** und dann **Konfiguration wiederherstellen**. Vorschau und Laden einer Datei senden keine Gerätebefehle. Die Bestätigung ist kurzzeitig und nur einmal verwendbar. Cube- und Geräteidentitäten werden während des Vorgangs erneut geprüft; unbekannte Identitäten oder unvollständige Blöcke werden ohne erfundene Standardwerte übersprungen. Die Wiederherstellung ergänzt nur unterstützte bekannte Konfiguration; sie lernt keine Geräte an, setzt sie nicht zurück, vergisst sie nicht und entfernt keine anderen Partner automatisch.

Der Vorgang wartet auf Platz in der Funkwarteschlange und auf Befehlsergebnisse. **Quittiert** bedeutet Paketannahme; **Vom Gerät bestätigt** erfordert einen ausdrücklich übereinstimmenden Funkwert. Gleichzeitige andere Befehle können den Vorgang stoppen, statt als dessen Ergebnis verwechselt zu werden. **Verbleibende Aktionen abbrechen** stoppt noch nicht veröffentlichte Arbeit; eine bereits gesendete Aktion kann noch abgeschlossen werden. Fehlgeschlagene oder ungewisse Befehle werden nie automatisch wiederholt. Aktuelle Betriebsarten/Sollwerte werden als Kontext erfasst, nicht als Heizbefehle wieder abgespielt.

![Gespeicherte Konfigurationsschnappschüsse unter Sicherungen](../images/native-backups.png)

![Wiederherstellungsvorschau mit Unterschieden und ausdrücklicher Bestätigung](../images/configuration-restore-preview.png)

Das Wiederherstellen einer HA-Sicherung, ein Neustart der Integration oder eine neue MQTT-Verbindung **wendet diese JSON-Schnappschüsse niemals automatisch an**. Verwenden Sie für die ausdrückliche Wiederherstellung die Sicherungs-/Wiederherstellungsseite. Das normale Verhalten des gespeicherten Cube-Verzeichnisses bleibt davon unabhängig bestehen.

<a id="room-heating-demand"></a>
## Heizbedarf der Räume

**Heizung → Raumwärmebedarf** ist die zentrale Stelle für Raumregeln, die Panel, native HA-Bedarfsentitäten und Entscheidung gemeinsam nutzen. Home-Assistant-Bereiche haben Vorrang vor gespeicherten Raummetadaten. Jeder Raum erhält außerdem einen nativen Sensor für die maximale Ventilöffnung für eigene Automatisierungen.

Wählen Sie automatischen Wandthermostat-Vorrang, Ventilöffnung, fehlende Grade oder eine Kombination aus Ventil- und Temperaturkriterium. Gemeinsame Vorgaben und raumbezogene Abweichungen werden hier eingestellt; **Entscheidung** verwendet dieselben Ergebnisse ohne einen zweiten Satz Raumregeln.

Standardmäßig hat ein **Wandthermostat mit aktuellen Live-Daten Vorrang**: Bedarf EIN ab **0,2 °C unter dem Sollwert**, AUS beim Sollwert; sein AUS-Modus bedeutet keinen Bedarf. Ohne nutzbaren Wandthermostat gelten für Ventile **EIN bei 10 % / AUS bei 5 %**. Standardwerte sind **120 Sekunden** Raumstabilität und **900 Sekunden** Funkdatenfrische. Ein Quellenwechsel setzt ausstehenden Bedarf zurück.

Bei unvollständiger Heizkörperabdeckung kann eine aktuelle Öffnung am EIN-Schwellenwert Bedarf belegen; andernfalls bleibt das Ergebnis unbekannt, niemals AUS. Warnungen zu fehlenden Heizkörpern bleiben vom wandthermostatbasierten Bedarf getrennt. Maximalöffnungssensor und passives thermisches Lernen erfordern weiterhin vollständige aktuelle Heizkörperdaten.

Die kompakte Tabelle zeigt Ist-/Solltemperatur, fehlende Grade, Ventilöffnung und Status. Eine Flamme markiert aktiven Bedarf; unbekannte Werte bleiben Striche statt Null. Die Zeilendetails zeigen Quelle, Regel, Schwellenwerte, Abdeckung und Erklärung, ohne Einstellungen zu ändern.

![Raumwärmebedarf und optionaler Entscheidungsausgang in der Simulation](../images/native-heating.png)

<a id="heating-decision"></a>
### Heizungsentscheidung

**Heizung → Entscheidung** kann optional ein ausdrücklich ausgewähltes HA-Relais (`switch`) oder einen `input_boolean`-Helfer für eine externe Automation steuern. Die Funktion startet deaktiviert und ohne Ziel. Simulation ist immer verfügbar, ohne Aktivierungs-Kontrollkästchen. Wählen Sie Ziel und Regeln und dann **Anwenden**. Speichern betätigt nichts: Prüfen Sie die berechneten Ergebnisse, bevor Sie **Gespeicherten Ausgang aktivieren** für dieses gespeicherte Ziel drücken. Das Bearbeiten von Ziel oder Regeln versetzt den Ausgang zurück in die Simulation. **Ausgangssteuerung aussetzen** pausiert reale Steuerung, während die Simulation verfügbar bleibt. Deaktivierter Modus und Simulation senden keine Relaisbefehle, auch kein implizites AUS an das zuvor aktive Ziel.

**Heizung → Raumheizbedarf** ist die einzige Quelle des Raumbedarfs, gemeinsam für Panel, native HA-Heizbedarfsentitäten und Entscheidung. Konfigurieren Sie hier gemeinsame Schwellen und raumbezogene Abweichungen; es gibt nur eine Raumergebnistabelle. Jeder Raum belegt auch auf Mobilgeräten eine kompakte Zeile fester Höhe: Mess- und Solltemperatur, fehlende Grad und Ventilöffnung bleiben sichtbar. Eine Flamme kennzeichnet aktiven Bedarf; andernfalls bleibt diese Zelle leer. Unbekannte Werte bleiben Striche mit Warnsymbol und werden nie als AUS oder null fehlende Grad dargestellt. Die Detailschaltfläche öffnet ein separates schreibgeschütztes Panel mit vollständigem Raumnamen, Quelle, Kriterium, Abdeckung, Schwellen und Statuserklärung. Sie fügt niemals zusätzliche Tabellenzeilen ein. Werte werden bei geöffneten Details weiterhin aktualisiert. Wählen Sie automatischen Vorrang aktueller Wandthermostatwerte (Heizkörperventile als Ersatz), Ventile, fehlende Grad oder beides mit UND/ODER. Auch Raumaktualität und optionale Raumstabilität werden hier konfiguriert, nicht nochmals unter Entscheidung.

**Gemeinsame Raumregeln** bieten gemeinsame Vorgaben und unabhängige Abweichungen je Raum:

- Maximale aktuelle Heizkörperventilöffnung mit getrennten EIN-/AUS-Schwellen.
- Fehlende Grad `max(0, Sollwert − Messwert)` mit getrennten EIN-/AUS-Schwellen. Ein aktueller Wandthermostat hat Vorrang. Andernfalls müssen alle Heizkörper aktuelle Temperatur-/Sollwertpaare haben; verwendet wird das größte Einzeldefizit (kein Mittelwert, der einen kalten Heizkörper verbergen könnte). Die Quelle ist vom passiven Lernen unabhängig.
- Kombinieren Sie diese Kriterien mit UND oder ODER zum maßgeblichen Raumbedarf.

**Entscheidung** fasst nur diese gemeinsamen Ergebnisse zusammen und verwaltet den gewählten Ausgang:

- Verlangen Sie einen beliebigen Raum, mindestens N Räume oder alle ausgewählten Räume. Ohne Raumauswahl gelten alle aktuellen Räume. Ausgeschlossene Räume behalten ihre eigenen HA-Bedarfsentitäten.
- Alternativ oder zusätzlich verwenden Sie die Summe gemeinsamer positiver Raumdefizite: standardmäßig EIN bei ≥1,2 °C kumuliert, AUS bei ≤0,3 °C kumuliert. Warme Räume gleichen kalte niemals aus. Das ist ein Index, keine Durchschnittstemperatur oder Heizleistung. Kombinieren Sie Raum- und Summenregel mit UND oder ODER.

Zwischen EIN-/AUS-Schwellen behält jedes Kriterium sein vorheriges bekanntes Ergebnis. Ohne gültige Vorgeschichte bleibt es unbekannt. Die optionale **Raumbedarfsstabilität** filtert jedes gemeinsame Raumergebnis, sodass Panel und native Entitäten übereinstimmen. Globale EIN-/AUS-Stabilität unter Entscheidung filtert die abschließende Zusammenfassung (auch für die Summenregel nützlich), unabhängig von minimaler Relais-EIN-/AUS-Dauer. Globale Vorgaben sind je 120 Sekunden sowie mindestens 180 Sekunden EIN/AUS. Globale Stabilität und Mindestdauer laufen überlappend; beide müssen verstrichen sein. Passen Sie diese Werte an die Anforderungen des Geräteherstellers an.

**Ungewiss bedeutet AUS.** Unbekannte oder veraltete Daten, kein verbleibender ausgewählter Raum oder ein nicht verfügbarer Cube fordern sofort AUS an und umgehen AUS-Stabilität und Mindest-EIN-Dauer. Bekannte Daten können das konfigurierte Ergebnis weiterhin belegen: Teilweise Ventilabdeckung kann oberhalb der EIN-Schwelle EIN belegen, niemals AUS; eine unvollständige Defizitsumme kann EIN belegen, wenn ihre bekannte Teilsumme bereits die EIN-Schwelle erreicht, niemals AUS. Ein nicht verfügbares Ziel wird als **Stopp angefordert, nicht bestätigt** angezeigt, niemals als AUS. Die Integration kann ein unerreichbares Relais physisch nicht stoppen. Nach Rückkehr der Daten gelten wieder normale EIN-Stabilität und Mindest-AUS-Dauer.

Einstellungen überdauern Neustarts, Live-Daten, Hysterese und Timer nicht. Vor EIN sind neue aktuelle Daten nötig; ein aktiver Ausgang fordert während des Wartens AUS an. Die Migration entfernt die frühere doppelte Berechnung. Gespeicherte benutzerdefinierte Entscheidungs-Raumregeln werden gemeinsame Raumregeln, mit null Raum-Entprellung und ihren bestehenden globalen Timern. Andernfalls bleiben die vorherigen nativen Wandthermostat-Vorrangschwellen und die Raum-Entprellung erhalten, wie zuvor ohne zusätzliche globale Verzögerungen. Bei Neuinstallation gelten gemeinsam automatisch Ventil 10/5 %, Temperaturdifferenz 0,2/0 °C und Raumstabilität 120 s. Ein zuvor aktiver Ausgang pausiert während dieser Vereinheitlichung in Simulation und erfordert ausdrückliche Reaktivierung; kein Befehl geht an das alte Ziel. Spätere Neustarts erhalten den gespeicherten Modus, nicht Live-Schaltzustände. Auch das Bearbeiten gemeinsamer Raumregeln pausiert aktive Ausgabe. Bestehende Raumentitätsidentitäten bleiben stabil; ihre Zustände entsprechen nun den gemeinsamen Regeln. Passives thermisches Lernen bleibt unverändert.

<a id="passive-thermal-profiles"></a>
## Passive thermische Profile

**Thermik → Thermische Profile → Thermische Einstellungen** aktiviert optionales, rein lesendes Lernen. Wählen Sie eine Quelle für Heizaktivität:

- **Schalterzustand:** Eine bestehende `switch`-Entität, als ein/aus gelesen. Das zeigt den Relaiszustand, nicht zwingend Brennerbetrieb.
- **Zustand oder Attribut:** Entitätszustand oder optionales Attribut, mit ausdrücklichen aktiven und inaktiven Werten. Nicht passende/nicht verfügbare Werte bleiben unbekannt.
- **Schätzung aus Rücklauftemperatur:** Ein gemeinsamer Rücklaufwassersensor mit konfigurierbaren EIN-/AUS-Schwellen und Verzögerung. Dies wird immer als geschätzt gekennzeichnet: Heißer Rücklauf beweist weder Zirkulation noch Kesselbetrieb. Es gibt keinen automatischen Wechsel von einer anderen Quelle in diesen Modus.

Rücklauf- und Außentemperatursensoren sind in jedem Modus optionaler Kontext. Für die Außentemperatur können Sie auch eine Home-Assistant-`weather`-Entität wählen: Verwendet werden deren aktuelles Attribut `temperature` und `temperature_unit` (keine Vorhersagen), mit denselben Aktualitäts- und Verfügbarkeitsprüfungen wie bei Temperatursensoren. Wählen Sie bei Bedarf je Raum einen Temperatursensor. Andernfalls haben aktuelle MAX-Wandthermostatmessungen Vorrang vor dem Median der Heizkörpertemperaturen. Ist ein bekannter Wandthermostat nicht verfügbar, bleibt der Raum unbekannt, statt zu Heizkörperwerten zu wechseln. Nur Räume ohne bekannten Wandthermostat verwenden den Heizkörpermedian. Sollwerte werden niemals als Raumtemperatur verwendet. Sensortemperatureinheiten werden in °C umgerechnet.

Profile zeigen beobachtete Erwärmungs-/Abkühlraten (°C/h), Reaktionsverzögerung (Minuten), Restanstieg nach dem Schließen (°C), Beobachtungszahlen und Vertrauensniveau. Das sind empirische Reaktionen, keine physikalische Wärmekapazität, Heizleistung oder Dämmwerte. Kompakte Raumkarten zeigen beobachtete Erwärmung und Abkühlung als vorzeichenbehaftete Temperaturänderungen in einer Stunde, jeweils mit Beobachtungszahl, Belegstärke und historischem Geltungsbereich. Fehlende Ergebnisse bleiben Striche, nicht null, mit einem Lernhinweis je Raum ohne abgeschlossene Beobachtungen. Reaktion und Restanstieg stehen unter **Details anzeigen**. **Erweiterte Details** enthält nur Beobachtungsbilanz, beobachtete Einflüsse und Datengrenzen; nicht mehr jede Kombination als Verlaufsregister. Eine gemeinsame Sperrmeldung für Netzdaten erscheint einmal über den Karten, nennt Räume mit unvollständiger Heizkörperabdeckung und verlinkt auf Geräte. Historische Zusammenfassungen bleiben bei pausierter oder blockierter Live-Erfassung verfügbar, ohne aktuelle Daten vorzutäuschen.

Jede Kennzahl verwendet, sofern vorhanden, mindestens drei **ähnliche historische Beobachtungen**: gleiche Heizkörpertopologie/-gesamtzahlen und Zahl offener Heizkörper im Raum; Innen-Außen-Differenzband innerhalb von 5 °C, Raumöffnung innerhalb von 25 Prozentpunkten, Zahl anderer offener Heizkörper innerhalb von eins, Summe anderer Öffnungen innerhalb von 100 Punkten und Rücklaufband innerhalb von 10 °C. Dies sind ähnliche historische Bedingungen, keine Vorhersagen für jetzt. Ohne genügend solche Beobachtungen zeigt die Karte ausdrücklich **Globaler Verlauf — andere Bedingungen**. Veralteter/fehlender Live-Kontext kann keine Ähnlichkeit belegen. Berechnet wird aus abgeschlossenen Rohbeobachtungen, nicht aus einem Durchschnitt von Fallmittelwerten. Jede Kennzahl hat eigenen Median, Anzahl und beobachteten Zentralbereich (interpolierte Quartile, bei weniger als vier Beobachtungen Extremwerte). Die Belegstärke ist unter drei gering, unter zehn mittel und ab zehn hoch; das ist weder statistischer Beweis noch Vorhersageintervall. Alte Beobachtungen ohne Bedingungskontext bleiben für den globalen Verlauf zulässig; ihnen wird nie Wetter- oder Netzkontext erfunden. Diese Profile bleiben strikt passiv: Sie sagen keine Temperaturen voraus und steuern keine Heizung.

Das System hat eine gemeinsame Heizaktivitätsquelle. Vergleichbare Raumprofile erfordern außerdem aktuelle Live-Ventilpositionen jedes bekannten Heizkörpers, auch außerhalb dieses Raums. Sie unterscheiden die Zahl offener Raumheizkörper und das Band der mittleren Ventilöffnung (25 Prozentpunkte), die Zahl anderer offener Heizkörper und deren summiertes Öffnungsband (100 Prozentpunkte) sowie, falls verfügbar, das gemeinsame Rücklauftemperaturband (10 °C). Ein Topologie-Fingerabdruck verhindert das Vermischen unterschiedlicher Heizkörper-/Raumzuordnungen. Offen bedeutet gemeldete Position über null; diese Prozentsätze sind Ventilpositionen, **keine Durchflussmengen oder Leistungsanteile**. Der Cube sieht nur seine bekannten MAX-Heizkörper: Manuelle/nicht angelernte Kreise, Pumpenänderungen und hydraulischer Abgleich werden nicht gemessen. Das Modell lernt beobachtete Reaktionen unter vergleichbaren Bedingungen; es berechnet weder physikalischen Durchfluss noch Watt.

Die erweiterte Einflusszusammenfassung vergleicht Erwärmung mit Raumöffnung, anderen offenen Heizkörpern und Rücklauftemperatur sowie Abkühlung mit der Innen-Außen-Differenz. Sie gleicht die anderen erfassten Bedingungsklassen, Topologie und Innentemperatur ab, verlangt drei Beobachtungen pro Stufe in mindestens zwei getrennten abgeglichenen Gruppen und meldet nur Änderungen ab 0,05 °C/h mit mindestens 75 % übereinstimmender Richtung. Fehlender Rücklaufkontext, breite Temperaturbereiche oder widersprüchliche Vergleiche können keinen Trend belegen. Anzahlen und verglichene Stufen werden angezeigt; nicht belegte Einflüsse werden als unbestimmt gruppiert. Dies sind Zusammenhänge, keine kausalen Wirkungen: Nicht gemessene Änderungen an Vorlauf, Pumpe, Wetter, Belegung oder anderen Bedingungen können sie weiterhin verzerren. Die Darstellung löscht oder ändert keine Beobachtungen. Fehlende/veraltete/nur gespeicherte Ventildaten oder ein konfigurierter Rücklaufsensor ohne aktuellen Wert blockieren neues Lernen, statt Belege zu erfinden. Gültige stabile Zeitfenster können bei geändertem Netzkontext abgeschlossen werden; die Änderung selbst erfindet weder Heizübergang noch Reaktionsverzögerung oder neue Temperaturmessung. Der begrenzte Schema-3-Speicher akzeptiert bestehende Schema-1/2-Verläufe ohne erfundenen Zusatzkontext.

Rücklaufwasser bleibt optional. Es kann ein kaltes von einem bereits warmen Netz und beobachtete Betriebszustände unterscheiden, verrät aber nicht die Vorlauftemperatur: Eine geänderte Kessel-Vorlaufeinstellung kann Ergebnisse weiterhin verzerren. Weder Rücklauftemperatur allein noch Summen der Ventilöffnungen messen Zirkulation, Brennerleistung oder Raumleistung. Für die wasserseitige Wärmeübertragung wären ein Vorlaufsensor und eine echte Durchflussmessung nötig; diese werden hier nicht abgeleitet. Nur abgeschlossene Segmente mit genügend unterschiedlichen Messungen tragen bei; wiederholte zwischengespeicherte MQTT-Temperaturen erzeugen keine neuen unabhängigen Belege. Firmware mit temperaturspezifischen Funkmarkierungen lässt wiederholt gleiche Temperaturen als unterschiedliche Messungen zählen: Ein abgeschlossenes stabiles Segment kann **0 °C/h** ergeben. Die Reaktionsverzögerung bleibt unbekannt, wenn kein Anstieg beobachtet wird. Ältere Firmware behält konservative Erfassung bei Wertänderung bei; wiederholte MQTT-Veröffentlichungen allein erneuern die Messaktualität niemals. Große Rücklauf-/Außentemperaturänderungen unterbrechen ein Segment; die Profile beanspruchen keine Wetterbereinigung. Fenster, veraltete/fehlende Werte, unvollständige Heizkörperabdeckung und unbekannte Aktivität unterbrechen Lernen. Fehlende Kontakte werden nicht als geschlossen angenommen. Räume ohne konfigurierte Kontakte können offene Fenster nicht erkennen.

Lernen ist standardmäßig deaktiviert und wählt keine Entität automatisch. Gespeicherte Einstellungen und begrenzte Zusammenfassungen überdauern Neustarts, aktive Beobachtungen werden nach Neustart oder Datenlücke jedoch nie fortgesetzt. Pausieren erhält Ergebnisse; Änderungen an Quellen, Schwellen oder Sensorzuordnungen löschen gelernte Profile, damit inkompatible Daten nicht vermischt werden. Diese Funktion ändert weder Entscheidungsausgang, Kesselzustand, Ventilbefehle, Sollwerte noch Zeitpläne. Vorausschauende Steuerung wird dadurch weder aktiviert noch implementiert.

![Passive thermische Profile mit historischen Beobachtungen und deren Anzahl](../images/native-thermal.png)

<a id="firmware-updates"></a>
## Firmwareaktualisierungen

Diese Anleitung gilt für einen Cube, der bereits **Recovery** verwendet.

Öffnen Sie **Cube → Firmware installieren → Installierte Firmware aktualisieren** und klicken Sie auf **Aktualisierung prüfen**. Prüfen Sie installierte und Zielversion sowie die GitHub-Versionshinweise und wählen Sie **Aktualisierung installieren** oder **Firmware neu installieren**. Home Assistant prüft GitHub, erkennt den bestehenden Modus **Normal / No credit**, lädt die passende Firmware herunter, authentifiziert und installiert sie über **Ethernet** und prüft den neu gestarteten Cube. Es gibt weder Modusauswahl noch Dateiauswahl oder Kopieren auf USB-Laufwerk. MQTT-Einstellungen und Anlernungen bleiben erhalten; dieselbe Aktion installiert auch die aktuelle Version erneut, wenn der Cube bereits aktuell ist.

Home Assistant prüft offizielle Versionen beim Start und alle sechs Stunden. Öffnen Sie **Einstellungen → System → Aktualisierungen** oder verwenden Sie **Cube → Recovery-Firmwareaktualisierungen**.

- **Firmwareaktualisierungen prüfen** fordert eine neue Prüfung an, wenn keine Aktualisierung angeboten wird.
- **Aktualisierung in Home Assistant installieren** öffnet den nativen Aktualisierungsdialog. Wählen Sie dort **Installieren**, um die signierte Firmware über Ethernet herunterzuladen, zu authentifizieren und hochzuladen.
- **Signierte UF2 für USB herunterladen** lädt das Paket passend zum gemeldeten Modus Normal / No credit. Aktivieren Sie mit der Taste auf der Unterseite das Recovery-USB-Laufwerk und kopieren Sie die signierte UF2 darauf.

Die Aktualisierung erhält Kreditmodus, Einstellungen und Anlernungen. Ein unbekannter Kreditmodus blockiert die Installation. Lassen Sie Strom und Ethernet angeschlossen und prüfen Sie die vom neu gestarteten Cube gemeldete Version. Ein Download oder abgeschlossener Upload allein wird nicht als erfolgreiche Installation gemeldet.

Ist der Cube bereits in **Ethernet-Recovery**, erkennt derselbe Assistent dies und setzt den Upload ohne `B01` oder USB fort. Der Cube muss Home Assistant bereits bekannt sein: HA speichert Adresse, Ausgangsversion und Modus Normal / No credit aus der letzten MQTT-Meldung; diese bleiben nach HA-Neustart verfügbar. In diesem Recovery-Kontext werden keine MQTT-Zugangsdaten gespeichert. Die Prüfung kennzeichnet sie als zuletzt bekannte Werte. Da der aktuelle Recovery-Endpunkt keine Geräteidentität bereitstellt, prüft HA nach dem Verbinden auch die Cube-MAC in seiner lokalen IPv4-Nachbartabelle. Dazu müssen HA und Cube im selben LAN sein; eine unbekannte oder abweichende MAC blockiert den Upload. Eine geroutete Verbindung ohne lokale MAC-Sichtbarkeit kann diese Recovery-Abkürzung nicht verwenden.

Verwenden Sie mit Recovery signierte **UF2**-Pakete; kopieren Sie keine rohen `.bin`-Anwendungen auf dessen Laufwerk. Siehe [Firmwareaktualisierung und Recovery](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#normal-remote-and-usb-updates-after-migration).

Firmware stammt aus den offiziellen [a-culfw-GitHub-Veröffentlichungen](https://github.com/fensoft/a-culfw/releases). Zum Prüfen und Herunterladen ist Internet nötig; alltägliches Heizen bleibt lokales MQTT. Das Aktualisieren des Python-Codes der HACS-Integration erfordert einen **Neustart von Home Assistant**.

<a id="diagnostics"></a>
## Diagnose

Diagnose vereint Systemübersicht und Fehleranalyse: bekannte und erreichbare Geräte, Batterieabdeckung, Funkwarteschlange, Uhr, Laufzeit und MQTT-Zustand. Fehlende Werte bleiben unbekannt; veraltete Telemetrie wird als zuletzt gemeldet gekennzeichnet.

Der Uhrabschnitt zeigt Synchronisationsquelle und Zeit seit letzter Synchronisation, sofern die Firmware dies unterstützt. HA sendet UTC gedrosselt über die bestehende MQTT-Verbindung beim Start und bei Cube-Neuverbindung/-Neustart; Firmware-NTP bleibt Ersatz. Es wird kein lokaler NTP- oder HTTP-Zeitserver gestartet.

Administratoren können **Befehlswarteschlange** und **Befehlsjournal** prüfen. Warteschlangenzeilen zeigen Ziel, Befehlssequenz, Alter, Versuche und Wartegrund. Der Verlauf ist auf 200 Einträge begrenzt und unterscheidet angefordert, eingereiht/ausstehend, gesendet, quittiert, bestätigt und fehlgeschlagen. Beliebige MQTT-Nutzdaten und Broker-Zugangsdaten werden nicht protokolliert. Gespeicherte Befehlszustände beim Start erscheinen nicht als neue Anforderungen. Neuere ungesendete Sollwerte können ausstehende Sollwerte desselben Geräts ersetzen; laufende Befehle und die übrige Reihenfolge bleiben erhalten.

Detaillierte Warteschlangen-, Uhrquellen- und Bestätigungsmetadaten erfordern passende Firmwareunterstützung. Bei älterer Firmware bleiben fehlende Details unbekannt; verfügbare Gesamtzahlen und bestehende Gerätebedienung funktionieren weiter.

Diagnose trennt aktuellen Verbindungs-, Identitäts-, Uhr- und Warteschlangenstatus von Aktivitätszählern und technischen Details. Klappen Sie Abschnitte für Firmware, Netzwerk, Uhr, Verlauf oder einzelne Geräte auf.

Historische Verbindungsabbrüche und Fehler zählen Ereignisse seit dem Start; ein Wert größer null bedeutet für sich nicht, dass der Cube aktuell fehlerhaft arbeitet.

![Diagnose mit aktuellem Status, Aktivitätszählern und aufklappbaren technischen Berichten](../images/native-diagnostics.png)

Für Unterstützung wählen Sie **Diagnose herunterladen (JSON)**. Der lokale Bericht verwendet Gerätealiasnamen und lässt Zugangsdaten, Netzwerk-/Funkadressen, Seriennummern, Gerätenamen und Rohpakete weg. Die Bildschirmseite kann diese Details zeigen; teilen Sie deshalb den bereinigten Bericht, wenn Sie ein Problem melden.

<a id="troubleshooting"></a>
## Fehlerbehebung

| Problem | Was zu prüfen ist |
| --- | --- |
| Kein Seitenleisteneintrag | HA-Start und MQTT-Discovery abwarten, dann **Integration hinzufügen → MAX! Cube** versuchen. Bei Einrichtungsfehlern HA-Protokolle prüfen. |
| Panel öffnet, aber kein Cube erscheint | Sicherstellen, dass HA-MQTT-Integration und Cube denselben Broker verwenden. Ethernet und gespeicherte Broker-Einstellungen des Cubes prüfen. |
| Geräte fehlen | Batteriegeräten Zeit zum Senden geben. Anlernen, MQTT-Discovery und aktivierte Funk-Zulassungsfilter prüfen. |
| Einstellung oder Seriennummer ist leer | Der Cube kennt sie noch nicht oder sie fehlt in der Sicherung. Unbekannte Werte werden nicht geraten. |
| Zeitplan oder erweiterte Funktionen fehlen | Zugehörigen Ausblendschalter unter Cube AUS schalten, Administratorkonto verwenden und aktivierte MQTT-Entitäten prüfen. |
| Befehle bleiben in der Warteschlange | Batteriegeräte und Funksendebeschränkungen können die Zustellung verzögern. Vor Wiederholung Warteschlange und letzte Gerätemeldung prüfen. |
| Ein Gerät zeigt Funkfehler | Letzte Meldung, Batterie, Signal und Befehlsstatus prüfen. Diagnose unterscheidet Gerätewarnungen von Cube- oder MQTT-Verbindungsproblemen. |
| Batteriestatus ist Unbekannt | Es wurde keine brauchbare Batteriemeldung empfangen; unbekannt bedeutet nicht, dass die Batterie in Ordnung ist. |
| Cube-Suche findet nichts | Bei anderem Subnetz, Container-Netzwerk oder eigenem Konsolenport manuelle Adresse verwenden. Erreichbarkeit von HA zum Cube prüfen. |
| Firmwareaktualisierung ist unbestätigt | Vor Wiederholung Stromversorgung, LAN-Zugriff und gemeldete Version nach Neustart prüfen. |
| Neue Integrationsversion erscheint nicht | Nach Python-Änderungen Home Assistant neu starten und das Panel erneut öffnen. |

Beschreiben Sie in einem [Issue](https://github.com/fensoft/ha-max-cube/issues) Aktion, erwartetes Ergebnis und ungefähre Uhrzeit und fügen Sie die bereinigte Diagnose-JSON bei. Halten Sie Zugangsdaten und persönliche `.max`-Exporte privat.

<a id="on-your-phone"></a>
## Auf Ihrem Smartphone

Dasselbe Panel passt sich schmalen Bildschirmen an; Raumkarten und Geräte-Registerkarten sind über die Seitenleiste verfügbar.

![MAX! Cube-Geräteansicht auf einem schmalen Smartphone-Bildschirm](../images/native-mobile.png)

![Kompakte Raumansicht auf dem Smartphone](../images/native-rooms-mobile.png)

![Raumbedarf und Entscheidungssimulation auf dem Smartphone](../images/native-heating-mobile.png)

---

[Erweiterte Import- und Zeitplandetails](../../frontend/README.md) · [Entwicklerhandbuch für Build und Tests](../../HACS.md) · [Hinweise zu Stabilitätstests](../TESTING.md) · [Firmware-Quelltext](https://github.com/fensoft/a-culfw) · [Lizenz](../../LICENSE)
