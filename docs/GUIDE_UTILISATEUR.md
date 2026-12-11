# MCP API publiques françaises – Guide utilisateur

Mis à jour le 26/11/2026

## Objet

Le serveur MCP « API publiques françaises » permet à Claude d'interroger directement six sources officielles : textes et codes (Légifrance), doctrine fiscale (BOFiP), jurisprudence (Judilibre), répertoire des entreprises (Sirene, Annuaire des entreprises) et données publiques (data.gouv.fr).

L'intérêt : chaque réponse s'appuie sur la source elle-même, avec son identifiant (article, BOI, numéro de pourvoi, SIREN) et sa version en vigueur, plutôt que sur une recherche web ou la mémoire du modèle.

## Modules disponibles

Neuf modules fonctionnent sans clé ; Sirene, Légifrance, Judilibre et le RNE exigent des identifiants (section suivante).

| Module | Contenu | Outils | Accès |
| --- | --- | --- | --- |
| Légifrance | Codes et textes en vigueur ou à une date, JORF, conventions collectives (IDCC), circulaires, jurisprudence administrative (Conseil d'État et cours administratives d'appel, fonds `CETAT`) et constitutionnelle | `legifrance_rechercher`, `legifrance_article`, `legifrance_consulter`, `legifrance_convention_collective`, `legifrance_lister_codes`, `legifrance_table_matieres` | Application PISTE |
| BOFiP-Impôts | Doctrine fiscale en vigueur : commentaires, rescrits, actualités | `bofip_rechercher`, `bofip_document` | Libre |
| Judilibre | Décisions de la Cour de cassation et des juridictions du fond (CA, TJ, tribunaux de commerce) | `judilibre_rechercher`, `judilibre_decision`, `judilibre_taxonomie` | Application PISTE |
| Sirene (INSEE) | Unités légales et établissements, historique, successions d'établissements | `sirene_rechercher`, `sirene_unite_legale`, `sirene_etablissement`, `sirene_successions` | Clé INSEE |
| RNE (INPI) | Registre national des entreprises : forme juridique, objet, capital, siège, dirigeants et associés déclarés, établissements, état à une date passée ; actes déposés ; comptes annuels saisis poste par poste (N et N-1) | `rne_entreprise`, `rne_documents`, `rne_comptes_annuels` | Compte INPI |
| Annuaire des entreprises | Recherche par nom, dirigeant, SIREN, NAF, département ; labels (Qualiopi, RGE, ESS), IDCC, n° TVA | `entreprises_rechercher`, `entreprises_autour_point` | Libre |
| BODACC | Annonces commerciales depuis 2008 : créations, immatriculations, modifications, radiations, ventes de fonds, procédures collectives, conciliations, dépôts des comptes | `bodacc_rechercher` | Libre |
| Adresses (Géoplateforme IGN) | Normalisation et géocodage d'adresses (Base Adresse Nationale), géocodage inverse, lieux, parcelles cadastrales, autocomplétion | `adresse_geocoder`, `adresse_completer` | Libre |
| Ratios financiers (BCE/INPI) | Ratios par exercice calculés sur les comptes déposés : CA, EBE, résultat net, endettement, liquidité, BFR, délais clients et fournisseurs ; formules officielles sur demande | `finances_ratios` | Libre |
| Annuaire de l'administration | SIE, Urssaf, greffe, tribunaux, prud'hommes, CCI, chambre de métiers compétents pour une commune, avec coordonnées et horaires | `administration_competente` | Libre |
| BOAMP | Marchés publics : avis d'appel à la concurrence (avec date limite) et résultats (attributaires) | `boamp_rechercher` | Libre |
| Indices INSEE | ILC, ILAT, IRL (métropole, Corse, outre-mer), ICC, indice des prix à la consommation, SMIC ; toute série de la BDM par idbank ; date de parution au JO, valeurs provisoires signalées | `insee_indice` | Libre |
| data.gouv.fr | Catalogue des jeux de données et API publiques, lecture des fichiers tabulaires | `datagouv_rechercher`, `datagouv_jeu_de_donnees`, `datagouv_donnees_tabulaires` | Libre |

L'outil `apis_publiques_statut` indique à tout moment quels modules sont actifs.

## Configuration des accès

Les identifiants se renseignent dans la configuration du serveur MCP, puis le serveur est relancé : formulaire d'installation du bundle `.mcpb` sous Claude Desktop, options `-e` de `claude mcp add` sous Claude Code (voir README). Une application PISTE sert à la fois à Légifrance et à Judilibre.

| Variable | Module | Où l'obtenir |
| --- | --- | --- |
| `INSEE_API_KEY` | Sirene | portail-api.insee.fr |
| `PISTE_CLIENT_ID` | Légifrance, Judilibre | piste.gouv.fr, application → Identifiants OAuth |
| `PISTE_CLIENT_SECRET` | Légifrance, Judilibre | Idem, « Consulter le secret » |
| `INPI_USERNAME`, `INPI_PASSWORD` | RNE | Compte INPI (data.inpi.fr) avec accès API activé |

### Clé INSEE (Sirene)

