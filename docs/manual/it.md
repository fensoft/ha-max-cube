# MAX! Cube - Direct MQTT

[English](../../README.md) | [Français](fr.md) | [Español](es.md) | [Italiano](it.md) | [Deutsch](de.md)

<a id="who-am-i"></a>
## Chi sono?

Uso il riscaldamento MAX! da 14 anni. Tutto è iniziato con un'applicazione Node.js che avevo sviluppato per collegare il Cube a [Jeedom](https://web.archive.org/web/20210304160344/https://forum.jeedom.com/viewtopic.php?f=133&t=11227). Sono poi passato a una [configurazione Node-RED con MQTT e rilevamento automatico in Home Assistant](https://community.home-assistant.io/t/eq-3-max-integration/628530/52?u=fensoft), prima di utilizzare **a-culfw** per diversi anni.

<a id="the-project"></a>
## Il progetto

**MAX! Cube - Direct MQTT** prosegue questo percorso: riunire i comandi quotidiani, la richiesta di riscaldamento delle stanze e le osservazioni termiche in Home Assistant, con un Cube che comunica direttamente tramite MQTT sulla rete locale.

**Il riscaldamento MAX!, connesso e centralizzato in Home Assistant.**

Consulti le stanze, regoli le temperature, modifichi i programmi settimanali e verifichi lo stato dei dispositivi da un'unica interfaccia, su computer o dispositivo mobile. Il pannello segue la lingua di Home Assistant, con 65 lingue supportate.

<a id="what-you-can-do"></a>
### Cosa può fare

Oltre ai comandi quotidiani, può:

- **Seguire la richiesta di riscaldamento di ogni stanza**, in base alle temperature e alle posizioni delle valvole disponibili.
- **Controllare un'uscita di riscaldamento facoltativa**, con una simulazione per verificare le regole prima di attivare esplicitamente l'uscita salvata.
- **Osservare il comportamento termico delle stanze**: riscaldamento, raffreddamento e aumento residuo della temperatura, sulla base di misurazioni storiche. Questo apprendimento resta passivo e non controlla mai il riscaldamento.
- **Salvare e ripristinare la configurazione**, importare un backup MAX! compatibile e consultare la diagnostica del Cube.

<a id="how-it-works"></a>
### Come funziona

