<a id="installation-and-operation"></a>
# Installazione e funzionamento

[English](../../docs/INSTALLATION.md) | [Français](INSTALLATION.fr.md) | [Español](INSTALLATION.es.md) | [Italiano](INSTALLATION.it.md) | [Deutsch](INSTALLATION.de.md)

La [guida utente MAX! Cube](it.md) è il manuale di installazione e uso quotidiano e include le schermate usate nella pagina del repository HACS.

**Installazione dal Marketplace:** con HACS / Marketplace già installato, cerchi **MAX! Cube** nel catalogo predefinito, apra **MAX! Cube - Direct MQTT** di **fensoft** nella categoria **Integrazione** e scarichi l'ultima versione stabile. Riavvii Home Assistant e apra **MAX! Cube** nella barra laterale. Non serve un repository personalizzato. Se manca la voce, aggiunga **MAX! Cube** da **Impostazioni → Dispositivi e servizi → Aggiungi integrazione**. [Aprire la scheda del Marketplace](https://my.home-assistant.io/redirect/marketplace_repository/?owner=fensoft&repository=ha-max-cube&category=integration).

- [Installare in Home Assistant](it.md#install-in-home-assistant)
- [Collegare il Cube e configurare MQTT](it.md#connect-your-cube)
- [Dispositivi e comandi quotidiani](it.md#devices)
- [Programmi settimanali](it.md#weekly-schedules)
- [Dispositivi collegati e gruppi radio](it.md#partners-and-radio-groups)
- [Impostazioni del dispositivo](it.md#device-settings)
- [Configurazione del Cube](it.md#cube)
- [Backup e ripristino manuale](it.md#configuration-backups-and-manual-restoration)
- [Domanda di riscaldamento](it.md#room-heating-demand) e [Decisione](it.md#heating-decision)
- [Profili termici passivi](it.md#passive-thermal-profiles)
- [Aggiornamenti firmware Recovery](it.md#firmware-updates)
- [Diagnostica](it.md#diagnostics) e [risoluzione dei problemi](it.md#troubleshooting)

<a id="which-firmware-procedure-should-i-use"></a>
## Quale procedura firmware usare?

Il firmware installato sul Cube è quello di questo progetto, **basato su a-culfw** e mantenuto in [fensoft/a-culfw](https://github.com/fensoft/a-culfw), con supporto MQTT diretto. Sostituisce il firmware eQ-3 originale. L'installazione dell'integrazione tramite HACS non esegue da sola il flash del Cube.

Per aggiornamenti automatici Ethernet, apra **Cube → Installa firmware → Aggiorna firmware installato → Esamina aggiornamento**. L'installatore seleziona automaticamente la variante Normal / No credit esistente, la scarica da GitHub e verifica il Cube dopo l'installazione. Non servono connessione USB né riconfigurazione MQTT. È richiesto Recovery.

Per un Cube che usa già Recovery, utilizzi l'entità di aggiornamento firmware di Home Assistant o **Cube → Aggiornamenti firmware Recovery**. Gli aggiornamenti USB usano un UF2 firmato sull'unità Recovery. L'assistente **Installa firmware** del pannello può configurare MQTT via Ethernet con rilevamento del Cube e credenziali dell'account dedicato al Cube inserite manualmente; non copia mai le credenziali MQTT di Home Assistant. Consulti [Collegare il Cube](it.md#connect-your-cube) per la configurazione del broker. Questo percorso dell'assistente non è la procedura di prima installazione per gli attuali rilasci firmati.

Per un Cube ancora con firmware originale, segua le [istruzioni di migrazione e stato hardware](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#migration-and-hardware-status) del progetto firmware. Sorgenti e istruzioni di migrazione rimangono in quel progetto.

<a id="development-and-verification"></a>
## Sviluppo e verifica

Consulti [Compilare, impacchettare e pubblicare](../../HACS.md) per pacchetti e comandi di test degli sviluppatori, [Note di implementazione del frontend](../../frontend/README.md) per il comportamento di importazione e programmi, e [Test e stabilità](../TESTING.md) per i controlli simulati registrati e la procedura di banco hardware dedicato.
