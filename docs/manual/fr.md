# MAX! Cube - Direct MQTT

[English](../../README.md) | [Français](fr.md) | [Español](es.md) | [Italiano](it.md) | [Deutsch](de.md)

<a id="who-am-i"></a>
## Qui suis-je ?

J'utilise le chauffage MAX! depuis 14 ans. Tout a commencé par une application Node.js que j'avais développée pour relier le Cube à [Jeedom](https://web.archive.org/web/20210304160344/https://forum.jeedom.com/viewtopic.php?f=133&t=11227). J'ai ensuite fait évoluer mon installation vers [Node-RED, avec MQTT et la découverte automatique dans Home Assistant](https://community.home-assistant.io/t/eq-3-max-integration/628530/52?u=fensoft), avant d'utiliser **a-culfw** pendant plusieurs années.

<a id="the-project"></a>
## Le projet

**MAX! Cube - Direct MQTT** s'inscrit dans la continuité de ce parcours : réunir les commandes du quotidien, la demande de chauffage des pièces et les observations thermiques dans Home Assistant, avec un Cube qui communique directement en MQTT sur le réseau local.

**Votre chauffage MAX!, connecté et centralisé dans Home Assistant.**

Retrouvez vos pièces, ajustez les températures, modifiez les programmes hebdomadaires et consultez l'état des appareils depuis une même interface, sur ordinateur comme sur mobile. Le panneau suit la langue de Home Assistant, avec 65 langues prises en charge.

<a id="what-you-can-do"></a>
### Ce que vous pouvez faire

Au-delà des commandes quotidiennes, vous pouvez :

- **Suivre la demande de chauffage de chaque pièce**, à partir des températures et des ouvertures de vannes disponibles.
- **Piloter une sortie de chauffage en option**, avec une simulation pour vérifier vos règles avant toute activation explicite de la sortie enregistrée.
- **Observer le comportement thermique des pièces** : réchauffement, refroidissement et hausse résiduelle de température, à partir de mesures historiques. Cet apprentissage reste passif et ne commande jamais le chauffage.
- **Sauvegarder et restaurer votre configuration**, importer une sauvegarde MAX! compatible et consulter les diagnostics du Cube.

<a id="how-it-works"></a>
### Comment ça fonctionne

Le micrologiciel flashé sur le Cube est basé sur **a-culfw**, avec les adaptations de ce projet pour la communication MQTT directe, maintenues dans [fensoft/a-culfw](https://github.com/fensoft/a-culfw). Il remplace le micrologiciel eQ-3 d'origine du Cube : ce n'est pas le firmware du fabricant. L'installation de l'intégration Home Assistant via HACS ne flashe pas elle-même le Cube.

Le Cube communique directement avec votre **courtier MQTT local**. Aucun service de passerelle MAX! intermédiaire ni connexion au cloud ne se trouve dans le chemin de commande. Supprimer ce service supplémentaire conserve les commandes en local et réduit la charge logicielle et les connexions à entretenir. Les conditions radio, les appareils en veille et les limites de transmission déterminent toujours le délai de réponse d'un thermostat.

```text
Thermostats, contacts et boutons Eco MAX!
                  ↕ radio
       Cube avec micrologiciel MQTT
                  ↕ Ethernet
           Courtier MQTT local
                  ↕
             Home Assistant
```

![Appareils regroupés par pièce, avec températures, ouverture des vannes et état des piles](../images/native-devices.png)

*Les captures de ce guide présentent le panneau actuel en anglais, avec des appareils fictifs et des adresses d'exemple.*

[Installer](#install-in-home-assistant) · [Connecter](#connect-your-cube) · [Commandes quotidiennes](#devices) · [Programmes](#weekly-schedules) · [Paramètres](#device-settings) · [Cube](#cube) · [Aide](#troubleshooting)

[Pièces](#rooms) · [Appareils](#devices) · [Chauffage](#room-heating-demand) · [Thermique](#passive-thermal-profiles) · [Sauvegardes](#configuration-backups-and-manual-restoration)

<a id="before-you-start"></a>
## Avant de commencer

Vous avez besoin de :

- **Home Assistant 2026.11 ou ultérieur** et HACS / Marketplace.
- L'**intégration MQTT** de Home Assistant, connectée à un courtier MQTT local tel que Mosquitto.
- Un MAX! Cube exécutant le micrologiciel MQTT compagnon. Les instructions de mise à jour ci-dessous concernent **Recovery**.
- L'**adresse IPv4 du réseau local**, le port et les identifiants de votre courtier.

Le Cube utilise MQTT non chiffré sur Ethernet, normalement sur le **port 1883**. TLS et les noms d'hôte de courtier ne sont pas pris en charge. Home Assistant et le Cube doivent utiliser le même courtier, avec la découverte MQTT activée.

Si votre Cube utilise encore son micrologiciel d'origine, suivez d'abord les [instructions d'installation / migration vers Recovery](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#migration-and-hardware-status). L'installation de cette intégration ne remplace pas elle-même le micrologiciel du Cube. Vous pouvez installer le panneau avant que le Cube soit prêt.

<a id="before-the-first-flash-save-your-max-configuration"></a>
### Avant le premier flash : sauvegardez votre configuration MAX!

**Avant J1 ou tout effacement, utilisez [MAX! home automation de Dmitry Kazakov](https://www.dmitry-kazakov.de/ada/max_home_automation.htm) tant que le micrologiciel d'origine fonctionne.**

1. Ouvrez l'outil sur le réseau local du Cube ; sélectionnez votre Cube ou ajoutez son IP manuellement.
2. Attendez le chargement des pièces, appareils, programmes hebdomadaires et paramètres.
3. Choisissez **Save configuration** et conservez le fichier **`.max`** exporté sur votre ordinateur.
4. Fermez l'outil avant le flash. Après la migration, prévisualisez le fichier dans **Sauvegardes → Importer une sauvegarde (.max)** ; la restauration reste une action séparée à examiner.

Cet export de configuration n'est ni le micrologiciel d'origine ni une copie complète de la mémoire flash.

<a id="install-in-home-assistant"></a>
## Installer dans Home Assistant

[![Ajouter MAX! Cube à Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=fensoft&repository=ha-max-cube&category=integration)

**MAX! Cube - Direct MQTT figure dans le catalogue par défaut de HACS / Marketplace. Aucun dépôt personnalisé n'est nécessaire.** HACS / Marketplace doit déjà être installé dans Home Assistant.

1. Ouvrez **HACS / Marketplace** dans Home Assistant et recherchez **MAX! Cube**, ou cliquez sur le bouton ci-dessus et choisissez votre instance Home Assistant.
2. Ouvrez **MAX! Cube - Direct MQTT** de **fensoft** (catégorie **Intégration**), puis téléchargez la dernière version stable.
3. **Redémarrez Home Assistant.**
4. Ouvrez **MAX! Cube** dans la barre latérale après le démarrage et la découverte MQTT.

Si le bouton ne fonctionne pas, utilisez directement la recherche du Marketplace. Installez l'**Intégration**, et non une ressource de tableau de bord ou une application/un module complémentaire Home Assistant.

Si l'entrée manque dans la barre latérale, ouvrez **Paramètres → Appareils et services → Ajouter une intégration → MAX! Cube**. Aucun champ de configuration n'est nécessaire : le panneau utilise la connexion MQTT existante de Home Assistant et votre session connectée.

Aucun YAML de tableau de bord, ressource JavaScript ou identifiant d'entité n'est à configurer.

<a id="connect-your-cube"></a>
## Connecter votre Cube

Déjà connecté par MQTT ? Les appareils découverts doivent apparaître automatiquement. Passez à [Appareils](#devices).

Pour saisir ou modifier les paramètres du courtier du Cube :

1. Ouvrez **Cube → Installer le firmware**.
2. Sélectionnez **Configuration MQTT uniquement**, puis **Continuer**.
3. Le panneau recherche des Cubes compatibles sur le sous-réseau local de Home Assistant. Choisissez le Cube dans la liste ; son adresse MAC est vérifiée avant l'envoi des paramètres. Plusieurs résultats imposent un choix explicite.
4. Créez un **compte MQTT dédié à ce Cube** sur le courtier utilisé par Home Assistant. Pour l'application officielle Mosquitto broker, créez un utilisateur non administrateur dans **Paramètres → Personnes → Utilisateurs** (activez le mode avancé dans votre profil si Utilisateurs est masqué). Pour un courtier externe, créez le compte avec ses outils d'administration et autorisez les sujets utilisés par le Cube, notamment `max/#` et `homeassistant/#`. Consultez les options d'authentification dans la [documentation de l'application Mosquitto](https://github.com/home-assistant/addons/blob/master/mosquitto/DOCS.md).
5. Saisissez l'**adresse IPv4 locale** accessible du courtier, son port (normalement **1883**), ainsi que le nom d'utilisateur et le mot de passe du compte dédié. Si Mosquitto tourne sur la machine HA, utilisez l'adresse réseau locale de cette machine, pas `localhost` ni `core-mosquitto`. Le Cube prend en charge MQTT TCP non chiffré, pas TLS, WebSockets ou les noms d'hôte de courtier. L'intégration ne lit ni ne copie les identifiants MQTT enregistrés dans Home Assistant.
6. Choisissez **Enregistrer les paramètres MQTT sur le Cube**, puis **Vérifier**. Attendez un nouveau rapport MQTT provenant du même Cube avant de terminer.

La configuration MQTT utilise **uniquement Ethernet** et fonctionne via Home Assistant depuis n'importe quel navigateur. Aucun sélecteur de port série n'apparaît. L'installation du micrologiciel par USB et le téléchargement d'UF2 signés restent disponibles séparément.

**Si la découverte ne trouve rien :** ouvrez **Saisir l'adresse manuellement**, entrez l'adresse IPv4 locale du Cube et le port console (normalement **2323**), puis choisissez **Charger les paramètres**. La recherche vérifie les rapports de Cube connus et jusqu'à 256 adresses sur les réseaux IPv4 locaux activés dans HA. Elle ne découvre pas tous les VLAN et ne balaie pas intégralement un grand réseau.

**Avant d'enregistrer :** saisissez les identifiants du compte Cube, même si vous ne remplacez que l'adresse ou le port du courtier. Des champs nom d'utilisateur / mot de passe vides effacent les identifiants précédents ; ils ne les conservent pas. Charger les paramètres du Cube ne permet pas de retrouver leurs valeurs et ne modifie pas les identifiants déjà saisis. Si le mot de passe du compte Cube change, recommencez avec ses nouveaux identifiants.

Les Cubes déjà connectés continuent à fonctionner sans reconfiguration. Si vous aviez copié les identifiants MQTT de Home Assistant sur un Cube, nous recommandons de créer un compte dédié et de l'appliquer avec cet assistant. Aucune migration ni modification d'identifiants n'est automatique.

L'enregistrement confirme que le Cube a stocké les paramètres. La vérification finale confirme sa connexion MQTT réelle. Aucun paramètre n'est envoyé pendant la découverte ou l'identification.

![Cube découvert et configuration MQTT manuelle pour un compte Cube dédié](../images/mqtt-setup.png)

<a id="rooms"></a>
## Pièces

Le panneau s'ouvre sur **Pièces** : un widget compact par pièce et une ligne cliquable par appareil. L'en-tête indique les températures/consignes connues et la demande native de la pièce (une demande inconnue reste indisponible). Cliquez sur un appareil pour ouvrir ses commandes et paramètres habituels. Les appareils non affectés restent regroupés ; **Appareils** conserve les cartes détaillées.

![Widgets compacts des pièces avec une ligne par appareil](../images/native-rooms.png)

Le panneau comporte sept onglets : **Pièces**, **Appareils**, **Chauffage**, **Thermique**, **Sauvegardes**, **Cube** et **Diagnostics**. Chauffage regroupe la demande des pièces et Décision ; Thermique contient les profils passifs ; Sauvegardes contient les instantanés JSON, leur restauration et l'import historique `.max`. La navigation fixe défile horizontalement sur mobile. Les changements d'onglet conservent les brouillons non enregistrés et la position de défilement propre à chaque onglet. Les anciens liens `/overview` redirigent vers Diagnostics ; `/maintenance` vers Cube.

<a id="devices"></a>
## Appareils

**Appareils** présente les cartes détaillées des équipements. Les cartes indiquent température mesurée et consigne, mode, état de la pile, signal, ouverture de vanne si disponible et temps écoulé depuis le dernier rapport.

- Recherchez par nom, pièce, numéro de série ou adresse radio.
- Sélectionnez **Nécessite une attention** pour les piles faibles, appareils indisponibles ou erreurs signalées.
- Utilisez **Organiser les pièces** pour réordonner les pièces, ou cliquez sur un titre pour la replier. Les préférences de présentation sont enregistrées pour ce navigateur et cet utilisateur Home Assistant.
- Cliquez sur un appareil pour ouvrir ses onglets **Appareil**, **Planification**, **Partenaires** et **Paramètres**.

Le regroupement suit les zones Home Assistant. Sans zone attribuée, la valeur **Pièce** MQTT conservée de l'appareil fournit sa pièce. Un nom de pièce ne crée ni lien radio ni appartenance à un groupe.

<a id="change-a-temperature-or-mode"></a>
### Modifier une température ou un mode

Dans l'onglet **Appareil**, ajustez la consigne et choisissez **Appliquer la cible**. Modifier le nombre seul n'envoie rien. Les boutons de mode et de préréglage envoient leur commande au clic. **Eco**, **Confort** et **Boost** dépendent de l'appareil et de sa configuration connue.

La valeur rapportée change après la réponse de l'appareil. Un appareil sur pile peut mettre du temps à recevoir une commande ; évitez de répéter une action uniquement parce que la valeur affichée n'a pas encore changé.

![Onglet Appareil avec consigne, modes, préréglages et dernières informations rapportées](../images/device-control.png)

**Inconnu** signifie qu'une valeur n'a pas encore été apprise. **Hors ligne** signifie que l'appareil est indisponible ; sa dernière mesure peut rester visible. Un contact de fenêtre fermé est un état normal, pas un appareil indisponible.

<a id="weekly-schedules"></a>
## Programmes hebdomadaires

Désactivez d'abord **Masquer le planning** dans Cube, puis ouvrez l'onglet **Planification** d'un thermostat.

1. Sélectionnez un jour ou une période colorée, puis **Modifier l’horaire**.
2. Réglez sa température et son heure de fin. Déplacez les limites ou utilisez des pas de cinq minutes ; les températures suivent des pas de 0,5 °C.
3. Utilisez **Diviser la période** ou **Supprimer la période**, jusqu'à treize périodes par jour. La dernière période se termine à minuit.
4. Copiez un jour vers les jours sélectionnés, les jours de semaine, le week-end ou toute la semaine. Vous pouvez aussi examiner une copie vers d'autres thermostats.
5. Choisissez **Enregistrer les jours modifiés** pour envoyer les brouillons. Attendez la confirmation de chaque jour.

Les modifications et copies restent locales jusqu'à l'enregistrement. **Supprimer tous les brouillons** n'envoie rien. Les brouillons ne survivent pas au rechargement du navigateur. L'enregistrement attend l'accusé de réception radio et le profil rapporté correspondant ; un appel de service Home Assistant seul ne constitue pas une confirmation.

![Éditeur hebdomadaire avec sept frises, un brouillon local et les commandes de copie](../images/device-schedule.png)

Les jours inconnus ne reçoivent jamais de programme supposé. Le Cube ne peut pas relire automatiquement un programme hebdomadaire existant dans un thermostat. Importez une sauvegarde compatible ou créez explicitement le programme voulu. Les programmes connus affichés sont le dernier cache appris ou acquitté par le Cube.

Les commandes Vacances suivent aussi **Masquer le planning** et apparaissent ici si l'appareil les expose. Les heures du programme doivent correspondre à l'horloge locale du thermostat.

<a id="partners-and-radio-groups"></a>
## Partenaires et groupes radio

Désactivez **Masquer les paramètres réseau** dans Cube pour utiliser **Partenaires**.

**Groupe radio** montre le groupe de l'appareil sélectionné et ses autres membres connus. **Changer de groupe** permet de choisir un groupe existant d'après ses membres ou de saisir un identifiant personnalisé. **Quitter le groupe** retire uniquement l'appartenance de cet appareil.

Les partenaires distinguent **liens configurés**, **communications observées** et correspondants connus seulement par un groupe partagé. Partager un groupe ne prouve pas l'existence d'un lien direct. Les liens sont directionnels : ajouter ou retirer une direction ne modifie pas automatiquement l'autre appareil.

Vérifiez l'appareil et le partenaire nommés avant de confirmer un changement de groupe ou de lien.

![Onglet Partenaires avec appartenance au groupe et partenaire directionnel configuré](../images/device-partners.png)

<a id="device-settings"></a>
## Paramètres des appareils

Dans **Paramètres**, modifiez le nom et la pièce de l'appareil. Désactivez **Masquer les paramètres avancés** dans Cube pour afficher les réglages pris en charge de température, vanne, affichage et horloge.

Les réglages de température comprennent Confort/Eco, limites, décalage de mesure et comportement fenêtre ouverte. Les radiateurs peuvent aussi exposer boost, détartrage et réglages de vanne. Les champs disponibles dépendent de l'appareil et des entités découvertes.

**Examiner et envoyer…** montre le bloc de configuration complet avant transmission. Les champs vides restent inconnus ; remplissez toutes les valeurs requises avant l'envoi. Une icône d'information à côté d'une valeur importée signifie **Sauvegarde importée — non confirmée par radio** ; survolez-la ou donnez-lui le focus pour afficher l'infobulle. Les valeurs rapportées par l'appareil sont prioritaires.

![Onglet Paramètres avec nom de l'appareil et configuration des températures et de la vanne](../images/device-settings.png)

Les commandes de réinitialisation et de suppression suivent **Masquer les paramètres réseau** :

- **Oublier l'appareil** supprime l'entrée de la passerelle / Home Assistant ; cela ne réinitialise pas l'appareil physique.
- **Réinitialisation d'usine** efface la configuration physique et peut imposer un nouvel appairage.

Les deux exigent une confirmation. Les commandes d'administration sont réservées aux administrateurs Home Assistant ; les permissions habituelles des entités et les règles d'accès MQTT continuent de s'appliquer.

<a id="cube"></a>
## Cube

L'onglet **Cube** regroupe micrologiciel et configuration MQTT, appairage, préférences d'affichage et réglages radio avancés (repliés par défaut). La configuration propre à un appareil reste dans son volet.

![Mises à jour du micrologiciel Cube et préférences d'affichage](../images/native-cube.png)

<a id="add-a-device"></a>
### Ajouter un appareil

Choisissez **Appairer un appareil · 60 secondes**, puis mettez le thermostat, le contact de fenêtre ou le bouton Eco en mode appairage. Laissez le temps aux rapports radio et à la découverte MQTT d'arriver.

<a id="show-the-controls-you-need"></a>
### Afficher les commandes nécessaires

À la première installation du micrologiciel, les trois interrupteurs de masquage sont **activés** par défaut :

| Préférence | Masqué lorsque la préférence est activée |
| --- | --- |
| **Masquer le planning** | Profils hebdomadaires et commandes Vacances. |
| **Masquer les paramètres réseau** | Groupes, liens directs, réinitialisation et suppression. |
| **Masquer les paramètres avancés** | Configuration des températures, vannes et horloges. |

Ces préférences sont enregistrées par le Cube et s'appliquent dans tout le panneau. Désactiver un masquage révèle les commandes ; cela ne change pas les réglages du thermostat.

<a id="restore-a-max-backup"></a>
## Restaurer une sauvegarde `.max`

Ouvrez **Sauvegardes → Importer une sauvegarde (.max)** et choisissez un export binaire compatible de [MAX! home automation](https://www.dmitry-kazakov.de/ada/max_home_automation.htm).

Pour créer ce fichier avant de remplacer le micrologiciel d'origine, suivez [les étapes de sauvegarde ci-dessus](#before-the-first-flash-save-your-max-configuration). Il s'agit de l'export **Save configuration** de l'outil, pas d'un instantané JSON Home Assistant ni d'une copie brute de la mémoire.

L'aperçu associe les appareils par identité radio exacte. Examinez les appareils et opérations sélectionnés :

| Opération | Ce qu'elle modifie |
| --- | --- |
| **Noms / zones** | Noms Home Assistant et affectations de pièces sélectionnés dans l'aperçu. |
| **Stocker les valeurs de sauvegarde** | Conserve les paramètres et programmes compatibles dans les messages MQTT conservés, sans commander les thermostats. Les enregistrements partiels sont permis. |
| **Envoyer à l'appareil** | Envoie les blocs complets de paramètres ou jours de programme explicitement examinés et attend la confirmation. |
| **Récupérer les appareils manquants** | Si le micrologiciel compatible le propose, rétablit les identités sélectionnées dans le registre du Cube. N'invente ni mesures ni liens physiques. |

Tous les fichiers `.max` ne contiennent pas toutes les options. Les enregistrements de thermostats muraux peuvent omettre des champs ; mode d'affichage, dates de vacances et réglages d'horloge ne sont pas inclus. Les valeurs manquantes restent inconnues. Conservez l'original et vérifiez chaque aperçu de restauration.

Les paramètres confirmés, programmes et données du registre sont conservés sur le **courtier MQTT**, puis rechargés par le Cube au redémarrage. Activez la persistance sur disque du courtier et sauvegardez ses données ainsi que Home Assistant. Un fichier `.max` n'est pas une sauvegarde complète du système en fonctionnement.

<a id="configuration-backups-and-manual-restoration"></a>
## Sauvegardes de configuration et restauration manuelle

Ouvrez **Sauvegardes → Sauvegarde de configuration** pour créer ou télécharger un instantané JSON, charger l'un des cinq instantanés enregistrés ou importer un JSON exporté précédemment. Il inclut les identités connues, noms du micrologiciel, noms personnalisés Home Assistant, pièces, groupes, partenaires configurés, paramètres de température/vanne, d'affichage et programmes hebdomadaires. Le registre conservé du micrologiciel est aussi décodé : masquer les réglages avancés ou les programmes ne supprime pas leurs valeurs connues de la sauvegarde. Les valeurs inconnues et la provenance importée/conservée sont préservées.

Avant la sauvegarde de la configuration Home Assistant, le crochet de pré-sauvegarde de l'intégration crée et enregistre un nouvel instantané dans le stockage HA. Incluez **Configuration Home Assistant** dans la sauvegarde ; une sauvegarde limitée aux applications complémentaires ne peut pas contenir le stockage de l'intégration. Cela utilise le système de sauvegarde et le client MQTT existants de HA, sans serveur ni application de sauvegarde supplémentaire.

Pour restaurer, chargez un instantané, choisissez **Aperçu de la restauration**, examinez toutes les différences et alertes, sélectionnez **Confirmer la restauration de configuration**, puis **Restaurer la configuration**. Prévisualiser ou charger un fichier n'envoie aucune commande aux appareils. La confirmation est temporaire et à usage unique. Les identités du Cube et des appareils sont revérifiées pendant l'opération ; les identités inconnues et blocs incomplets sont ignorés, sans inventer de valeurs par défaut. La restauration ajoute uniquement la configuration connue et compatible ; elle n'appaire, ne réinitialise et n'oublie aucun appareil et ne supprime pas automatiquement d'autres partenaires.

L'opération attend de la place dans la file radio et les résultats des commandes. **Acquitté** signifie que le paquet a été accepté ; **Confirmé par l'appareil** exige une valeur radio explicitement correspondante. D'autres commandes concurrentes peuvent interrompre l'opération plutôt que d'être prises pour son résultat. **Annuler les opérations restantes** arrête le travail non publié ; une opération déjà envoyée peut encore aboutir. Les commandes échouées ou incertaines ne sont jamais réessayées automatiquement. Les modes et consignes actuels sont capturés pour le contexte, pas rejoués comme commandes de chauffage.

![Instantanés de configuration enregistrés dans l'onglet Sauvegardes](../images/native-backups.png)

![Aperçu de restauration avec différences et confirmation explicite](../images/configuration-restore-preview.png)

Restaurer une sauvegarde HA, redémarrer l'intégration ou reconnecter MQTT **n'applique jamais automatiquement ces instantanés JSON**. Utilisez la page de sauvegarde/restauration pour une restauration explicite. Le fonctionnement normal existant du registre conservé du Cube se poursuit indépendamment.

<a id="room-heating-demand"></a>
## Demande de chauffage des pièces

**Chauffage → Demande de chauffe par pièce** centralise les règles des pièces, partagées par le panneau, les entités natives HA et Décision. Les zones Home Assistant sont prioritaires sur les métadonnées de pièce conservées. Chaque pièce dispose aussi d'un capteur natif d'ouverture maximale des vannes, utilisable dans vos automatisations.

Choisissez la priorité murale automatique, l'ouverture des vannes, les degrés manquants ou une combinaison des critères vanne et température. Configurez ici les valeurs communes et les dérogations par pièce ; **Décision** utilise ces résultats sans recalculer un second jeu de règles.

Par défaut, un **thermostat mural avec des données récentes en direct est prioritaire** : demande ON à **0,2 °C sous la consigne**, OFF à la consigne ; son mode OFF signifie aucune demande. Sans thermostat mural exploitable, les vannes utilisent **ON à 10 % / OFF à 5 %**. La stabilité par pièce est de **120 secondes**, avec une fraîcheur RF de **900 secondes**. Un changement de source réinitialise la demande en attente.

Avec une couverture incomplète des radiateurs, une ouverture récente au seuil ON peut établir une demande ; sinon le résultat reste inconnu, jamais OFF. Les alertes de radiateurs manquants restent distinctes de la demande calculée à partir du mural. Le capteur d'ouverture maximale et l'apprentissage thermique passif exigent toujours une couverture complète et récente des radiateurs.

Le tableau compact affiche températures mesurée/cible, degrés manquants, ouverture et état. Une flamme indique une demande active ; les valeurs inconnues restent des tirets, jamais zéro. Ouvrez les détails d'une ligne pour consulter source, règle, seuils, couverture et explication sans modifier les réglages.

![Demande des pièces et sortie Décision facultative en simulation](../images/native-heating.png)

<a id="heating-decision"></a>
### Décision de chauffage

**Chauffage → Décision** peut commander en option un relais HA `switch` explicitement choisi, ou une aide `input_boolean` destinée à une automatisation externe. Elle démarre désactivée et sans cible. La simulation reste toujours disponible, sans case d'activation. Choisissez cible et règles, puis **Appliquer**. Enregistrer n'actionne rien : vérifiez les résultats calculés avant **Activer la sortie enregistrée** pour cette cible enregistrée. Modifier cible ou règles remet la sortie en simulation. **Suspendre le pilotage** suspend la commande réelle tout en conservant la simulation. Les modes désactivé et simulation n'envoient aucune commande de relais, pas même un OFF implicite à l'ancienne cible active.

**Chauffage → Demande de chauffe par pièce** est la seule source du calcul par pièce, partagée par le panneau, les entités natives HA et Décision. Configurez ici seuils communs et dérogations par pièce ; il n'existe qu'un tableau de résultats. Chaque pièce occupe une ligne compacte de hauteur fixe, y compris sur mobile : températures mesurée et cible, degrés manquants et ouverture restent visibles. Une flamme indique une demande active ; sinon cette cellule reste vide. Les valeurs inconnues restent des tirets avec une alerte, jamais assimilées à OFF ou à zéro degré manquant. Le bouton de détails ouvre un panneau séparé en lecture seule, avec nom complet, source, critère, couverture, seuils et explication de l'état. Les détails n'ajoutent aucune ligne au tableau. Les valeurs continuent à s'actualiser pendant leur consultation. Choisissez priorité automatique au thermostat mural récent (vannes en repli), vannes, degrés manquants, ou les deux avec ET/OU. Fraîcheur et stabilité facultative par pièce sont aussi configurées ici, sans duplication dans Décision.

Les **règles partagées des pièces** fournissent des valeurs par défaut communes et des dérogations indépendantes :

- Ouverture maximale récente des vannes, avec seuils ON/OFF séparés.
- Degrés manquants `max(0, consigne − mesure)`, avec seuils ON/OFF séparés. Un thermostat mural récent est prioritaire. Sinon, tous les radiateurs doivent avoir des couples température/consigne récents ; le plus grand déficit individuel est utilisé (pas une moyenne qui pourrait masquer un radiateur froid). Cette source est indépendante de l'apprentissage passif.
- Combinez ces critères avec ET ou OU pour obtenir la demande de référence de la pièce.

**Décision** agrège uniquement ces résultats partagés et gère la sortie sélectionnée :

- Exigez au moins une pièce, au moins N pièces ou toutes les pièces sélectionnées. Aucune sélection signifie toutes les pièces actuelles. Les pièces exclues conservent leurs propres entités de demande HA.
- À la place ou en complément, utilisez la somme des déficits positifs partagés : par défaut ON ≥ 1,2 °C cumulés, OFF ≤ 0,3 °C cumulés. Les pièces chaudes ne compensent jamais les pièces froides. C'est un indice, pas une température moyenne ni une puissance de chauffage. Combinez règle des pièces et règle de somme avec ET ou OU.

Entre les seuils ON/OFF, chaque critère conserve son résultat connu précédent. Sans historique valide, il reste inconnu. La **stabilité de la demande par pièce**, facultative, filtre chaque résultat partagé : panneau et entités natives restent donc cohérents. La stabilité globale ON/OFF de Décision filtre l'agrégat final (utile aussi pour la somme), indépendamment des durées minimales de marche/arrêt du relais. Les valeurs globales par défaut sont de 120 secondes dans chaque sens et de 180 secondes de marche/arrêt minimum. Stabilité globale et durée minimale se chevauchent ; toutes deux doivent être écoulées. Adaptez ces valeurs aux exigences du fabricant de l'équipement.

**L'incertitude impose OFF.** Données inconnues ou périmées, aucune pièce sélectionnée restante ou Cube indisponible demandent immédiatement OFF, sans attendre la stabilité OFF ni la durée minimale ON. Les données connues peuvent néanmoins prouver le résultat configuré : une couverture partielle peut prouver ON au-dessus de son seuil, jamais OFF ; une somme incomplète peut prouver ON si son sous-total connu atteint déjà le seuil, jamais OFF. Une cible indisponible est affichée **Arrêt demandé, non confirmé**, jamais OFF. L'intégration ne peut pas arrêter physiquement un relais inaccessible. Au retour des données, stabilité ON normale et durée minimale OFF s'appliquent à nouveau.

Les paramètres survivent au redémarrage, pas les données en direct, l'hystérésis ni les temporisations. Des données nouvelles et récentes sont exigées avant ON ; une sortie active demande OFF dans l'attente. La migration supprime l'ancien double calcul. Les règles personnalisées enregistrées de Décision deviennent les règles partagées, avec temporisation par pièce nulle et leurs temporisations globales existantes. Sinon, les anciens seuils natifs à priorité murale et la temporisation par pièce sont conservés, sans délai global supplémentaire comme auparavant. Pour une nouvelle installation, les valeurs automatiques partagées sont vannes 10/5 %, écart 0,2/0 °C et stabilité par pièce 120 s. Une sortie auparavant active passe en simulation pendant cette unification et exige une réactivation explicite ; aucune commande n'est envoyée à l'ancienne cible. Les redémarrages suivants conservent le mode enregistré, pas les états mémorisés en direct. Modifier les règles partagées suspend aussi la sortie active. Les identités des entités de pièce restent stables ; leurs états suivent désormais les règles partagées. L'apprentissage thermique passif ne change pas.

<a id="passive-thermal-profiles"></a>
## Profils thermiques passifs

**Thermique → Profils thermiques → Réglages thermiques** active un apprentissage facultatif en lecture seule. Sélectionnez une source d'activité du chauffage :

- **État d'interrupteur :** une entité `switch` existante, lue comme marche/arrêt. Elle indique l'état du relais, pas nécessairement celui du brûleur.
- **État ou attribut :** état d'entité ou attribut facultatif, avec valeurs actives et inactives explicites. Les valeurs non reconnues ou indisponibles restent inconnues.
- **Estimation par température de retour :** un capteur commun de température d'eau de retour, avec seuils ON/OFF et délai configurables. Toujours étiquetée comme estimation : un retour chaud ne prouve ni circulation ni fonctionnement de la chaudière. Aucun repli automatique d'une autre source vers ce mode.

Les températures de retour et extérieure fournissent un contexte facultatif dans chaque mode. Pour l'extérieur, une entité Home Assistant `weather` est également possible : ses attributs actuels `temperature` et `temperature_unit` sont utilisés (pas les prévisions), avec les mêmes contrôles de fraîcheur et de disponibilité que les capteurs de température. Choisissez si nécessaire un capteur par pièce. Sinon, les mesures récentes des thermostats muraux MAX! priment sur la médiane des températures des radiateurs. Si un thermostat mural connu est indisponible, la pièce reste inconnue au lieu de basculer vers les radiateurs. Seules les pièces sans thermostat mural connu utilisent leur médiane. Les consignes ne servent jamais de température ambiante. Les unités des capteurs sont converties en °C.

Les profils montrent vitesses observées de réchauffement/refroidissement (°C/h), délai de réaction (minutes), hausse résiduelle après fermeture (°C), nombres d'observations et confiance. Ce sont des réponses empiriques, pas une capacité thermique physique, une puissance de chauffage ou une note d'isolation. Les cartes compactes montrent réchauffement et refroidissement comme variations signées sur une heure, avec nombre d'observations, niveau d'appui et portée historique propres à chaque mesure. Les résultats manquants restent des tirets, pas zéro, avec un avis d'apprentissage unique si aucune observation n'est terminée. Réaction et hausse résiduelle restent dans **Voir les détails**. **Détails avancés** ne contient qu'un bilan des observations, les influences observées et les limites des données ; il n'énumère plus toutes les combinaisons dans un onglet historique. Un blocage partagé lié aux données réseau apparaît une seule fois au-dessus des cartes, nommant les pièces à couverture incomplète et renvoyant à Appareils. Les synthèses historiques restent disponibles quand la collecte est suspendue ou bloquée, sans prétendre fournir des données récentes.

Chaque mesure utilise au moins trois **observations historiques similaires**, si disponibles : mêmes topologie/nombres totaux de radiateurs et nombre ouvert dans la pièce ; classe d'écart intérieur–extérieur à 5 °C près, ouverture de la pièce à 25 points de pourcentage près, nombre d'autres radiateurs ouverts à un près, somme des autres ouvertures à 100 points près et classe de retour à 10 °C près. Ce sont des conditions historiques voisines, pas des prévisions actuelles. Sans observations similaires suffisantes, la carte indique explicitement **Historique global — conditions différentes**. Un contexte actuel périmé ou manquant ne peut pas établir une similarité. Le calcul utilise les observations brutes terminées, pas une moyenne de moyennes par cas. Chaque mesure possède sa médiane, son effectif et son intervalle central observé (quartiles interpolés, ou extrêmes pour moins de quatre observations). L'appui est faible sous trois observations, moyen sous dix et élevé à partir de dix ; ce n'est ni une preuve statistique ni un intervalle de prédiction. Les anciennes observations sans contexte restent admissibles à l'historique global, sans leur inventer de contexte météo ou réseau. Ces profils restent strictement passifs : ils ne prédisent aucune température et ne commandent pas le chauffage.

Le système possède une source commune d'activité du chauffage. Des profils comparables exigent aussi les positions de vannes récentes en direct de tous les radiateurs connus, même hors de la pièce. Ils distinguent le nombre ouvert dans la pièce et la classe d'ouverture moyenne (25 points de pourcentage), le nombre ouvert ailleurs et la classe de leur ouverture cumulée (100 points), ainsi que, si disponible, la classe de température du retour commun (10 °C). Une empreinte de topologie évite de mélanger des affectations radiateurs/pièces différentes. Ouvert signifie une position rapportée supérieure à zéro ; ces pourcentages sont des positions de vannes, **pas des débits ni des parts de puissance**. Le Cube ne voit que ses radiateurs MAX! connus : circuits manuels/non appairés, changements de pompe et équilibrage hydraulique ne sont pas mesurés. Le modèle apprend des réponses observées dans des conditions comparables ; il ne calcule ni débit physique ni watts.

La synthèse avancée des influences compare le réchauffement à l'ouverture de la pièce, aux autres radiateurs ouverts et à la température de retour, et le refroidissement à l'écart intérieur–extérieur. Elle apparie les autres classes de conditions enregistrées, la topologie et la température intérieure, exige trois observations par niveau dans au moins deux groupes appariés disjoints et ne rapporte que des écarts d'au moins 0,05 °C/h avec au moins 75 % d'accord sur le sens. Contexte de retour manquant, plages de température larges ou comparaisons contradictoires ne permettent pas d'établir une tendance. Effectifs et niveaux comparés sont affichés ; les influences insuffisamment étayées sont regroupées comme indéterminées. Ce sont des associations, pas des effets causaux : alimentation en eau chaude, pompe, météo, occupation ou autres changements non mesurés peuvent encore les brouiller. Le rapport ne supprime ni ne modifie aucune observation. Des positions de vanne absentes, périmées ou seulement conservées, ou un capteur de retour configuré sans mesure récente, bloquent le nouvel apprentissage au lieu d'inventer des preuves. Les fenêtres stables valides peuvent se terminer quand le contexte réseau change ; ce changement n'invente pas de transition de chauffage, de délai de réaction ou de nouvelle mesure. Le stockage borné de schéma 3 accepte les historiques des schémas 1/2 sans ajouter de contexte inventé.

Le retour d'eau reste facultatif. Il peut distinguer un réseau froid d'un réseau déjà chaud et séparer des régimes observés, mais ne révèle pas la température de départ : modifier la consigne de départ de la chaudière peut toujours fausser les comparaisons. Ni la température de retour seule ni les sommes d'ouverture ne mesurent la circulation, la puissance du brûleur ou celle fournie à une pièce. Un capteur de départ et une mesure réelle de débit seraient nécessaires pour calculer le transfert thermique côté eau ; ils ne sont pas déduits ici.

Seuls les segments terminés comportant assez de mesures distinctes contribuent ; les températures MQTT répétées depuis le cache ne créent pas de nouvelles observations indépendantes. Un micrologiciel avec marqueurs radio spécifiques aux températures permet de compter des températures égales répétées comme mesures distinctes : un segment stable terminé peut indiquer **0 °C/h**. Le délai de réaction reste inconnu si aucune hausse n'est observée. L'ancien micrologiciel conserve l'échantillonnage prudent par changement de valeur ; les publications MQTT répétées seules ne renouvellent jamais la fraîcheur d'une mesure. De fortes variations du retour/de l'extérieur interrompent un segment ; les profils ne prétendent pas normaliser la météo. Fenêtres ouvertes, mesures périmées/manquantes, couverture incomplète et activité inconnue interrompent l'apprentissage. Les contacts manquants ne sont pas supposés fermés. Une pièce sans contacts configurés ne peut pas détecter une fenêtre ouverte.

L'apprentissage est désactivé par défaut et ne sélectionne automatiquement aucune entité. Paramètres enregistrés et synthèses bornées survivent au redémarrage, mais les observations actives ne reprennent jamais après un redémarrage ou une interruption de données. Mettre en pause conserve les résultats ; changer sources, seuils ou affectations des capteurs efface les profils pour ne pas mélanger des données incompatibles. Cette fonction ne modifie jamais la sortie Décision, l'état de la chaudière, les commandes de vannes, consignes ou programmes. Elle n'active ni n'implémente de commande prédictive.

![Profils thermiques passifs avec observations historiques et effectifs](../images/native-thermal.png)

<a id="firmware-updates"></a>
## Mises à jour du micrologiciel

Ces instructions s'appliquent à un Cube utilisant déjà **Recovery**.

Ouvrez **Cube → Installer le firmware → Mettre à jour le firmware installé**, puis **Passer en revue la mise à jour**. Examinez versions installée et cible et notes de version GitHub, puis **Installer la mise à jour** ou **Réinstaller le firmware**. Home Assistant consulte GitHub, détecte le mode **Normal / No credit** existant, télécharge et authentifie le micrologiciel correspondant, l'installe par **Ethernet** et vérifie le Cube redémarré. Aucun choix de mode, sélection de fichier ni copie sur lecteur USB. Paramètres MQTT et appairages sont conservés ; la même action réinstalle la version courante si le Cube est déjà à jour.

Home Assistant recherche les versions officielles au démarrage puis toutes les six heures. Ouvrez **Paramètres → Système → Mises à jour**, ou **Cube → Mises à jour du firmware Recovery**.

- **Rechercher les mises à jour du firmware** lance une nouvelle recherche quand aucune mise à jour n'est proposée.
- **Installer la mise à jour dans Home Assistant** ouvre la boîte native de mise à jour. Choisissez **Installer** pour télécharger, authentifier et transférer le micrologiciel signé par Ethernet.
- **Télécharger l'UF2 signé pour USB** télécharge le paquet correspondant au mode Normal / No credit rapporté. Accédez au lecteur USB Recovery avec le bouton du dessous, puis copiez-y l'UF2 signé.

La mise à jour conserve mode de crédit, réglages et appairages existants. Un mode inconnu bloque l'installation. Gardez alimentation et Ethernet branchés et vérifiez la version rapportée après redémarrage. Un téléchargement ou transfert terminé seul n'est pas déclaré comme installation réussie.

Si le Cube est déjà en **récupération Ethernet**, le même assistant le détecte et reprend le transfert sans `B01` ni USB. Le Cube doit déjà être connu de Home Assistant : HA conserve adresse, version source et mode Normal / No credit du dernier rapport MQTT, disponibles même après redémarrage de HA. Aucun identifiant MQTT n'est stocké dans ce contexte de récupération. L'examen les présente comme dernières valeurs connues. Comme le point d'accès de récupération actuel n'expose aucune identité, HA vérifie aussi la MAC du Cube dans sa table locale de voisins IPv4 après connexion. HA et Cube doivent donc être sur le même réseau local ; MAC inconnue ou différente bloque le transfert. Une connexion routée sans visibilité locale de la MAC ne peut pas utiliser ce raccourci.

Utilisez des paquets **UF2** signés avec Recovery ; ne copiez pas d'applications `.bin` brutes sur son lecteur. Consultez les [instructions de mise à jour et de récupération](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#normal-remote-and-usb-updates-after-migration).

Le micrologiciel provient des [versions officielles a-culfw sur GitHub](https://github.com/fensoft/a-culfw/releases). Internet est nécessaire pour rechercher et télécharger les versions ; le chauffage quotidien reste en MQTT local. Mettre à jour le code Python de l'intégration HACS exige un **redémarrage de Home Assistant**.

<a id="diagnostics"></a>
## Diagnostic

Diagnostic rassemble vue système et dépannage : appareils connus/en ligne, couverture des piles, file radio, horloge, durée de fonctionnement et état MQTT. Les valeurs manquantes restent inconnues ; la télémétrie périmée est présentée comme dernière valeur rapportée.

La section horloge indique source et âge de la dernière synchronisation si le micrologiciel les fournit. HA envoie l'heure UTC par la connexion MQTT existante au démarrage et lors des reconnexions/redémarrages du Cube, avec limitation de fréquence ; le NTP du micrologiciel reste une solution de repli. Aucun serveur horaire local NTP ou HTTP n'est démarré.

Les administrateurs peuvent consulter **File de commandes** et **Journal des commandes**. Les lignes indiquent cible, séquence, ancienneté, tentatives et motif d'attente. L'historique est limité à 200 entrées et distingue demandé, en file/en attente, envoyé, acquitté, confirmé et échoué. Les charges utiles MQTT arbitraires et identifiants du courtier ne sont pas journalisés. Les états de commandes conservés reçus au démarrage ne sont pas présentés comme nouvelles demandes. De nouvelles consignes non envoyées peuvent remplacer des consignes en attente pour le même appareil ; les commandes en cours et l'ordre des autres commandes sont préservés.

Les détails de file, source d'horloge et confirmation exigent un micrologiciel compatible. Avec un ancien micrologiciel, les détails absents restent inconnus ; les compteurs globaux disponibles et commandes existantes continuent à fonctionner.

Diagnostic sépare état actuel de connexion, identité, horloge et file des compteurs d'activité et détails techniques. Développez une section pour le micrologiciel, le réseau, l'horloge, l'historique ou les informations individuelles.

Les déconnexions et erreurs historiques comptent les événements depuis le démarrage ; un total non nul ne signifie pas à lui seul que le Cube est actuellement défaillant.

![Diagnostic avec état actuel, compteurs d'activité et rapports techniques dépliables](../images/native-diagnostics.png)

Pour l'assistance, choisissez **Téléchargez les diagnostics (JSON)**. Le rapport local utilise des alias d'appareils et omet identifiants secrets, adresses réseau/radio, numéros de série, noms d'appareils et paquets bruts. La page à l'écran peut montrer ces détails ; partagez donc le rapport expurgé pour signaler un problème.

<a id="troubleshooting"></a>
## Dépannage

| Problème | Points à vérifier |
| --- | --- |
| Entrée absente de la barre latérale | Attendez démarrage et découverte MQTT, puis essayez **Ajouter une intégration → MAX! Cube**. Consultez les journaux HA si la configuration échoue. |
| Le panneau s'ouvre sans Cube | Vérifiez que l'intégration MQTT HA et le Cube utilisent le même courtier. Vérifiez Ethernet et paramètres enregistrés du courtier. |
| Appareils manquants | Laissez les appareils sur pile émettre. Vérifiez appairage, découverte MQTT et éventuel filtre d'admission radio. |
| Paramètre ou numéro de série vide | Le Cube ne l'a pas encore appris ou la sauvegarde ne le contient pas. Les valeurs inconnues ne sont pas devinées. |
| Programmes ou commandes avancées absents | Désactivez le masquage correspondant dans Cube, utilisez un compte administrateur et vérifiez que les entités MQTT concernées sont activées. |
| Commandes bloquées en file | Appareils sur pile et limites de transmission radio peuvent retarder la livraison. Vérifiez la file et le dernier rapport avant de réessayer. |
| Un appareil affiche Erreur radio | Examinez dernier rapport, pile, signal et état de commande. Diagnostic distingue une alerte d'appareil d'un problème Cube ou MQTT. |
| État de pile Inconnu | Aucun rapport utilisable n'a été reçu ; inconnu ne signifie pas que la pile est saine. |
| Découverte du Cube sans résultat | Utilisez l'adresse manuelle pour un autre sous-réseau, le réseau de conteneur ou un port console personnalisé. Vérifiez que HA peut joindre le Cube. |
| Mise à jour du micrologiciel non confirmée | Vérifiez alimentation, accès réseau et version rapportée après redémarrage avant de réessayer. |
| Nouvelle version de l'intégration absente | Redémarrez Home Assistant après les changements Python, puis rouvrez le panneau. |

Pour ouvrir un [signalement](https://github.com/fensoft/ha-max-cube/issues), décrivez action, résultat attendu et heure approximative, et joignez le diagnostic JSON expurgé. Gardez secrets et exports personnels `.max` privés.

<a id="on-your-phone"></a>
## Sur votre téléphone

Le même panneau s'adapte aux écrans étroits, avec cartes de pièces et onglets des appareils accessibles depuis la barre latérale.

![Vue Appareils MAX! Cube sur un écran de téléphone étroit](../images/native-mobile.png)

![Vue Pièces compacte sur téléphone](../images/native-rooms-mobile.png)

![Demande des pièces et simulation Décision sur téléphone](../images/native-heating-mobile.png)

---

[Détails avancés d'import et de programmation](../../frontend/README.md) · [Guide de compilation et de tests pour développeurs](../../HACS.md) · [Notes de tests de stabilité](../TESTING.md) · [Sources du micrologiciel](https://github.com/fensoft/a-culfw) · [Licence](../../LICENSE)