1. Créer un compte externe sur portail-api.insee.fr.
2. Créer une application en mode « simple ».
3. Souscrire à l'API Sirene, plan Public.
4. Copier la clé dans `INSEE_API_KEY`.

### Application PISTE (Légifrance et Judilibre)

L'ordre des étapes compte : tant que les CGU d'une API ne sont pas acceptées, sa case reste grisée dans l'application et la souscription n'est pas enregistrée, sans message d'erreur.

1. Créer un compte sur piste.gouv.fr, puis une application en environnement **PRODUCTION**.
2. Accepter les CGU : dans l'application, « Modifier l'application » → lien « Cliquez ici pour accéder à la page de consentement ». Afficher 100 lignes, cocher **Légifrance** et **JUDILIBRE**, puis « Valider mes choix CGU ».
3. Revenir sur « Modifier l'application » (recharger la page), cocher Légifrance et JUDILIBRE dans « Sélectionner les API », puis « Appliquer les modifications ». Le message « Succès – Les modifications ont été enregistrées » confirme.
4. Contrôler sur la fiche de l'application que la rubrique « API Souscrites » liste bien les deux API.
5. Reporter le Client ID et le secret OAuth dans `PISTE_CLIENT_ID` et `PISTE_CLIENT_SECRET`.

Les identifiants OAuth existants restent valables après une souscription ajoutée : inutile de les régénérer.

### Compte INPI (RNE)

1. Créer un compte INPI sur data.inpi.fr (identifiants communs au portail e-procédures).
2. Demander l'accès API / FTP aux données des entreprises. L'INPI confirme : « Vous pouvez désormais accéder à l'API / FTP en utilisant vos identifiants INPI ».
3. Saisir l'adresse électronique et le mot de passe du compte dans l'onglet « INPI · RNE » de la page de connexion.

Libellés d'activité : pour certains établissements anciens ou fermés, l'INPI indique « Activité déduite de la reconstitution des données ». Ce libellé vient du registre (activité reconstituée lors de la reprise des anciens registres dans le RNE), et non du connecteur : se reporter aux actes ou au code APE pour l'activité réelle.

Données publiques uniquement. La licence INPI interdit l'usage à des fins de prospection ; les entreprises non diffusibles et l'opposition à la prospection sont signalées par l'outil. Les quotas sont journaliers (HTTP 429 une fois atteints).

## Connecteur distant dans une organisation Claude (Team, Enterprise)

