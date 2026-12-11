# API publiques françaises dans Claude

Serveur MCP qui donne à Claude un accès direct aux API des administrations françaises, avec citation des sources officielles.

| Module | Source | Accès | Outils |
|---|---|---|---|
| Recherche d'entreprises | DINUM – recherche-entreprises.api.gouv.fr | libre (7 req/s par IP) | `entreprises_rechercher`, `entreprises_autour_point` |
| BOFiP-Impôts (en vigueur) | DGFiP – jeu `bofip-vigueur`, data.economie.gouv.fr | libre | `bofip_rechercher`, `bofip_document` |
| BODACC | DILA – jeu `annonces-commerciales`, bodacc.fr (Opendatasoft v2.1) | libre (Licence Ouverte 2.0) | `bodacc_rechercher` |
| Adresses | IGN – Géoplateforme, géocodage et autocomplétion (BAN, BD TOPO®, PCI) | libre (50 et 10 req/s par IP) | `adresse_geocoder`, `adresse_completer` |
| Ratios financiers | DGE – jeu `ratios_inpi_bce`, data.economie.gouv.fr (comptes déposés au RNCS/INPI) | libre (Licence Ouverte 2.0) | `finances_ratios` |
| Annuaire de l'administration | DILA – api-lannuaire.service-public.gouv.fr (Opendatasoft v2.1) | libre (Licence Ouverte 2.0) | `administration_competente` |
| BOAMP | DILA – jeu `boamp`, boamp-datadila.opendatasoft.com | libre (Licence Ouverte 2.0) | `boamp_rechercher` |
| Indices INSEE | INSEE – API Séries chronologiques (BDM), api.insee.fr/series/BDM | libre (30 req/min, citation « Insee, BDM/… ») | `insee_indice` |
| data.gouv.fr | Catalogue v1 + API tabulaire | libre | `datagouv_rechercher`, `datagouv_jeu_de_donnees`, `datagouv_donnees_tabulaires` |
| Sirene 3.11 | INSEE – api.insee.fr | clé INSEE (30 req/min) | `sirene_unite_legale`, `sirene_etablissement`, `sirene_rechercher`, `sirene_successions` |
| Légifrance | DILA via PISTE | OAuth2 PISTE | `legifrance_rechercher`, `legifrance_article`, `legifrance_consulter`, `legifrance_table_matieres`, `legifrance_lister_codes`, `legifrance_convention_collective` |
| Judilibre | Cour de cassation via PISTE | OAuth2 PISTE | `judilibre_rechercher`, `judilibre_decision`, `judilibre_taxonomie` |
| RNE | INPI – registre-national-entreprises.inpi.fr (formalités, actes, comptes annuels) | compte INPI avec accès API (quotas journaliers) | `rne_entreprise`, `rne_documents`, `rne_comptes_annuels` |

`apis_publiques_statut` indique à tout moment les modules actifs et la procédure pour activer les autres. Un module sans identifiants n'expose aucun outil (pas de bruit dans le contexte de Claude).

## Installation

### Installation locale : Claude Desktop et Claude Code (recommandée)

