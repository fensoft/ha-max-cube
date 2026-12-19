<a id="installation-and-operation"></a>
# Installation et utilisation

[English](../../README.md) | [Français](fr.md) | [Español](es.md) | [Italiano](it.md) | [Deutsch](de.md)

Le [guide utilisateur MAX! Cube](fr.md) est le manuel d'installation et d'utilisation quotidienne, avec les captures utilisées sur la page du dépôt HACS.

**Installation via le Marketplace :** une fois HACS / Marketplace installé, recherchez **MAX! Cube** dans son catalogue par défaut, ouvrez **MAX! Cube - Direct MQTT** de **fensoft** dans la catégorie **Intégration**, puis téléchargez la dernière version stable. Redémarrez Home Assistant et ouvrez **MAX! Cube** dans la barre latérale. Aucun dépôt personnalisé n'est nécessaire. Si l'entrée manque, ajoutez **MAX! Cube** via **Paramètres → Appareils et services → Ajouter une intégration**. [Ouvrir la fiche du Marketplace](https://my.home-assistant.io/redirect/marketplace_repository/?owner=fensoft&repository=ha-max-cube&category=integration).

- [Installer dans Home Assistant](fr.md#install-in-home-assistant)
- [Connecter votre Cube et configurer MQTT](fr.md#connect-your-cube)
- [Appareils et commandes quotidiennes](fr.md#devices)
- [Programmes hebdomadaires](fr.md#weekly-schedules)
- [Partenaires et groupes radio](fr.md#partners-and-radio-groups)
- [Paramètres des appareils](fr.md#device-settings)
- [Configuration du Cube](fr.md#cube)
- [Sauvegardes et restauration manuelle](fr.md#configuration-backups-and-manual-restoration)
- [Demande de chauffage](fr.md#room-heating-demand) et [Décision](fr.md#heating-decision)
- [Profils thermiques passifs](fr.md#passive-thermal-profiles)
- [Mises à jour du micrologiciel Recovery](fr.md#firmware-updates)
- [Diagnostic](fr.md#diagnostics) et [dépannage](fr.md#troubleshooting)

<a id="which-firmware-procedure-should-i-use"></a>
## Quelle procédure de micrologiciel utiliser ?

Le micrologiciel installé sur le Cube est celui de ce projet, **basé sur a-culfw** et maintenu dans [fensoft/a-culfw](https://github.com/fensoft/a-culfw), avec prise en charge MQTT directe. Il remplace le micrologiciel eQ-3 d'origine. L'installation de l'intégration via HACS ne flashe pas elle-même le Cube.

Pour les mises à jour Ethernet automatiques, ouvrez **Cube → Installer le firmware → Mettre à jour le firmware installé → Passer en revue la mise à jour**. L'installateur sélectionne automatiquement la variante Normal / No credit existante, la télécharge depuis GitHub et vérifie le Cube après installation. Aucune connexion USB ni reconfiguration MQTT n'est nécessaire. Cela exige Recovery.

Pour un Cube exécutant déjà Recovery, utilisez l'entité de mise à jour du micrologiciel de Home Assistant ou **Cube → Mises à jour du firmware Recovery**. Les mises à jour USB utilisent un UF2 signé sur le lecteur Recovery. L'assistant **Installer le firmware** du panneau peut configurer MQTT par Ethernet, avec découverte du Cube et saisie manuelle des identifiants d'un compte Cube dédié ; il ne copie jamais les identifiants MQTT de Home Assistant. Consultez [Connecter votre Cube](fr.md#connect-your-cube) pour configurer le courtier. Ce parcours de l'assistant n'est pas la procédure de première installation des versions signées actuelles.

Pour un Cube encore équipé du micrologiciel d'origine, suivez les [instructions de migration et d'état du matériel](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#migration-and-hardware-status) du projet de micrologiciel. Ses sources et instructions de migration restent dans ce projet.

<a id="development-and-verification"></a>
## Développement et vérification

Consultez [Compiler, empaqueter et publier](../../HACS.md) pour les commandes de préparation et de test destinées aux développeurs, les [notes d'implémentation du frontend](../../frontend/README.md) pour le comportement des imports et programmes, et [Tests et stabilité](../TESTING.md) pour les vérifications simulées enregistrées et la procédure sur banc matériel dédié.