- **Ajout :** un propriétaire de l'organisation ajoute le connecteur une fois (`https://mcp-api-publique.khetys.com/mcp`), pour toute l'organisation.
- **Code d'accès :** le serveur est réservé aux personnes autorisées. L'administrateur du connecteur (Khétys) crée les codes sur la page `https://mcp-api-publique.khetys.com/admin` et remet soit un code par membre, soit un code commun à l'organisation, avec un message expliquant la connexion. Le code est demandé à la première connexion ; sur le même navigateur, il n'est plus redemandé lors d'une reconnexion. Un code nominatif permet de couper l'accès d'une seule personne ; un code commun se coupe pour toute l'organisation.
- **Connexion personnelle :** chaque membre clique ensuite sur « Connecter », saisit le code d'accès puis ses propres clés INSEE, PISTE et INPI, toutes facultatives, sur la page de connexion Khétys. Les clés d'un membre ne sont jamais partagées avec les autres, même avec un code commun.
- **Restrictions par outil (administrateur) :** l'onglet « Restrictions d'autorisation des outils » demande à l'administrateur de se connecter lui-même, pour que Claude puisse lire la liste des outils. Cette connexion est personnelle, comme celle des membres. Les 29 outils (les 28 outils d'API et `apis_publiques_identifiants`) sont toujours listés, avec ou sans clés : l'administrateur peut régler les autorisations de chaque outil même sans clé INSEE ou PISTE.
- **Connexion obligatoire (depuis la v0.10.0) :** aucun outil, même libre, ne fonctionne sans connexion. Ne pas choisir l'option de connexion à la demande (« Sign in when needed ») : se connecter dès l'ajout. Les connexions antérieures à la v0.10.0 sont refusées une fois : déconnecter puis reconnecter le connecteur avec le code d'accès.
- **Limites :** 120 requêtes par minute et 2 000 appels d'outils par jour et par connexion ; au-delà, Claude reçoit un message explicite. Certaines administrations limitent le débit de l'ensemble du serveur (Recherche d'entreprises, géocodage, indices INSEE) : en période chargée, une réponse peut attendre quelques secondes.
- **Stockage des clés :** aucun sur le serveur. Elles sont chiffrées (AES-256-GCM) dans les jetons de connexion que Claude conserve pour le compte du membre ; seul le serveur Khétys peut les déchiffrer, au moment de chaque appel. La connexion se renouvelle automatiquement tant qu'elle sert au moins une fois tous les 30 jours.
- **Ajouter, changer ou retirer une clé :** reconnecter le connecteur (dans Claude, Paramètres → Connecteurs → « API publiques françaises » → Déconnecter, puis Connecter) : la page de connexion s'ouvre. Demander à Claude « modifie mes identifiants API publiques » donne la même marche à suivre (outil `apis_publiques_identifiants`). Les identifiants étant chiffrés dans le jeton que détient Claude, seule une reconnexion peut les changer. La case « Mémoriser mes clés sur ce navigateur » préremplit le formulaire, ce qui évite de ressaisir les autres clés. Les clés sont alors conservées chiffrées dans un cookie de ce navigateur pendant 90 jours ; à éviter sur un poste partagé. Révoquer la clé sur le portail INSEE ou PISTE coupe aussi l'accès.
- **Outil sans clé :** un outil Sirene, Légifrance, Judilibre ou RNE appelé sans la clé correspondante répond par la marche à suivre pour reconnecter le connecteur et ajouter la clé.

## Autres IA et clients MCP

Le serveur distant n'est pas réservé à Claude : tout client MCP « Streamable HTTP » peut utiliser `https://mcp-api-publique.khetys.com/mcp`, avec le même code d'accès.

- **Client avec connexion OAuth** (connecteurs ou serveurs MCP distants d'autres assistants, éditeurs de code) : ajouter l'URL. Le client découvre le serveur d'autorisation, s'enregistre et ouvre la page de connexion Khétys (code d'accès, puis clés).
- **Client sans OAuth** (en-tête fixe seulement) : ouvrir `https://mcp-api-publique.khetys.com/jeton`, saisir le code d'accès et les clés, puis **Créer le jeton**. Déclarer dans le client l'en-tête `Authorization: Bearer <jeton>`. Le jeton est affiché une seule fois, vaut 90 jours et contient les clés chiffrées : le traiter comme un mot de passe (variable d'environnement plutôt que fichier partagé). Pour changer une clé, créer un nouveau jeton.
- Les instructions d'usage du connecteur (citation des sources) sont transmises à tous les clients ; leur prise en compte dépend de l'IA utilisée.

## Vérifier l'installation

« Actif » dans `apis_publiques_statut` signifie seulement que les identifiants sont chargés, pas qu'ils donnent accès à l'API. Seule une vraie requête le confirme : demander à Claude de lancer les tests ci-dessous.

| Module | Requête de test | Résultat attendu |
| --- | --- | --- |
| Légifrance | « dépôt des comptes annuels » dans les codes en vigueur | Articles du Code de commerce, dont L611-2 |
| BOFiP | « crédit d'impôt formation des dirigeants » | BOI-BIC-RICI-10-50 |
| Judilibre | « expert-comptable devoir de conseil », Cour de cassation | Cass. com., 14 févr. 2024, n° 22-13.899 |
| Sirene | `periode(activitePrincipaleUniteLegale:69.20Z AND etatAdministratifUniteLegale:A)` | Liste d'entreprises d'expertise comptable actives |
| Annuaire des entreprises | NAF 85.59A, département 69, filtre Qualiopi | Liste d'organismes de formation |
| data.gouv.fr | « facturation électronique » | Jeux de données sur les plateformes agréées |

Tests réalisés avec succès sur les six modules le 26 novembre 2026.

## Dépannage

| Symptôme | Cause probable | Correction |
| --- | --- | --- |
| Légifrance ou Judilibre : « accès refusé (HTTP 403) » | Application PISTE non souscrite à l'API, ou CGU non acceptées | Refaire les étapes 2 à 4 de l'application PISTE ; vérifier « API Souscrites » |
| 403 alors que la souscription apparaît | Application en environnement sandbox, ou identifiants d'une autre application | Utiliser une application PRODUCTION et ses propres identifiants |
| Sirene : « requête invalide (HTTP 400) » | Syntaxe du paramètre `q` incorrecte | Variables historisées dans `periode(...)` ; pas de joker seul sur un champ |
| Module absent ou inactif dans le statut | Variable d'environnement manquante ou serveur non relancé | Renseigner la variable, relancer le serveur MCP |
| Sirene : refus après une série de requêtes | Quota du plan Public INSEE atteint | Espacer les appels ; pour une recherche simple par nom, utiliser l'Annuaire des entreprises |

## Bonnes pratiques et limites

- **Vérifier la version en vigueur** à la date utile : Légifrance indique l'état juridique (VIGUEUR, MODIFIE) et les dates de début et de fin de chaque article ; le BOFiP indique la date de début de validité.
- **Citer la référence** dans tout livrable : numéro d'article, identifiant BOI, numéro de pourvoi ou ECLI, SIREN.
- **Lire le texte intégral** avant de conclure : les résultats de recherche ne donnent que des extraits et des sommaires.
- **Sources non couvertes** : BOSS (doctrine sociale), avis et règlements de l'ANC, service-public.fr. Elles se consultent par recherche web, avec une fiabilité moindre.
- **Annuaire des entreprises** : les entreprises non diffusibles en sont exclues ; Sirene les renvoie avec la clé INSEE, mais en diffusion partielle (données personnelles masquées, pas de réutilisation à des fins de prospection – art. R123-232-1 C. com.).
- **Confidentialité** : les identifiants PISTE et INSEE sont personnels ; ne pas les écrire dans un document, un mail ou un dépôt de code.