Il firmware installato sul Cube è basato su **a-culfw**, con gli adattamenti di questo progetto per la comunicazione MQTT diretta mantenuti in [fensoft/a-culfw](https://github.com/fensoft/a-culfw). Sostituisce il firmware eQ-3 originale del Cube: non è il firmware del produttore. L'installazione dell'integrazione Home Assistant tramite HACS non esegue da sola il flash del Cube.

Il Cube comunica direttamente con il **broker MQTT locale**. Nel percorso di controllo non ci sono servizi gateway MAX! intermedi né connessioni cloud. Eliminare quel servizio aggiuntivo mantiene i comandi locali e riduce il carico software e le connessioni da gestire. Le condizioni radio, i dispositivi in sospensione e i limiti di trasmissione determinano comunque la velocità di risposta di un termostato.

```text
Termostati, contatti e pulsanti Eco MAX!
                  ↕ radio
          Cube con firmware MQTT
                  ↕ Ethernet
             Broker MQTT locale
                  ↕
             Home Assistant
```

![Dispositivi raggruppati per stanza, con temperature, apertura valvola e stato batteria](../images/native-devices.png)

*Le schermate di questa guida mostrano il pannello attuale con dispositivi fittizi e indirizzi di esempio; il testo nelle schermate è in inglese.*

[Installare](#install-in-home-assistant) · [Collegare](#connect-your-cube) · [Comandi quotidiani](#devices) · [Programmi](#weekly-schedules) · [Impostazioni](#device-settings) · [Cube](#cube) · [Aiuto](#troubleshooting)

[Stanze](#rooms) · [Dispositivi](#devices) · [Riscaldamento](#room-heating-demand) · [Termica](#passive-thermal-profiles) · [Backup](#configuration-backups-and-manual-restoration)

<a id="before-you-start"></a>
## Prima di iniziare

Sono necessari:

- **Home Assistant 2026.11 o successivo** e HACS / Marketplace.
- L'**integrazione MQTT** di Home Assistant collegata a un broker MQTT locale come Mosquitto.
- Un MAX! Cube con il firmware MQTT complementare. Le istruzioni di aggiornamento seguenti sono destinate a **Recovery**.
- **Indirizzo IPv4 LAN**, porta e credenziali del broker.

Il Cube usa MQTT non cifrato tramite Ethernet, normalmente sulla **porta 1883**. TLS e nomi host del broker non sono supportati. Home Assistant e Cube devono usare lo stesso broker, con il rilevamento MQTT abilitato.

Se il Cube usa ancora il firmware originale, completi prima le [istruzioni di installazione / migrazione a Recovery](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#migration-and-hardware-status). Installare questa integrazione non sostituisce il firmware del Cube. È possibile installare il pannello prima che il Cube sia pronto.

<a id="before-the-first-flash-save-your-max-configuration"></a>
### Prima del primo flash: salvare la configurazione MAX

**Prima di usare J1 o effettuare cancellazioni, usi [MAX! home automation di Dmitry Kazakov](https://www.dmitry-kazakov.de/ada/max_home_automation.htm) mentre il firmware originale è ancora in funzione.**

1. Apra lo strumento sulla LAN del Cube; selezioni il Cube o aggiunga manualmente il suo IP.
2. Attenda il caricamento di stanze, dispositivi, programmi settimanali e impostazioni.
3. Scelga **Save configuration** e conservi il file **`.max`** esportato sul computer.
4. Chiuda lo strumento prima del flash. Dopo la migrazione, visualizzi l'anteprima in **Backup → Importa backup (.max)**; il ripristino rimane un'azione separata da esaminare.

Questa esportazione della configurazione non è il firmware originale né un'immagine completa della memoria flash.

<a id="install-in-home-assistant"></a>
## Installare in Home Assistant

[![Aggiungi MAX! Cube a Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=fensoft&repository=ha-max-cube&category=integration)

**MAX! Cube - Direct MQTT è incluso nel catalogo predefinito di HACS / Marketplace. Non occorre aggiungere un repository personalizzato.** HACS / Marketplace deve essere già installato in Home Assistant.

1. Apra **HACS / Marketplace** in Home Assistant e cerchi **MAX! Cube**, oppure prema il pulsante qui sopra e scelga la sua istanza di Home Assistant.
2. Apra **MAX! Cube - Direct MQTT** di **fensoft** (categoria **Integrazione**) e scarichi l'ultima versione stabile.
3. **Riavvii Home Assistant.**
4. Apra **MAX! Cube** nella barra laterale al termine dell'avvio e del rilevamento MQTT.

Se il pulsante non funziona, usi direttamente la ricerca del Marketplace. Installi l'**Integrazione**, non una risorsa della dashboard né un'applicazione/componente aggiuntivo di Home Assistant.

Se manca la voce nella barra laterale, vada in **Impostazioni → Dispositivi e servizi → Aggiungi integrazione → MAX! Cube**. Non ci sono campi da configurare: il pannello usa la connessione MQTT esistente di Home Assistant e la sessione autenticata.

Non occorre configurare YAML della dashboard, risorse JavaScript o ID di entità.

<a id="connect-your-cube"></a>
## Collegare il Cube

È già collegato tramite MQTT? I dispositivi rilevati dovrebbero apparire automaticamente. Prosegua con [Dispositivi](#devices).

Per inserire o modificare le impostazioni del broker del Cube:

1. Apra **Cube → Installa firmware**.
2. Selezioni **Solo configurazione MQTT**, poi **Continua**.
3. Il pannello cerca Cube compatibili nella sottorete locale di Home Assistant. Scelga il Cube dall'elenco; l'indirizzo MAC viene verificato prima di inviare impostazioni. Più risultati richiedono una scelta esplicita.
4. Crei un **account MQTT dedicato a questo Cube** sullo stesso broker usato da Home Assistant. Con l'app ufficiale Mosquitto broker, crei un utente non amministratore in **Impostazioni → Persone → Utenti** (abiliti la modalità avanzata nel profilo se Utenti è nascosto). Con un broker esterno, crei l'account nei relativi strumenti di amministrazione e autorizzi i topic usati dal Cube, inclusi `max/#` e `homeassistant/#`. Consulti la [documentazione dell'app Mosquitto](https://github.com/home-assistant/addons/blob/master/mosquitto/DOCS.md) per le opzioni di autenticazione.
5. Inserisca l'**indirizzo IPv4 LAN** raggiungibile del broker, la porta (normalmente **1883**) e nome utente e password dell'account dedicato. Se Mosquitto è sul computer HA, usi l'indirizzo LAN di quel computer, non `localhost` o `core-mosquitto`. Il Cube supporta MQTT TCP non cifrato, non TLS, WebSocket o nomi host del broker. L'integrazione non legge né copia le credenziali MQTT memorizzate in Home Assistant.
6. Scelga **Salva impostazioni MQTT sul Cube**, poi prosegua con **Verifica**. Attenda un nuovo rapporto MQTT dallo stesso Cube prima di concludere.

La configurazione MQTT usa **solo Ethernet** e funziona tramite Home Assistant da qualsiasi browser. Non c'è un selettore di porta seriale. L'installazione firmware via USB e i download UF2 firmati restano disponibili separatamente.

**Se la ricerca non trova nulla:** apra **Inserisci indirizzo manualmente**, inserisca IPv4 LAN e porta console del Cube (normalmente **2323**), poi scelga **Carica impostazioni**. La ricerca controlla i rapporti Cube conosciuti e fino a 256 indirizzi sulle reti IPv4 locali abilitate di HA. Non rileva dispositivi in ogni VLAN né analizza un'intera rete di grandi dimensioni.

**Prima di salvare:** inserisca le credenziali dell'account Cube anche se sostituisce solo indirizzo o porta del broker. Campi nome utente/password vuoti cancellano le credenziali precedenti; non le conservano. Caricare le impostazioni del Cube non ne recupera i valori e lascia inalterate le credenziali già inserite. Se la password dell'account Cube cambia, ripeta la configurazione con le nuove credenziali.

I Cube già collegati continuano a funzionare senza riconfigurazione. Se in precedenza ha copiato sul Cube le credenziali MQTT di Home Assistant, consigliamo di creare un account dedicato al Cube e applicarlo tramite questa procedura. Nessuna migrazione o modifica delle credenziali avviene automaticamente.

Il salvataggio conferma che il Cube ha memorizzato le impostazioni. La verifica finale conferma la sua connessione MQTT attiva. Durante ricerca e identificazione non vengono inviate impostazioni.

![Cube rilevato e configurazione MQTT manuale con account dedicato al Cube](../images/mqtt-setup.png)

<a id="rooms"></a>
## Stanze

Il pannello si apre su **Stanze**: un widget compatto per stanza, con ogni dispositivo su una singola riga cliccabile. Le intestazioni mostrano temperature/obiettivi conosciuti e domanda nativa della stanza (lo sconosciuto resta non disponibile). Prema un dispositivo per aprire i comandi e le impostazioni abituali. I dispositivi non assegnati restano raggruppati; **Dispositivi** mantiene le schede dettagliate dell'apparecchiatura.

![Widget compatti delle stanze con una riga per dispositivo](../images/native-rooms.png)

Il pannello ha sette schede: **Stanze**, **Dispositivi**, **Riscaldamento**, **Termico**, **Backup**, **Cube** e **Diagnostica**. Riscaldamento raggruppa domanda delle stanze e Decisione; Termico contiene profili passivi; Backup contiene istantanee JSON/ripristino e importazione `.max` legacy. La navigazione fissa scorre orizzontalmente sui telefoni. Cambiare scheda conserva le bozze non salvate e la posizione di scorrimento di ciascuna scheda. I vecchi collegamenti `/overview` reindirizzano a Diagnostica e `/maintenance` a Cube.

<a id="devices"></a>
## Dispositivi

**Dispositivi** mostra le schede dettagliate degli apparecchi. Le schede mostrano temperatura rilevata e obiettivo, modalità, batteria, segnale, apertura valvola ove disponibile e tempo dall'ultimo rapporto.

- Cerchi per nome, stanza, numero di serie o indirizzo radio.
- Selezioni **Richiede attenzione** per batterie scariche, dispositivi non disponibili o errori segnalati.
- Usi **Organizza stanze** per riordinarle o prema un'intestazione per comprimere la stanza. Le preferenze di disposizione sono salvate per questo browser e utente Home Assistant.
- Prema un dispositivo per aprire le schede **Dispositivo**, **Programma**, **Dispositivi collegati** e **Impostazioni**.

Il raggruppamento segue le aree di Home Assistant. Senza area assegnata, il valore MQTT conservato **Stanza** del dispositivo fornisce la stanza. Il nome di una stanza non crea collegamenti radio né appartenenza a gruppi.

<a id="change-a-temperature-or-mode"></a>
### Cambiare temperatura o modalità

Nella scheda **Dispositivo**, regoli l'obiettivo e scelga **Applica obiettivo**. Modificare il numero non invia nulla. I pulsanti modalità e preimpostazione inviano il comando quando premuti. **Eco**, **Comfort** e **Boost** dipendono dal dispositivo e dalla sua configurazione conosciuta.

Il valore riportato cambia dopo la risposta del dispositivo. I dispositivi a batteria possono impiegare tempo a ricevere un comando; eviti di ripetere un'azione solo perché il valore visualizzato non è ancora cambiato.

![Scheda Dispositivo con temperatura obiettivo, modalità, preimpostazioni e ultimo rapporto](../images/device-control.png)

**Sconosciuto** significa che un valore non è stato ancora acquisito. **Non in linea** significa che il dispositivo non è disponibile; l'ultima misura può restare visibile. Un contatto finestra chiuso è uno stato normale, non un dispositivo non disponibile.

<a id="weekly-schedules"></a>
## Programmi settimanali

Prima disattivi **Nascondi programma** in Cube, poi apra la scheda **Programma** di un termostato.

1. Selezioni un giorno o un periodo colorato, poi **Modifica programma**.
2. Imposti temperatura e ora finale. Trascini i confini o usi intervalli di cinque minuti; le temperature procedono a passi di 0,5 °C.
3. Usi **Dividi periodo** o **Elimina periodo**, fino a tredici periodi al giorno. L'ultimo termina a mezzanotte.
4. Copi un giorno nei giorni selezionati, feriali, fine settimana o tutta la settimana. Può anche esaminare una copia verso altri termostati.
5. Scelga **Salva giorni modificati** per inviare le bozze. Attenda la conferma di ciascun giorno.

Modifiche e copie restano locali fino al salvataggio. **Scarta tutte le bozze** non invia nulla. Le bozze non vengono mantenute dopo il ricaricamento del browser. Il salvataggio attende il riscontro radio e il profilo riportato corrispondente; una sola chiamata di servizio Home Assistant non è una conferma.

![Editor settimanale con sette linee temporali, una bozza locale e comandi di copia dei giorni](../images/device-schedule.png)

I giorni sconosciuti non sono mai riempiti con programmi presunti. Il Cube non può rileggere automaticamente un programma settimanale esistente da un termostato. Importi un backup supportato o crei esplicitamente il programma desiderato. I programmi conosciuti visualizzati sono l'ultima cache acquisita o riscontrata dal Cube.

Anche i comandi vacanza seguono **Nascondi programma** e appaiono qui quando esposti dal dispositivo. Gli orari devono corrispondere all'orologio locale del termostato.

<a id="partners-and-radio-groups"></a>
## Dispositivi collegati e gruppi radio

Disattivi **Nascondi impostazioni di rete** in Cube per usare **Dispositivi collegati**.

**Gruppo radio** mostra il gruppo del dispositivo selezionato e gli altri membri conosciuti. **Cambia gruppo** consente di scegliere un gruppo esistente dai suoi membri o inserire un ID personalizzato. **Esci dal gruppo** rimuove solo l'appartenenza di questo dispositivo.

Le voci distinguono **collegamenti configurati**, **comunicazioni osservate** e dispositivi conosciuti solo perché nello stesso gruppo. Condividere un gruppo non prova l'esistenza di un collegamento diretto. I collegamenti sono direzionali: aggiungere o eliminare una direzione non modifica automaticamente l'altro dispositivo.

Controlli il dispositivo indicato e il suo interlocutore prima di confermare modifiche a gruppi o collegamenti.

![Scheda dei dispositivi collegati con appartenenza a un gruppo e collegamento direzionale configurato](../images/device-partners.png)

<a id="device-settings"></a>
## Impostazioni del dispositivo

In **Impostazioni**, modifichi nome e stanza del dispositivo. Disattivi **Nascondi impostazioni avanzate** in Cube per mostrare i comandi supportati di temperatura, valvola, display e orologio.

Le impostazioni temperatura comprendono temperature Comfort/Eco, limiti, correzione della misura e comportamento a finestra aperta. I radiatori possono anche esporre Boost, decalcificazione e impostazioni valvola. I campi disponibili dipendono dal dispositivo e dalle entità rilevate.

**Esamina e invia…** mostra l'intero blocco di configurazione prima della trasmissione. I campi vuoti restano sconosciuti; compili ogni valore richiesto prima di inviare. Un'icona informativa accanto a un valore importato significa **Backup importato — non confermato via radio**; passi il puntatore o porti il fuoco sull'icona per il suggerimento. I valori riportati dal dispositivo hanno precedenza.

![Scheda Impostazioni con nome del dispositivo e configurazione temperatura e valvola](../images/device-settings.png)

I comandi di ripristino ed eliminazione seguono **Nascondi impostazioni di rete**:

- **Dimentica dispositivo** rimuove la voce dal gateway / Home Assistant; non ripristina il dispositivo fisico alle impostazioni di fabbrica.
- **Ripristino di fabbrica** cancella la configurazione del dispositivo fisico e può richiedere un nuovo abbinamento.

Entrambi richiedono conferma. I comandi amministrativi sono disponibili agli amministratori Home Assistant; restano validi i normali permessi sulle entità e le regole di accesso MQTT.

<a id="cube"></a>
## Cube

La scheda **Cube** riunisce firmware e configurazione MQTT, abbinamento, preferenze di visualizzazione e impostazioni radio avanzate (inizialmente compresse). La configurazione dei singoli dispositivi rimane nei rispettivi pannelli laterali.

![Aggiornamenti firmware del Cube e preferenze di visualizzazione](../images/native-cube.png)

<a id="add-a-device"></a>
### Aggiungere un dispositivo

Scelga **Abbina dispositivo · 60 secondi**, poi attivi la modalità di abbinamento sul termostato, contatto finestra o pulsante Eco. Attenda l'arrivo dei rapporti radio e del rilevamento MQTT.

<a id="show-the-controls-you-need"></a>
### Mostrare i comandi necessari

Alla prima installazione firmware, tutti e tre gli interruttori di occultamento sono **attivi** per impostazione predefinita:

| Preferenza | Cosa nasconde quando attiva |
| --- | --- |
| **Nascondi programma** | Profili settimanali e comandi vacanza. |
| **Nascondi impostazioni di rete** | Gruppi, collegamenti diretti, comandi di ripristino ed eliminazione. |
| **Nascondi impostazioni avanzate** | Configurazione temperatura, valvola e orologio. |

Queste preferenze sono salvate dal Cube e si applicano a tutto il pannello. Disattivare un interruttore di occultamento rivela i comandi; non cambia le impostazioni dei termostati.

<a id="restore-a-max-backup"></a>
## Ripristinare un backup `.max`

Apra **Backup → Importa backup (.max)** e scelga un'esportazione binaria supportata da [MAX! home automation](https://www.dmitry-kazakov.de/ada/max_home_automation.htm).

Per creare quel file prima di sostituire il firmware originale, segua [i passaggi di backup della configurazione sopra](#before-the-first-flash-save-your-max-configuration). È l'esportazione **Save configuration** dello strumento, non un'istantanea JSON di Home Assistant né un'immagine grezza della memoria.

L'anteprima abbina i dispositivi per identità radio esatta. Esamini dispositivi e operazioni selezionati:

| Operazione | Cosa modifica |
| --- | --- |
| **Nomi / aree** | Nomi Home Assistant e assegnazioni di stanza selezionati nell'anteprima. |
| **Memorizza valori del backup** | Conserva impostazioni e programmi supportati in MQTT retained, senza inviare comandi ai termostati. Sono ammessi record parziali. |
| **Invia al dispositivo** | Invia blocchi completi di impostazioni o giorni di programma esaminati esplicitamente e attende conferma. |
| **Recupera dispositivi mancanti** | Quando offerto con firmware compatibile, ripristina le identità selezionate nel registro del Cube. Non inventa letture né collegamenti fisici. |

Non ogni file `.max` contiene tutte le opzioni. I record dei termostati a parete possono omettere campi; modalità display, date vacanza e impostazioni orologio non sono incluse. I valori mancanti restano sconosciuti. Conservi il file originale e controlli ogni anteprima di ripristino.

Impostazioni confermate, programmi e registro dei dispositivi sono conservati nel **broker MQTT**, poi ricaricati dal Cube dopo il riavvio. Abiliti la persistenza su disco del broker ed esegua il backup dei suoi dati oltre a Home Assistant. Un file `.max` non è un backup completo del sistema in funzione.

<a id="configuration-backups-and-manual-restoration"></a>
## Backup della configurazione e ripristino manuale

Apra **Backup → Backup configurazione** per creare o scaricare un'istantanea JSON, caricarne una delle cinque salvate o importare un JSON esportato in precedenza. L'istantanea include identità conosciute dei dispositivi, nomi firmware, nomi personalizzati Home Assistant, stanze, gruppi, collegamenti configurati, impostazioni temperatura/valvola, display e programmi settimanali. Viene decodificato anche il registro firmware retained: nascondere comandi avanzati o programmi non rimuove dal backup i valori conosciuti. Sono preservati valori sconosciuti e provenienza importata/retained.

Prima del backup della configurazione Home Assistant, il meccanismo pre-backup dell'integrazione crea e salva un'istantanea aggiornata nell'archivio HA. Includa **Configurazione di Home Assistant** nel backup; un backup dei soli componenti aggiuntivi non può contenere l'archivio dell'integrazione. Si usano sistema di backup e client MQTT esistenti di HA, senza server o componente aggiuntivo di backup separato.

Per ripristinare, carichi un'istantanea, scelga **Anteprima ripristino**, esamini tutte le differenze e avvertenze, selezioni **Conferma ripristino configurazione**, poi **Ripristina configurazione**. Visualizzare l'anteprima o caricare un file non invia comandi ai dispositivi. La conferma ha breve durata ed è utilizzabile una sola volta. Le identità di Cube e dispositivi sono ricontrollate durante il lavoro; identità sconosciute e blocchi incompleti sono saltati senza inventare valori predefiniti. Il ripristino aggiunge solo configurazione conosciuta supportata; non abbina, ripristina di fabbrica o dimentica dispositivi, né elimina automaticamente altri collegamenti.

Il lavoro attende spazio nella coda radio e gli esiti dei comandi. **Riscontro ricevuto** significa accettazione del pacchetto; **Confermato dal dispositivo** richiede un valore radio esplicito corrispondente. Altri comandi simultanei possono interrompere il lavoro anziché essere scambiati per il suo esito. **Annulla operazioni rimanenti** arresta il lavoro non pubblicato; un'operazione già inviata può ancora completarsi. Comandi falliti o incerti non sono mai ritentati automaticamente. Modalità e obiettivi correnti sono acquisiti come contesto, non riprodotti come comandi di riscaldamento.

![Istantanee di configurazione salvate nella scheda Backup](../images/native-backups.png)

![Anteprima di ripristino con differenze e conferma esplicita](../images/configuration-restore-preview.png)

Ripristinare un backup HA, riavviare l'integrazione o riconnettere MQTT **non applica mai automaticamente queste istantanee JSON**. Usi la pagina backup/ripristino per un ripristino esplicito. Il normale comportamento esistente del registro retained del Cube prosegue indipendentemente.

<a id="room-heating-demand"></a>
## Domanda di riscaldamento delle stanze

**Riscaldamento → Richiesta di calore per stanza** centralizza le regole condivise dal pannello, dalle entità native HA e da Decisione. Le aree Home Assistant hanno priorità sui metadati di stanza conservati. Ogni stanza dispone anche di un sensore nativo di apertura massima delle valvole per le proprie automazioni.

Scelga la priorità automatica del termostato a parete, l'apertura delle valvole, i gradi mancanti o una combinazione dei criteri valvola e temperatura. Configuri qui valori comuni ed eccezioni per stanza; **Decisione** usa gli stessi risultati senza un secondo insieme di regole.

Per impostazione predefinita ha priorità un **termostato a parete con dati recenti in diretta**: richiesta ON a **0,2 °C sotto la temperatura impostata**, OFF al raggiungimento della stessa; la modalità OFF indica nessuna richiesta. Senza un termostato a parete utilizzabile, le valvole usano **ON al 10% / OFF al 5%**. I valori predefiniti sono **120 secondi** di stabilità per stanza e **900 secondi** di validità dei dati radio. Cambiare sorgente azzera la richiesta in attesa.

Con copertura incompleta dei radiatori, un'apertura recente alla soglia ON può dimostrare una richiesta; altrimenti il risultato resta sconosciuto, mai OFF. Gli avvisi sui radiatori mancanti restano separati dalla richiesta basata sul termostato a parete. Il sensore di apertura massima e l'apprendimento termico passivo richiedono comunque copertura completa e recente.

La tabella compatta mostra temperature misurata/obiettivo, gradi mancanti, apertura e stato. Una fiamma indica una richiesta attiva; i valori sconosciuti restano trattini, mai zero. Apra i dettagli di una riga per consultare sorgente, regola, soglie, copertura e spiegazione senza cambiare impostazioni.

![Richiesta delle stanze e uscita Decisione facoltativa in simulazione](../images/native-heating.png)

<a id="heating-decision"></a>
### Decisione di riscaldamento

**Riscaldamento → Decisione** può controllare facoltativamente un relè HA `switch` selezionato esplicitamente, oppure un aiutante `input_boolean` per un'automazione esterna. Inizia disabilitato senza destinazione. La simulazione è sempre disponibile, senza casella di abilitazione. Scelga destinazione e regole, poi **Applica**. Salvare non aziona nulla: controlli i risultati calcolati prima di premere **Attiva uscita salvata** per quella destinazione salvata. Modificare destinazione o regole riporta l'uscita in simulazione. **Sospendi controllo uscita** mette in pausa il controllo reale mantenendo la simulazione disponibile. Le modalità disabilitata e simulazione non inviano comandi al relè, nemmeno OFF implicito alla destinazione prima attiva.

**Riscaldamento → Domanda di calore della stanza** è l'unica fonte di domanda delle stanze, condivisa da pannello, entità native HA e Decisione. Configuri qui soglie comuni e deroghe per stanza; c'è una sola tabella dei risultati. Ogni stanza occupa una riga compatta ad altezza fissa, anche su telefono: temperatura misurata e obiettivo, gradi mancanti e apertura valvola rimangono visibili. Una fiamma indica domanda attiva; altrimenti la cella resta vuota. Le letture sconosciute restano trattini con icona di avvertimento, mai scambiate per OFF o zero gradi mancanti. Il pulsante dettagli apre un pannello separato di sola lettura con nome completo della stanza, fonte, criterio, copertura, soglie e spiegazione dello stato. Non inserisce mai righe aggiuntive nella tabella. I valori continuano ad aggiornarsi con i dettagli aperti. Scelga priorità automatica al termostato a parete recente (valvole come alternativa), valvole, gradi mancanti o entrambi con E/O. Anche validità e stabilità opzionale della stanza sono configurate qui, non duplicate in Decisione.

Le **regole condivise delle stanze** offrono valori comuni e deroghe indipendenti per stanza:

- Apertura massima recente delle valvole dei radiatori, con soglie ON/OFF separate.
- Gradi mancanti `max(0, obiettivo − misurata)`, con soglie ON/OFF separate. Un termostato a parete recente ha priorità. Altrimenti tutti i radiatori devono avere coppie recenti di temperatura/obiettivo; viene usato il massimo deficit individuale (non una media che nasconda un radiatore freddo). La fonte è indipendente dall'apprendimento passivo.
- Combini i criteri con E oppure O per ottenere la domanda autorevole della stanza.

**Decisione** aggrega soltanto quei risultati condivisi e gestisce l'uscita selezionata:

- Richieda una qualsiasi stanza, almeno N stanze o tutte le selezionate. Nessuna selezione significa tutte le stanze attuali. Le escluse mantengono le proprie entità di domanda HA.
- In alternativa o in aggiunta, usi la somma dei deficit positivi condivisi: predefiniti ON ≥1,2 °C cumulativi, OFF ≤0,3 °C cumulativi. Le stanze calde non compensano mai quelle fredde. È un indice, non una temperatura media né potenza di riscaldamento. Combini regola delle stanze e regola della somma con E oppure O.

Tra soglie ON/OFF, ogni criterio mantiene l'ultimo risultato conosciuto. Senza cronologia valida resta sconosciuto. La **Stabilità domanda stanza** facoltativa filtra ogni risultato condiviso, mantenendo accordo tra pannello ed entità native. La stabilità ON/OFF globale di Decisione filtra l'aggregato finale (utile anche per la somma), indipendentemente dalle durate minime ON/OFF del relè. I valori globali predefiniti sono 120 secondi per direzione e 180 secondi minimi ON/OFF. Stabilità globale e durata minima si sovrappongono; entrambe devono essere trascorse. Adatti i valori ai requisiti del produttore dell'apparecchiatura.

**Incerto significa OFF.** Dati sconosciuti o obsoleti, nessuna stanza selezionata rimasta o Cube non disponibile richiedono OFF immediatamente, ignorando stabilità OFF e durata minima ON. I dati noti possono ancora dimostrare il risultato configurato: copertura valvole parziale può provare ON sopra soglia, mai OFF; una somma incompleta dei deficit può provare ON se il subtotale conosciuto raggiunge già la soglia ON, mai OFF. Una destinazione non disponibile è mostrata come **Arresto richiesto, non confermato**, mai OFF. L'integrazione non può fermare fisicamente un relè irraggiungibile. Al ritorno dei dati si applicano nuovamente stabilità ON e minimo OFF normali.

Le impostazioni sopravvivono ai riavvii, ma dati in diretta, isteresi e timer no. Servono nuovi dati recenti prima di ON; un'uscita attiva richiede OFF durante l'attesa. La migrazione rimuove il precedente doppio calcolo. Le regole personalizzate di Decisione salvate diventano condivise, con stabilizzazione stanza zero e i timer globali esistenti. Altrimenti si conservano le precedenti soglie native con priorità parete e stabilizzazione stanza, senza ritardi globali aggiuntivi come prima. Su una nuova installazione, i valori automatici condivisi sono valvola 10/5 %, differenza temperatura 0,2/0 °C e stabilità stanza 120 s. Un'uscita prima attiva passa in simulazione durante l'unificazione e richiede riattivazione esplicita; non viene inviato alcun comando alla vecchia destinazione. I riavvii successivi mantengono la modalità salvata, non stati attivi memorizzati. Modificare regole condivise mette in pausa anche l'uscita attiva. Le identità delle entità di stanza esistenti rimangono stabili; i loro stati corrispondono ora alle regole condivise. L'apprendimento termico passivo non cambia.

<a id="passive-thermal-profiles"></a>
## Profili termici passivi

**Termico → Profili termici → Impostazioni termiche** abilita l'apprendimento facoltativo di sola lettura. Selezioni una fonte di attività del riscaldamento:

- **Stato interruttore:** un'entità `switch` esistente, letta come acceso/spento. Indica lo stato del relè, non necessariamente il funzionamento del bruciatore.
- **Stato o attributo:** lo stato o un attributo facoltativo di un'entità, con valori attivi e inattivi espliciti. Valori non corrispondenti/non disponibili restano sconosciuti.
- **Stima dalla temperatura di ritorno:** un sensore comune dell'acqua di ritorno con soglie ON/OFF e ritardo configurabili. È sempre etichettata come stimata: acqua di ritorno calda non prova circolazione né funzionamento della caldaia. Non esiste passaggio automatico da un'altra fonte a questa modalità.

I sensori di ritorno e temperatura esterna sono contesto opzionale in ogni modalità. Per l'esterno è possibile scegliere anche un'entità `weather` Home Assistant: vengono usati gli attributi correnti `temperature` e `temperature_unit` (non le previsioni), con gli stessi controlli di validità e disponibilità dei sensori. Se necessario scelga un sensore di temperatura per stanza. Altrimenti le misure recenti dei termostati a parete MAX hanno priorità sulle mediane dei radiatori. Se un termostato a parete conosciuto non è disponibile, la stanza resta sconosciuta invece di passare ai radiatori. Solo le stanze senza termostato a parete conosciuto usano la mediana dei radiatori. Gli obiettivi non sono mai usati come temperatura della stanza. Le unità dei sensori sono convertite in °C.

I profili mostrano velocità osservate di riscaldamento/raffreddamento (°C/h), ritardo di reazione (minuti), aumento residuo dopo la chiusura (°C), conteggi delle osservazioni e confidenza. Sono risposte empiriche, non capacità termica fisica, potenza o classi di isolamento. Le schede compatte mostrano riscaldamento e raffreddamento come variazioni di temperatura con segno in un'ora, con conteggio, supporto e ambito storico di ogni metrica. Risultati mancanti restano trattini, non zero, con un solo avviso di apprendimento per stanza priva di osservazioni completate. Reazione e aumento residuo restano in **Visualizza dettagli**. **Dettagli avanzati** contiene soltanto un bilancio delle osservazioni, influenze osservate e limiti dei dati; non elenca più ogni combinazione come scheda storica. Un blocco condiviso dei dati di rete è mostrato una sola volta sopra le schede, indicando stanze con copertura radiatori incompleta e collegando a Dispositivi. I riepiloghi storici restano disponibili con raccolta sospesa o bloccata, senza affermare che siano dati recenti.

Ogni metrica usa almeno tre **osservazioni storiche simili**, quando disponibili: stessa topologia/totali dei radiatori e numero di aperti nella stanza; fascia di differenza interno–esterno entro 5 °C, apertura stanza entro 25 punti percentuali, numero di altri radiatori aperti entro uno, somma delle altre aperture entro 100 punti e fascia di ritorno entro 10 °C. Sono condizioni storiche vicine, non previsioni attuali. Senza osservazioni sufficienti la scheda mostra esplicitamente **Cronologia globale — condizioni diverse**. Contesto attuale obsoleto/mancante non può stabilire somiglianza. Il calcolo usa osservazioni completate grezze, non una media di medie dei casi. Ogni metrica ha mediana, conteggio e intervallo centrale osservato propri (quartili interpolati, o estremi con meno di quattro osservazioni). Il supporto è basso sotto tre, medio sotto dieci e alto da dieci osservazioni; non è prova statistica né intervallo di previsione. Le vecchie osservazioni senza condizioni restano ammesse nella cronologia globale, mai con contesto meteorologico o di rete inventato. Questi profili rimangono strettamente passivi: non prevedono temperature né controllano il riscaldamento.

Il sistema ha una sola fonte condivisa di attività del riscaldamento. I profili comparabili richiedono anche posizioni recenti in diretta di ogni radiatore noto, inclusi quelli fuori stanza. Distinguono numero di radiatori aperti della stanza e fascia di apertura media (25 punti percentuali), numero di aperti altrove e fascia di apertura totale (100 punti), e, se disponibile, fascia della temperatura comune di ritorno (10 °C). Un'impronta della topologia evita di mescolare diverse assegnazioni radiatore/stanza. Aperto significa posizione riportata superiore a zero; queste percentuali sono posizioni delle valvole, **non portate né quote di potenza**. Il Cube vede solo i radiatori MAX noti: circuiti manuali/non abbinati, cambi della pompa e bilanciamento idraulico non sono misurati. Il modello apprende risposte osservate in condizioni comparabili; non calcola portata fisica né watt.

Il riepilogo avanzato delle influenze confronta il riscaldamento con apertura della stanza, altri radiatori aperti e temperatura di ritorno, e il raffreddamento con la differenza interno–esterno. Abbina le altre fasce di condizioni registrate, topologia e temperatura interna, richiede tre osservazioni per livello in almeno due gruppi abbinati disgiunti e riporta solo cambiamenti di almeno 0,05 °C/h con concordanza direzionale di almeno il 75 %. Contesto di ritorno mancante, intervalli di temperatura ampi o confronti contraddittori non stabiliscono tendenze. Sono mostrati conteggi e livelli confrontati; le influenze senza supporto sono raggruppate come indeterminate. Sono associazioni, non effetti causali: variazioni non misurate di mandata, pompa, meteo, occupazione o altro possono confonderle. La rendicontazione non elimina né modifica osservazioni. Dati valvola mancanti/obsoleti/solo retained, o un sensore di ritorno configurato senza lettura recente, bloccano nuovo apprendimento invece di inventare prove. Intervalli stabili validi possono terminare al cambiamento del contesto di rete; il cambiamento stesso non inventa una transizione di riscaldamento, ritardo di reazione o nuova misura. L'archivio limitato di schema 3 accetta cronologie schema 1/2 senza aggiungere contesto inventato.

L'acqua di ritorno rimane opzionale. Può distinguere una rete fredda da una già calda e separare regimi osservati, ma non rivela la temperatura di mandata: cambiare l'impostazione di mandata della caldaia può ancora confondere i risultati. Né il solo ritorno né le somme di apertura misurano circolazione, potenza del bruciatore o della stanza. Per calcolare lo scambio termico lato acqua servirebbero un sensore di mandata e una misura reale di portata; qui non sono dedotti.

Contribuiscono solo segmenti completati con sufficienti misure distinte; temperature MQTT ripetute dalla cache non creano nuove osservazioni indipendenti. Il firmware con marcatori RF specifici della temperatura permette di contare temperature uguali ripetute come misure distinte: un segmento stabile completato può riportare **0 °C/h**. Il ritardo di reazione resta sconosciuto senza aumento osservato. Firmware meno recenti mantengono il campionamento conservativo basato sui cambiamenti di valore; pubblicazioni MQTT ripetute da sole non rinnovano mai la validità della misura. Grandi cambiamenti di ritorno/esterno interrompono il segmento; i profili non dichiarano normalizzazione meteorologica. Finestre, letture obsolete/mancanti, copertura radiatori incompleta e attività sconosciuta interrompono l'apprendimento. I contatti mancanti non sono presunti chiusi. Stanze senza contatti configurati non possono rilevare una finestra aperta.

L'apprendimento è disabilitato per impostazione predefinita e non seleziona entità automaticamente. Impostazioni salvate e riepiloghi limitati sopravvivono ai riavvii, ma le osservazioni attive non riprendono mai dopo un riavvio o una lacuna nei dati. La pausa conserva i risultati; cambiare fonti, soglie o assegnazioni dei sensori cancella i profili appresi per non mescolare dati incompatibili. Questa funzione non cambia mai uscita di Decisione, stato caldaia, comandi valvola, obiettivi o programmi. Non abilita né implementa controllo predittivo.

![Profili termici passivi con osservazioni storiche e relativi conteggi](../images/native-thermal.png)

<a id="firmware-updates"></a>
## Aggiornamenti firmware

Queste istruzioni si applicano a un Cube che usa già **Recovery**.

Apra **Cube → Installa firmware → Aggiorna firmware installato**, poi prema **Esamina aggiornamento**. Esamini versione installata e destinazione e note di rilascio GitHub, poi scelga **Installa aggiornamento** o **Reinstalla firmware**. Home Assistant controlla GitHub, rileva la modalità **Normal / No credit** esistente del Cube, scarica e autentica il firmware corrispondente, lo installa tramite **Ethernet** e verifica il Cube riavviato. Non ci sono selezione modalità, selettore file o copia su unità USB. Impostazioni MQTT e abbinamenti sono conservati; la stessa azione reinstalla la versione corrente se il Cube è già aggiornato.

Home Assistant controlla i rilasci ufficiali all'avvio e ogni sei ore. Apra **Impostazioni → Sistema → Aggiornamenti**, oppure **Cube → Aggiornamenti firmware Recovery**.

- **Controlla aggiornamenti firmware** richiede un nuovo controllo quando non sono offerti aggiornamenti.
- **Installa aggiornamento in Home Assistant** apre la finestra nativa. Scelga lì **Installa** per scaricare, autenticare e caricare il firmware firmato via Ethernet.
- **Scarica UF2 firmato per USB** scarica il pacchetto corrispondente alla modalità Normal / No credit riportata dal Cube. Entri nell'unità USB Recovery tramite il pulsante inferiore, poi vi copi l'UF2 firmato.

L'aggiornamento conserva modalità credito, impostazioni e abbinamenti esistenti. Una modalità credito sconosciuta blocca l'installazione. Mantenga alimentazione ed Ethernet collegati e verifichi la versione riportata dal Cube riavviato. Un download o un caricamento completato da solo non viene dichiarato installazione riuscita.

Se il Cube è già in **recupero Ethernet**, lo stesso assistente lo rileva e riprende il caricamento senza `B01` o USB. Il Cube deve essere già conosciuto a Home Assistant: HA conserva indirizzo, versione di origine e modalità Normal / No credit dall'ultimo rapporto MQTT, disponibili anche dopo un riavvio HA. Nel contesto di recupero non sono memorizzate credenziali MQTT. La revisione identifica i valori come ultimi conosciuti. Poiché l'endpoint attuale di recupero non espone un'identità del dispositivo, HA verifica anche il MAC del Cube nella propria tabella locale dei vicini IPv4 dopo la connessione. Ciò richiede HA e Cube sulla stessa LAN; MAC sconosciuto o diverso blocca il caricamento. Una connessione instradata senza visibilità MAC locale non può usare questa scorciatoia.

Usi pacchetti **UF2** firmati con Recovery; non copi applicazioni `.bin` grezze sulla sua unità. Consulti le [istruzioni di aggiornamento e recupero firmware](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#normal-remote-and-usb-updates-after-migration).

Il firmware proviene dai [rilasci ufficiali a-culfw su GitHub](https://github.com/fensoft/a-culfw/releases). Serve Internet per controllare e scaricare i rilasci; il riscaldamento quotidiano resta su MQTT locale. Aggiornare il codice Python dell'integrazione HACS richiede un **riavvio di Home Assistant**.

<a id="diagnostics"></a>
## Diagnostica

Diagnostica riunisce panoramica di sistema e dettagli per la risoluzione dei problemi: dispositivi noti e connessi, copertura batteria, coda radio, orologio, tempo di attività e stato MQTT. I valori mancanti restano sconosciuti; la telemetria obsoleta è etichettata come ultimo rapporto.

La sezione orologio mostra fonte di sincronizzazione e tempo dall'ultima sincronizzazione quando supportati dal firmware. HA invia UTC sulla connessione MQTT esistente all'avvio e alla riconnessione/riavvio del Cube, con limitazione di frequenza; NTP del firmware resta come alternativa. Non viene avviato alcun server locale NTP o HTTP per l'ora.

Gli amministratori possono consultare **Coda comandi** e **Registro comandi**. Le righe mostrano destinazione, sequenza, età, tentativi e motivo di attesa. La cronologia è limitata a 200 voci e distingue richiesto, in coda/in attesa, inviato, riscontrato, confermato e fallito. Non vengono registrati payload MQTT arbitrari né credenziali del broker. Gli stati retained dei comandi all'avvio non sono presentati come nuove richieste. Nuovi obiettivi non inviati possono sostituire quelli in attesa per lo stesso dispositivo; comandi in corso e ordine delle altre voci sono preservati.

Dettagli della coda, fonte orologio e metadati di conferma richiedono firmware compatibile. Con firmware meno recente, i dettagli mancanti restano sconosciuti; i conteggi generali disponibili e i comandi esistenti dei dispositivi continuano a funzionare.

Diagnostica separa lo stato attuale di connessione, identità, orologio e coda dai contatori di attività e dettagli tecnici. Espanda una sezione per firmware, rete, orologio, cronologia o informazioni dei singoli dispositivi.

Disconnessioni ed errori storici contano eventi dall'avvio; un totale non nullo non significa da solo che il Cube stia attualmente funzionando male.

![Diagnostica con stato attuale, contatori di attività e rapporti tecnici espandibili](../images/native-diagnostics.png)

Per assistenza, scelga **Scarica diagnostica (JSON)**. Crea un rapporto locale con alias dei dispositivi e omette credenziali, indirizzi di rete/radio, numeri di serie, nomi dei dispositivi e pacchetti grezzi. La pagina a schermo può mostrare tali dettagli: usi il rapporto anonimizzato quando condivide un problema.

<a id="troubleshooting"></a>
## Risoluzione dei problemi

| Problema | Cosa controllare |
| --- | --- |
| Manca la voce laterale | Attenda avvio e rilevamento MQTT di Home Assistant, poi provi **Aggiungi integrazione → MAX! Cube**. Controlli i log HA se la configurazione fallisce. |
| Il pannello si apre ma non appare un Cube | Verifichi che integrazione MQTT HA e Cube usino lo stesso broker. Controlli Ethernet e impostazioni broker salvate del Cube. |
| Mancano dispositivi | Lasci trasmettere i dispositivi a batteria. Controlli abbinamento, rilevamento MQTT ed eventuali filtri di ammissione radio attivi. |
| Un'impostazione o un numero di serie è vuoto | Il Cube non l'ha ancora acquisito o il backup non lo contiene. I valori sconosciuti non sono indovinati. |
| Mancano programmi o comandi avanzati | Disattivi il relativo interruttore di occultamento in Cube, usi un account amministratore e controlli che le entità MQTT siano abilitate. |
| I comandi restano in coda | Dispositivi a batteria e limiti di trasmissione possono ritardare la consegna. Controlli coda e ultimo rapporto prima di ritentare. |
| Un dispositivo mostra Errore radio | Esamini ultimo rapporto, batteria, segnale e stato del comando. Usi Diagnostica per distinguere un avviso del dispositivo da problemi Cube o MQTT. |
| Stato batteria Sconosciuto | Non è arrivato un rapporto batteria utilizzabile; sconosciuto non significa batteria sana. |
| La ricerca non trova Cube | Usi l'indirizzo manuale per altra sottorete, rete container o porta console personalizzata. Verifichi che HA raggiunga il Cube. |
| Aggiornamento firmware non confermato | Controlli alimentazione, accesso LAN e versione riportata dopo il riavvio prima di ritentare. |
| Non appare la nuova versione dell'integrazione | Riavvii Home Assistant dopo modifiche Python, poi riapra il pannello. |

Quando apre una [segnalazione](https://github.com/fensoft/ha-max-cube/issues), descriva azione, risultato atteso e ora approssimativa e alleghi il JSON di diagnostica anonimizzato. Mantenga private credenziali ed esportazioni `.max` personali.

<a id="on-your-phone"></a>
## Sul telefono

Lo stesso pannello si adatta a uno schermo stretto, con schede delle stanze e schede dei dispositivi disponibili dalla barra laterale.

![Vista Dispositivi MAX! Cube sullo schermo stretto di un telefono](../images/native-mobile.png)

![Vista compatta delle stanze sul telefono](../images/native-rooms-mobile.png)

![Richiesta delle stanze e simulazione di Decisione sul telefono](../images/native-heating-mobile.png)

---

[Dettagli avanzati di importazione e programmi](../../frontend/README.md) · [Guida a compilazione e test per sviluppatori](../../HACS.md) · [Note sui test di stabilità](../TESTING.md) · [Sorgenti firmware](https://github.com/fensoft/a-culfw) · [Licenza](../../LICENSE)