Télécharger `api-publiques-fr-<version>-cli.zip` depuis la [dernière release](https://github.com/pasgou/public-API-in-Claude/releases/latest), le dézipper, puis :

- macOS, Linux : `sh install.sh`
- Windows : `powershell -ExecutionPolicy Bypass -File .\install.ps1`

Aucun droit administrateur ni logiciel préalable. Le script installe une copie privée de Node.js (nodejs.org, empreinte SHA-256 vérifiée) et le serveur dans le profil de l'utilisateur. Il déclare le serveur dans Claude Desktop (sauvegarde `.bak`, autres serveurs conservés) et, si la commande `claude` est présente, dans Claude Code. Les deux lancent le même programme et lisent les mêmes identifiants, enregistrés une seule fois dans le trousseau du système :

```bash
api-publiques-fr-config
```

La commande ouvre la page de connexion dans le navigateur (un onglet par administration, test, puis « Enregistrer dans le trousseau »). Depuis Claude, « modifie mes identifiants API publiques » ouvre la même page et les clés s'appliquent sans redémarrage. Variantes : `api-publiques-fr-config terminal` (saisie masquée), `afficher`, `tester`, `supprimer`. Relancer le script met à jour l'installation.

### Application Mac (essai, non signée)

`api-publiques-fr-<version>-macos.pkg` installe l'application « API publiques françaises » (Apple Silicon et Intel, macOS 13+), sans Terminal ni logiciel préalable : au premier lancement elle déclare le connecteur dans Claude Desktop et Claude Code ; **Gérer mes identifiants…** ouvre la même page de connexion à onglets que ci-dessus ; **Tester** vérifie les clés. Tant que le compte Apple Developer de Khétys n'est pas actif, le paquet n'est ni signé ni notarisé : après téléchargement, macOS le bloque (Réglages système → Confidentialité et sécurité → « Ouvrir quand même »), et l'accès au trousseau peut être redemandé après chaque mise à jour (« Toujours autoriser »). Ne pas l'installer en plus de l'installation locale ci-dessus : l'application la remplace dans la configuration de Claude.

Construction sur un Mac avec Xcode : `./packaging/mac/build_pkg.sh` (paquet dans `dist/`). La même construction tourne sur un Mac de GitHub (workflow « Application Mac ») et joint le paquet à chaque release.

### Claude Desktop seul : bundle .mcpb (dépannage)

Le fichier `api-publiques-fr-<version>.mcpb` s'installe par double-clic ; ses identifiants sont saisis dans le formulaire de l'extension, qui les conserve dans Claude Desktop et non dans le trousseau. Ne pas l'utiliser en même temps que l'installation locale ci-dessus (outils en double).

### Connecteur distant (claude.ai, Desktop, mobile, Cowork)

Une fois le serveur déployé (voir « Déploiement du serveur distant »), sa page d'accueil indique l'URL à saisir dans Claude : **Paramètres → Connecteurs → Ajouter un connecteur personnalisé**. À la connexion, Claude ouvre la page de connexion du serveur : chaque utilisateur y saisit le **code d'accès** remis par l'administrateur, puis ses propres identifiants INSEE / PISTE / INPI (facultatifs), les teste et autorise. Sans code d'accès valide, aucun outil n'est utilisable (voir « Contrôle d'accès »). Offres Team / Enterprise : l'ajout est réservé à un propriétaire de l'organisation ; chaque membre se connecte ensuite avec un code personnel ou le code commun de l'organisation.

**Autres IA et clients MCP** : tout client « Streamable HTTP » avec OAuth (découverte RFC 9728 / RFC 8414, enregistrement dynamique, PKCE) suit le même parcours. Un client qui n'accepte qu'un en-tête fixe utilise un **jeton personnel** créé sur `https://<serveur>/jeton` (code d'accès + identifiants), déclaré comme `Authorization: Bearer <jeton>` ; il vaut 90 jours.

### Depuis les sources (développement)

```bash
git clone https://github.com/pasgou/public-API-in-Claude api-publiques-fr && cd api-publiques-fr && npm ci && npm run build && npm run config
```

```bash
claude mcp add api-publiques-fr -s user -- node "$PWD/dist/index.js"
```

## Obtenir les identifiants

**Sirene (INSEE)** — [portail-api.insee.fr](https://portail-api.insee.fr/) : « Connexion pour les externes » → créer un compte (éviter les accents) → créer une application en mode **simple** (pas « backend to backend ») → Catalogue → API Sirene → Souscrire, plan **Public** → la clé apparaît dans l'onglet Souscriptions de l'application. Pas d'expiration.

**PISTE (Légifrance, Judilibre)** — [piste.gouv.fr](https://piste.gouv.fr/) : créer une application en environnement **PRODUCTION**, accepter les CGU de Légifrance et JUDILIBRE **avant** de les sélectionner dans l'application (sinon la case reste grisée et la souscription n'est pas enregistrée, sans message d'erreur), puis vérifier la rubrique « API Souscrites ». Procédure détaillée : [docs/GUIDE_UTILISATEUR.md](docs/GUIDE_UTILISATEUR.md).

## Variables d'environnement

| Variable | Rôle | Défaut |
|---|---|---|
| `INSEE_API_KEY` | Active Sirene | — |
| `PISTE_CLIENT_ID`, `PISTE_CLIENT_SECRET` | Activent Légifrance et Judilibre | — |
| `PISTE_ENV` | `sandbox` (ou `true`) pour le bac à sable PISTE | production |
| `LEGIFRANCE_BASE_PATH` | Chemin de l'API Légifrance sur PISTE | `/dila/legifrance/lf-engine-app` |
| `JUDILIBRE_BASE_PATH` | Chemin de l'API Judilibre sur PISTE | `/cassation/judilibre/v1.0` |
| `MCP_USER_AGENT` | En-tête User-Agent (recommandé par l'API Recherche d'entreprises) | nom du projet |

Derrière un proxy d'entreprise : Node ≥ 22.21 honore `HTTPS_PROXY` avec `NODE_USE_ENV_PROXY=1`.

## Déploiement du serveur distant

Image Docker autonome (`Dockerfile`), sans base de données. Variables :

| Variable | Rôle |
|---|---|
| `PUBLIC_URL` | URL publique HTTPS du serveur, sans `/mcp` (ex. `https://mcp.exemple.fr`) |
| `SERVER_SECRET` | Clé de chiffrement des jetons, ≥ 32 octets aléatoires en base64url (`openssl rand -base64 48`). À conserver dans un coffre ; la changer déconnecte tous les utilisateurs |
| `PORT` | Port d'écoute (défaut 8080) |
| `CIMD_TRUSTED_HOSTS` | Hôtes autorisés à publier un document client CIMD (défaut `claude.ai,claude.com`) |
| `ADMIN_CODES` | Codes administrateurs fixes de la page `/admin` : `identifiant:code` ou `identifiant:empreinte`, séparés par des virgules ou des retours à la ligne (voir « Contrôle d'accès ») |
| `CODES_SCW_SECRET_KEY`, `CODES_SCW_PROJECT_ID` | Stockage des codes créés depuis `/admin` dans Scaleway Secret Manager (`CODES_SCW_REGION`, `CODES_SECRET_NAME` facultatifs) ; ou `CODES_FILE` (fichier JSON) |
| `RATE_LIMIT_OAUTH` / `RATE_LIMIT_MCP` / `RATE_LIMIT_MCP_IP` | Requêtes par minute : par IP sur les pages OAuth (30), par connexion sur `/mcp` (120), par IP sur `/mcp` avant authentification (600) |
| `QUOTA_JOUR` | Appels d'outils par connexion et par jour, remis à zéro à minuit heure de Paris (2000) |

```bash
docker build -t api-publiques-fr .
```

```bash
docker run -d -p 8080:8080 -e PUBLIC_URL=https://mcp.exemple.fr -e SERVER_SECRET=... -e ADMIN_CODES=... -e CODES_FILE=/data/codes.json -v apf-data:/data api-publiques-fr
```

### Contrôle d'accès

Le serveur n'accepte que des appels porteurs d'un jeton, et ne délivre un jeton qu'après saisie d'un code d'accès valide sur sa page de connexion (`/authorize` pour Claude et les clients OAuth, `/jeton` pour les clients sans OAuth). Le code est vérifié avant tout test d'identifiants. Seules les empreintes SHA-256 des codes sont conservées.

**Gestion courante : page `https://<serveur>/admin`**, depuis n'importe quel navigateur, sans terminal ni GitHub :
- connexion avec un code administrateur (session de 8 h) ;
- **créer** un code pour une personne (`prenom.nom`) ou une organisation (`org.nom`, code commun aux membres d'une organisation Claude Team ou d'une équipe utilisant une autre IA), avec note, expiration et rôle administrateur facultatifs. Le code (`APF-XXXX-XXXX-XXXX-XXXX`, 80 bits aléatoires) s'affiche une seule fois, avec un message prêt à envoyer (URL, marche à suivre pour Claude, Team et les autres IA) ;
- **remplacer** (code divulgué ou perdu), **révoquer**, **réactiver**, **supprimer** : effet immédiat, sans redéploiement. Les jetons obtenus avec un code révoqué, remplacé ou expiré sont refusés à la requête suivante et ne se rafraîchissent plus ;
- suivi : dernier appel, appels du jour et connexions distinctes par code (depuis le dernier redémarrage).

Code nominatif ou code d'organisation : un code commun est plus simple à diffuser dans une organisation Team, mais se révoque pour tous ses membres à la fois. Chaque membre garde sa propre connexion, ses propres clés et ses propres limites. Préférer des codes nominatifs dès qu'il faut couper l'accès d'une seule personne.

**Stockage des codes : Scaleway Secret Manager**, un secret `api-publiques-fr-codes` (créé au premier code), une version par modification, la précédente supprimée. Le serveur le relit chaque minute ; en cas d'indisponibilité, il garde la dernière liste lue et la page /admin le signale. À un redémarrage pendant une panne de Secret Manager, seuls les administrateurs fixes fonctionnent jusqu'au rétablissement. Variables : `CODES_SCW_SECRET_KEY`, `CODES_SCW_PROJECT_ID`, `CODES_SCW_REGION` (défaut `fr-par`), `CODES_SECRET_NAME`. Hors Scaleway : `CODES_FILE` (fichier JSON sur un disque persistant).

**Mise en place, une seule fois :**
1. Choisir son code administrateur : 16 lettres ou chiffres aléatoires au moins (générateur d'un gestionnaire de mots de passe ; casse, espaces et tirets ignorés). Le conserver dans le gestionnaire.
2. GitHub → Settings → Secrets and variables → Actions → New repository secret : `ADMIN_CODES`, valeur `prenom.nom:code-choisi` (une ligne par administrateur fixe ; identifiant de type `prenom.nom` ou adresse électronique, sans accent ni espace, mis en minuscules ; espaces autour du « : » et guillemets tolérés). Sans terminal : le workflow calcule l'empreinte de chaque code, et le conteneur ne reçoit que les empreintes. Une ligne invalide arrête le déploiement avant toute modification, avec son numéro (jamais sa valeur).
3. Console Scaleway → IAM : créer une application dédiée, lui donner les droits Secret Manager sur le projet (lecture, création de secrets et de versions, suppression de versions), générer une clé d'API ; enregistrer sa clé secrète dans le secret GitHub `CODES_SCW_SECRET_KEY`.
4. Relancer le workflow « Deploy Scaleway ».

Les administrateurs fixes (`ADMIN_CODES`) restent valables même si Secret Manager est indisponible et ne se révoquent qu'en modifiant le secret GitHub puis en redéployant. D'autres administrateurs peuvent être créés depuis /admin (case « Administrateur ») et s'y révoquent.

### Déploiement automatique sur Scaleway (GitHub Action)

Workflow `.github/workflows/deploy-scaleway.yml` : lancé après chaque release réussie, ou à la main (Actions → Deploy Scaleway → Run workflow). Cible : Serverless Containers, région `fr-par`, une instance permanente (0,14 vCPU, 256 Mo).

Mise en place, une seule fois :
1. Console Scaleway → IAM : créer une application dédiée au déploiement, lui donner les droits de gestion de Container Registry et de Serverless Containers sur le projet, puis générer une clé d'API pour cette application.
2. GitHub → Settings → Secrets and variables → Actions → Secrets : `SCW_ACCESS_KEY`, `SCW_SECRET_KEY`, `SCW_DEFAULT_PROJECT_ID`, `SCW_DEFAULT_ORGANIZATION_ID`.
3. Créer les secrets `ADMIN_CODES` (obligatoire : sans lui, le workflow s'arrête avant de modifier le conteneur) et `CODES_SCW_SECRET_KEY` (voir « Contrôle d'accès »).
4. Lancer le workflow. Au premier passage, il crée le registre privé, l'espace de conteneurs et le conteneur, et génère `SERVER_SECRET` directement dans Scaleway (secret jamais stocké dans GitHub). Le résumé de l'exécution donne l'URL à saisir dans Claude.

Domaine personnalisé (facultatif) : créer chez le registraire un enregistrement DNS CNAME du sous-domaine voulu vers l'adresse Scaleway du conteneur (affichée dans le résumé du workflow), renseigner la variable GitHub `PUBLIC_URL` (ex. `https://mcp.exemple.fr`), puis relancer le workflow : il vérifie le CNAME, rattache le domaine au conteneur, attend le certificat TLS et bascule l'URL publique. Changer d'URL publique invalide les connexions existantes : chaque utilisateur supprime et recrée le connecteur dans Claude.

Chaque déploiement : image étiquetée par commit, contrôle Trivy (vulnérabilités hautes et critiques corrigeables bloquantes), mise à jour du conteneur, puis vérification que `/health` renvoie le commit attendu, que `/mcp` répond 401 sans jeton (outils libres compris), que `/jeton` et `/admin` répondent et que les métadonnées OAuth sont cohérentes.

Exploitation :
- **Surveillance** (workflow « Surveillance ») : `/health` toutes les 30 minutes, 3 essais ; en cas d'échec, une issue « Serveur distant injoignable » est ouverte (GitHub prévient par courriel), puis fermée au rétablissement.
- **Diagnostic** (workflow « Diagnostic Scaleway », lancement manuel, lecture seule) : état et configuration du conteneur, image en ligne, domaine, journal. La lecture du journal exige pour la clé API Scaleway les droits Cockpit de lecture et de création de jeton (sinon : console Scaleway → Cockpit → Grafana → « Serverless Containers logs », Grafana devant avoir été ouvert une première fois depuis la console).
- **Journal du serveur** : démarrage (nombre de codes d'accès chargés), état et mémoire toutes les heures, arrêt demandé (signal), erreur imprévue (l'instance sort alors pour être redémarrée) ; connexions et jetons personnels délivrés (identifiant du code), appels d'outils (`[appel] identifiant/connexion outil`, sans arguments), refus de code d'accès (compteur, sans le code ni l'adresse IP).

Le serveur doit être joignable en HTTPS depuis Internet (terminaison TLS par l'hébergeur ou un reverse proxy). Fonctionnement :
- OAuth 2.1 intégré, conforme aux exigences des connecteurs Claude et utilisable par tout client MCP : métadonnées RFC 9728 / RFC 8414, client CIMD (prioritaire, hôtes de `CIMD_TRUSTED_HOSTS`) ou enregistrement dynamique (URL de retour https, boucle locale http, ou schéma privé d'application native au sens de la RFC 8252), PKCE S256, rafraîchissement avec rotation.
- Sans état : les identifiants de l'utilisateur sont chiffrés (AES-256-GCM) dans ses jetons ; le serveur ne stocke rien. Jeton d'accès 1 h ; rafraîchissement 30 jours, glissant (une connexion utilisée au moins une fois par mois ne redemande rien) ; jeton personnel 90 jours, non renouvelable.
- Accès réservé : code d'accès obligatoire, jeton exigé pour tout appel `/mcp`, révocation par code (voir « Contrôle d'accès »).
- Anti-abus : limitation de débit par IP avant authentification puis par connexion (chaque membre d'une organisation a ses propres limites, même avec un code commun), quota journalier d'appels d'outils par connexion, plafonds communs par service amont sous les quotas publiés par IP (Recherche d'entreprises 6 req/s, géocodage 40 req/s et autocomplétion 8 req/s, INSEE BDM 25 req/min, autres hôtes 20 req/s) avec attente de 20 s au plus.
- Durcissement : contrôle `Origin` des formulaires de connexion, aucune journalisation d'en-tête, de code ni d'identifiant d'administration, image exécutée en utilisateur non-root et compatible avec un système de fichiers en lecture seule.
- Limites assumées : un jeton ne peut pas être révoqué seul, sans son code (révoquer alors la clé côté INSEE / PISTE / INPI, ou changer `SERVER_SECRET`, ce qui déconnecte tout le monde) ; les limites, quotas et l'anti-rejeu des codes d'autorisation sont en mémoire (une instance, remis à zéro au redémarrage).

## Développement

```bash
npm run build && npm run smoke
```

```bash
npx tsx scripts/call.ts bofip_rechercher '{"texte":"crédit d impôt recherche","serie":"BIC"}'
```

```bash
npm run pack:mcpb
```

```bash
npm run pack:cli
```

`pack:cli` construit le paquet d'installation (`install.sh`, `install.ps1` en UTF-8 avec BOM, contrôlé à la construction). Essai isolé : dézipper puis `HOME=$(mktemp -d) sh install.sh`, puis vérifier `HOME=… claude mcp get api-publiques-fr` (« Connected »). `install.ps1` n'a pas encore été exécuté sur un vrai Windows.

```bash
PUBLIC_URL=http://localhost:8080 SERVER_SECRET=$(openssl rand -base64 48) ADMIN_CODES="dev:<code de 16 caractères>" CODES_FILE=/tmp/codes.json npm run start:remote
```

```bash
BASE=http://localhost:8080 ADMIN_CODE=<code de 16 caractères> npm run e2e:remote
```

```bash
npx tsx scripts/test-acces.ts && npx tsx scripts/test-secret-manager.ts
```

Choix techniques : TypeScript, SDK MCP v2 (`@modelcontextprotocol/server`), transports stdio (local) et Streamable HTTP (distant) ; réponses en JSON compact élagué (valeurs vides retirées, HTML converti en texte, textes longs par fenêtres de 20 000 caractères avec paramètre `debut`) ; 4 tentatives avec attente exponentielle sur erreurs réseau, 429 (`Retry-After` respecté) et 502–504 ; plafonds communs par service amont sous les quotas par IP.

Journal des versions : [docs/CHANGELOG.md](docs/CHANGELOG.md). Publication : workflow `Release` (tag `vX.Y.Z` ou lancement manuel). Guide utilisateur (configuration, tests de recette, dépannage) : [docs/GUIDE_UTILISATEUR.md](docs/GUIDE_UTILISATEUR.md). Sources documentaires et écarts constatés : [docs/SOURCES.md](docs/SOURCES.md). Feuille de route : [docs/ROADMAP.md](docs/ROADMAP.md). Guide de construction d'un serveur MCP du même type (décisions, gabarits, pièges, liste de contrôle) : [docs/GUIDE_CONSTRUCTION_SERVEUR_MCP.md](docs/GUIDE_CONSTRUCTION_SERVEUR_MCP.md).

## Contributeur

Projet développé par Khétys (intégration Odoo, conseil et formation). Les exemples et jeux de test du dépôt ne contiennent aucune donnée permettant d'identifier une personne ou une entreprise ayant servi aux essais : recherches par critères (code NAF, département), références juridiques publiques uniquement.

## Licence

Code sous licence MIT (fichier `LICENSE`), © 2026 Khétys. La police Lato embarquée dans `public/fonts/` relève de la SIL Open Font License 1.1 (`public/fonts/OFL-Lato.txt`).

## Avertissements

- Outil indépendant, non édité ni validé par la DINUM, l'INSEE, la DILA, la Cour de cassation ou la DGFiP.
- Sirene : les unités en **diffusion partielle** (art. R123-232-1 C. com.) ne doivent pas voir leurs informations personnelles rediffusées intégralement ni utilisées à des fins de prospection ; le serveur l'indique dans la réponse lorsqu'il en détecte.
- BOFiP : le jeu de données ne contient que les publications **en vigueur** ; pour une version antérieure, consulter l'onglet « Versions publiées » du permalien.
