# Journal des versions

## 0.10.0 – 11/12/2026

Serveur distant réservé aux personnes autorisées. **Action requise avant déploiement : créer les secrets GitHub `ADMIN_CODES` et `CODES_SCW_SECRET_KEY` (README, « Contrôle d'accès ») ; tous les utilisateurs se reconnectent une fois avec un code d'accès.**

- Code d'accès obligatoire sur la page de connexion, vérifié avant tout test d'identifiants : nominatif (`prenom.nom`) ou commun à une organisation (`org.nom`, pour les membres d'une organisation Claude Team). Sur un même navigateur, le code n'est pas redemandé à la reconnexion.
- Page d'administration `/admin` (navigateur, sans terminal ni GitHub) : créer, remplacer, révoquer, réactiver, supprimer des codes, avec effet immédiat ; message prêt à envoyer ; suivi d'utilisation. Codes stockés sous forme d'empreintes dans Scaleway Secret Manager (ou un fichier). Administrateurs fixes dans le secret GitHub `ADMIN_CODES` (une ligne « identifiant:code » par administrateur ; le workflow en calcule les empreintes, seules transmises à Scaleway).
- Jeton exigé pour tout appel `/mcp`, outils libres compris : fin de la connexion à la demande. Jetons antérieurs refusés.
- Autres IA : enregistrement dynamique ouvert aux schémas privés d'applications natives (RFC 8252) ; page `/jeton` pour créer un jeton personnel (90 jours) destiné aux clients MCP sans OAuth (en-tête `Authorization: Bearer`).
- Anti-abus : limites de débit par connexion, quota de 2 000 appels d'outils par connexion et par jour (`QUOTA_JOUR`), plafonds communs par service amont sous les quotas par IP publiés (attente de 20 s au plus, puis message explicite), journal d'usage par identifiant de code et de connexion, sans arguments.
- Rafraîchissement ramené de 90 à 30 jours, glissant. Cookie de préremplissage : chemin `/`, contient l'identité du code vérifié.
- Identifiants de codes : adresse électronique acceptée (`@`, `+`, 64 caractères).
- Guide de construction d'un serveur MCP (`docs/GUIDE_CONSTRUCTION_SERVEUR_MCP.md`) intégré et mis à jour (accès réservé, administration, autres IA, pièges 29 à 35).
- Déploiement : arrêt si `ADMIN_CODES` est absent ou mal formé ; variables secrètes envoyées seulement si l'une manque ou a changé, et alors toutes ensemble (une mise à jour Scaleway remplace la liste entière : constat du 11/12/2026) ; secret GitHub `SERVER_SECRET` facultatif pour un secret de chiffrement stable ; contrôle que `SERVER_SECRET` subsiste après la mise à jour ; vérification que `/mcp` refuse tout appel sans jeton et que `/jeton` et `/admin` répondent.

## 0.9.1 – 08/12/2026

- Connecteur distant : modifier ses identifiants passe désormais par une reconnexion du connecteur, expliquée par le connecteur lui-même (`apis_publiques_identifiants` renvoie la marche à suivre). Un outil dont les identifiants manquent répond par un message explicite au lieu d'un refus générique de Claude (recette RNE, anomalie R1).
- Correction : un outil RNE appelé sans compte annonçait « Identifiants PISTE requis ».
- Guide utilisateur : libellé INPI « Activité déduite de la reconstitution des données » expliqué.

## 0.9.0 – 08/12/2026

- Nouveau module RNE (INPI), avec compte INPI : `rne_entreprise` (forme juridique, objet, capital, siège, dirigeants et associés déclarés, établissements, état à une date passée, avec les libellés officiels du dictionnaire INPI), `rne_documents` (actes et comptes annuels déposés), `rne_comptes_annuels` (comptes saisis poste par poste, N et N-1, libellés de la liasse). Entreprises non diffusibles et opposition à la prospection signalées ; données sensibles jamais renvoyées.
- Page de connexion : onglet « INPI · RNE » (adresse électronique et mot de passe, test réel de connexion). Trousseau et `api-publiques-fr-config` : compte INPI.
- 32 outils (31 d'API). **Organisations : régler la permission des trois nouveaux outils.**

## 0.8.1 – 08/12/2026

- Page d'accueil du serveur distant : un module par ligne (liste générée depuis les modules du serveur), plus de débordement horizontal, colonnes lisibles sur mobile.
- Exploitation : journal du serveur enrichi (état et mémoire toutes les heures, arrêt demandé, erreur imprévue) ; workflow « Surveillance » (`/health` toutes les 30 minutes, issue GitHub ouverte en cas de panne, fermée au rétablissement) ; workflow « Diagnostic Scaleway » en lecture seule.
- Incident du 08/12/2026 : instance injoignable (503, « Connection refused ») sans erreur au journal ni modification de configuration ; rétablie sans redéploiement. Cause non établie (plateforme probable).

## 0.8.0 – 30/11/2026

- `insee_indice` (sans clé) : indices et séries de l'INSEE (API Séries chronologiques, BDM) — ILC, ILAT, IRL (métropole, Corse, outre-mer), ICC, IPC, SMIC, ou toute série par idbank ; date de parution au JO, valeurs provisoires signalées, citation au format exigé par l'INSEE.
- 29 outils (28 d'API). **Organisations : régler la permission du nouvel outil.**

## 0.7.0 – 30/11/2026

- `finances_ratios` (sans clé) : ratios financiers par exercice calculés par l'État sur les comptes déposés (jeu Ratios BCE/INPI de la DGE) — CA, EBE, résultat net, endettement, liquidité, BFR, délais clients et fournisseurs ; type de bilan, confidentialité ; formules officielles sur demande.
- `administration_competente` (sans clé) : SIE, Urssaf, greffe, tribunaux, prud'hommes, CCI, chambre de métiers compétents pour une commune ou une adresse, avec coordonnées et horaires (Annuaire de l'administration, DILA).
- `boamp_rechercher` (sans clé) : avis et résultats de marchés publics du BOAMP (DILA), appels encore ouverts, attributaires.
- 28 outils (27 d'API). **Organisations : régler la permission des trois nouveaux outils.**

## 0.6.0 – 30/11/2026

- Nouveau module BODACC (DILA), sans clé : `bodacc_rechercher` — annonces commerciales depuis 2008 par SIREN, famille (créations, modifications, radiations, ventes, procédures collectives, conciliations, dépôts des comptes), bulletin, département, période ou identifiant ; texte structuré de l'annonce et lien bodacc.fr. Licence Ouverte 2.0, paternité « bodacc.fr/DILA ».
- Nouveau module Adresses (Géoplateforme IGN), sans clé : `adresse_geocoder` (normalisation et géocodage d'adresses de la Base Adresse Nationale avec score, géocodage inverse, lieux, parcelles cadastrales) et `adresse_completer` (suggestions à partir d'une saisie partielle).
- 25 outils (24 d'API). **Organisations : régler la permission des trois nouveaux outils.**

## 0.5.0 – 30/11/2026

- Application Mac « API publiques françaises » (`api-publiques-fr-<version>-macos.pkg`, universelle, macOS 13+) : branchement automatique de Claude Desktop et Claude Code au premier lancement, page de connexion à onglets dans le navigateur, test des identifiants, état de chaque source, guide intégré, retrait du connecteur. Moteur Node.js embarqué (`moteur api …`, réponses JSON). Paquet non signé pour l'instant (essais).
- GitHub Action « Application Mac » : construction et tests sur un Mac de GitHub, paquet joint à la release.

## 0.4.0 – 30/11/2026

- Connecteur local (Claude Desktop, Claude Code) : page de connexion dans le navigateur, même présentation à onglets que le connecteur distant (INSEE, PISTE, sans clé, stockage), servie sur 127.0.0.1 (port aléatoire, jeton, 5 minutes) ; enregistrement dans le trousseau. Ouverte par `api-publiques-fr-config` ou depuis Claude avec l'outil `apis_publiques_identifiants` ; les clés s'appliquent sans redémarrer Claude. Saisie dans le Terminal : `api-publiques-fr-config terminal`.
- Connecteur local : tous les outils sont listés ; un outil sans sa clé indique comment la saisir.
- Connecteur distant : page de connexion à onglets par administration.

## 0.3.2 – 29/11/2026

- Installeur local sans prérequis (`api-publiques-fr-<version>-cli.zip` : `install.sh` macOS/Linux, `install.ps1` Windows) : copie privée de Node.js vérifiée, serveur déclaré dans Claude Desktop et Claude Code, identifiants communs dans le trousseau du système (`api-publiques-fr-config`). `install.ps1` reste à essayer sur un vrai Windows.
- Le bundle `.mcpb` devient une solution de dépannage pour Claude Desktop seul.

## 0.3.1 – 29/11/2026

- Connecteur local : clés dans le trousseau du système (Keychain, gestionnaire d'identifiants Windows, Secret Service), commande `api-publiques-fr-config` (définir, afficher, tester, supprimer). Plus aucune clé en clair dans la configuration de Claude Code. Variables d'environnement prioritaires.
- Connecteur distant : le gestionnaire de mots de passe du navigateur peut enregistrer et remplir les identifiants PISTE.

## 0.3.0 – 29/11/2026

- Connexion à la demande : outils libres sans connexion ; outil Sirene, Légifrance ou Judilibre sans clé = bouton « Connect » dans Claude (supprimée en 0.10.0).
- Nouvel outil `apis_publiques_identifiants` (connecteur distant) pour ajouter ou changer ses clés sans déconnecter le connecteur. **Organisations : l'administrateur doit régler la permission de ce nouvel outil.**
- Page de connexion : clés précédentes préremplies (cookie chiffré du navigateur, session ou 90 jours) et affichées masquées ; une panne d'API publique n'empêche plus d'autoriser ; stockage des clés expliqué.
- Les 22 outils sont toujours listés (restrictions par outil en organisation).

## 0.2.1 – 27/11/2026

- Déploiement automatique sur Scaleway Serverless Containers (GitHub Action) ; sonde `/health` indiquant le commit déployé.
- Image Docker allégée (npm retiré) et contrôlée par Trivy à chaque déploiement.
- Khétys mentionné comme organisation contributrice ; jeux de test sans entreprise nommée.

## 0.2.0 – 26/11/2026

- **Connecteur distant** (claude.ai, Claude Desktop, mobile, Cowork) : serveur Streamable HTTP avec OAuth 2.1 intégré et page de connexion où chaque utilisateur saisit et teste ses propres identifiants INSEE / PISTE. Sans base de données. Image Docker. Non encore déployé.
- BOFiP : classement des résultats par pertinence du titre.
- Libellés : le fonds Légifrance `CETAT` couvre le Conseil d'État et les cours administratives d'appel.
- Sécurité : limitation de débit, contrôle `Origin` du formulaire de connexion.
- Documentation : guide utilisateur, recette Légifrance / Judilibre, procédure PISTE (CGU à accepter avant la souscription).

**Installation Claude Desktop** : télécharger `api-publiques-fr-0.2.0.mcpb` ci-dessous, double-cliquer, saisir les identifiants facultatifs dans le formulaire.

## 0.1.0 – 26/11/2026

- Première version locale (stdio) : 21 outils sur 6 API — Recherche d'entreprises, BOFiP-Impôts, data.gouv.fr (sans clé), Sirene 3.11 (clé INSEE), Légifrance et Judilibre (PISTE).
- Bundle `.mcpb` pour Claude Desktop avec formulaire de saisie des identifiants.
