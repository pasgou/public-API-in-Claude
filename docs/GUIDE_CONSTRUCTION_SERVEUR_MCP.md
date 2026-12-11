# Guide de construction d'un serveur MCP pour API publiques

Mis à jour le 11/12/2026 – état du dépôt : version 0.10.0 (32 outils, 13 sources)

Projet développé par Khétys. Dépôt : https://github.com/pasgou/public-API-in-Claude

## Objet et usage

Ce guide décrit les décisions, gabarits et pièges du présent dépôt pour qu'ils soient réutilisés lors de la construction d'un autre serveur MCP du même type : connexion de Claude à une ou plusieurs API publiques, en local (stdio : installeur sans prérequis, trousseau du système, bundle `.mcpb` en dépannage) et à distance (connecteur personnalisé Claude ou autre client MCP, OAuth, accès réservé par codes d'accès, page d'administration).

Il ne retrace pas l'historique du projet. Chaque section renvoie au fichier du dépôt qui fait foi ; en cas d'écart, le code l'emporte sur ce guide.

| Besoin | Section |
| --- | --- |
| Trouver et lire la documentation d'une API | 1 |
| Poser l'ossature du serveur | 2 |
| Écrire un outil | 3 |
| Installer en local (Claude Desktop et Claude Code) | 4 |
| Exposer un connecteur distant (OAuth) | 5 |
| Réserver l'accès, administrer les codes, ouvrir à d'autres IA | 5.8 à 5.11 |
| Déployer | 6 |
| Tester | 7 |
| Éviter les pièges connus | 8 |
| Démarrer un nouveau serveur | 9 (liste de contrôle) |
| Utiliser le skill mcp-builder | 10 |

---

## 1. Méthode documentaire

### 1.1 Règle

N'implémenter qu'à partir des documentations officielles : spécification OpenAPI publiée par l'administration ou référencée par elle, pages du portail développeur, guides PDF. Aucun code tiers repris, aucun paramètre deviné. Quand la documentation et le service divergent, le constat est consigné (1.4) et le contournement est surchargeable par variable d'environnement.

### 1.2 Trouver la spécification : catalogue data.gouv.fr

Le catalogue des API de l'État (objets `dataservices`) donne, pour chaque API, l'URL de base, l'URL de la spécification OpenAPI et les limites d'usage :

```
GET https://www.data.gouv.fr/api/1/dataservices/?q=<nom de l'API>
```

Champs utiles de la réponse : `base_api_url`, `machine_documentation_url` (spécification OpenAPI), `technical_documentation_url`, `rate_limiting`, `access_type`. Le serveur expose lui-même cette recherche (`datagouv_rechercher`, `type: "dataservices"`, `src/tools/datagouv.ts`), ce qui permet de l'utiliser depuis Claude pendant la conception.

Toutes les spécifications du projet ont été localisées par ce moyen (`docs/SOURCES.md`, « Point d'entrée commun »). La spécification référencée peut être hébergée hors du domaine de l'administration (dépôt GitHub de l'éditeur, dépôt collectif de swaggers) : la consigner telle quelle avec sa version.

### 1.3 Lire les PDF et les pages de portail

Certaines informations n'existent que dans des guides PDF ou des pages de portail : points d'accès OAuth (guide utilisateur PISTE, § 7.5 et annexe 12.2), syntaxe de recherche (pages « Comment interroger l'API Sirene » et « Recherche multicritère » du portail INSEE). Les lire en entier avant d'écrire les schémas d'entrée ; citer le paragraphe en commentaire d'en-tête du module :

```ts
/**
 * Authentification PISTE (AIFE) : OAuth2 « client credentials ».
 * Source : guide utilisateur PISTE, § 7.5 et annexe 12.2 (points d'accès).
 */
```
(`src/piste.ts`)

### 1.4 Registre des sources et des écarts

Tenir `docs/SOURCES.md` sur le modèle du dépôt, avec trois blocs :

1. **Sources** : un tableau API / spécification utilisée (URL) / version / authentification / limite documentée, daté (« consultées le JJ/MM/AAAA »).
2. **Écarts documentation / service réel** : numéro, API, ce que dit la documentation, ce qui est constaté, contournement retenu. Un écart sans contournement documenté n'est pas clos.
3. **Recettes** : date, périmètre validé, et surtout ce qui **reste non testé**.

Reporter chaque écart à deux autres endroits : en commentaire d'en-tête du module concerné (ex. `src/tools/legifrance.ts`) et, si l'utilisateur est concerné, dans le guide utilisateur (procédure, dépannage).

### 1.5 Descriptions d'outils : ne rien inventer

Les descriptions d'outils et les instructions du serveur sont lues par le modèle comme des faits. N'y mettre que :

- des exemples de syntaxe tirés de la documentation (ex. `periode(activitePrincipaleUniteLegale:69.20Z AND etatAdministratifUniteLegale:A)`, `src/tools/sirene.ts`) ;
- des valeurs d'énumération listées par la spécification ;
- des renvois vers d'autres outils du serveur.

Jamais d'identifiant de document, d'article, de décision ou d'entreprise présenté comme exemple réel s'il n'a pas été vérifié.

Les instructions du serveur rappellent la règle au modèle (`src/server.ts`) :

```ts
instructions:
  "Sources officielles françaises. Citer systématiquement la source renvoyée (...) avec sa date de version. " +
  "Ne jamais compléter une référence absente des résultats. Si un module attendu manque, appeler apis_publiques_statut.",
```

### 1.6 Anonymat des données d'exemple et de test

Le contributeur du projet est nommé (auteur du dépôt, du bundle, des guides : `package.json`, `mcpb/manifest.json`, section « Contributeur » du `README.md`). En revanche, les personnes et entreprises ayant servi aux essais n'apparaissent nulle part : aucune entreprise nommée, aucun SIREN ou SIRET réel, aucun nom de personne dans les exemples de recherche, les descriptions d'outils, les tests (`scripts/smoke.ts`), les recettes ni les messages de commit. Utiliser des recherches par critères (code NAF, département, label) ou des références juridiques publiques (article de code, identifiant BOI, numéro de pourvoi publié). Le contributeur lui-même ne sert pas d'exemple de connexion ou de recherche.

---

## 2. Architecture

### 2.1 Choix de base

| Choix | Retenu | Raison |
| --- | --- | --- |
| Langage | TypeScript strict, ESM, Node ≥ 20.3 | SDK de référence, compatible MCPB, typage des réponses |
| SDK | MCP v2 : `@modelcontextprotocol/server`, `/express`, `/node` ; client `@modelcontextprotocol/client` en développement | Version stable courante (la v1 `@modelcontextprotocol/sdk` ne reçoit plus que des correctifs) |
| Validation | zod v4 (`import * as z from "zod/v4"`), `z.strictObject` | Paramètres inconnus refusés, erreurs lisibles par le modèle |
| Transports | stdio (local) et Streamable HTTP sans état (distant) | Un seul code d'outils pour les deux |
| Serveur HTTP | Express 5 + intergiciels du SDK (`hostHeaderValidation`, `originValidation`, `requireBearerAuth`, `mcpAuthMetadataRouter`) | Contrôles fournis par le SDK, ordre des routes maîtrisé (sonde de santé avant le contrôle `Host`, section 8, piège 13) |
| Dépendances d'exécution | 5, plus `@napi-rs/keyring` en dépendance facultative (`package.json`) | Surface réduite ; le trousseau est chargé à la demande (4.2) |

Arborescence :

```
src/
  index.ts          entrée stdio
  server.ts         factory createServer(creds)
  config.ts         configuration statique + identifiants
  http.ts           client HTTP unique
  format.ts         élagage, HTML → texte, fenêtres, annotations
  piste.ts          OAuth client credentials (fournisseur d'API)
  keychain.ts       trousseau du système (connecteur local)
  cli-config.ts     commande de saisie des identifiants dans le trousseau
  register-claude.ts déclaration du serveur dans Claude Desktop
  inpi.ts           authentification du compte INPI (RNE)
  moteur.ts         commandes JSON pour l'application Mac (4.6)
  tools/<module>.ts un fichier par API, une fonction registerX(server, creds)
  local/            page de connexion locale (127.0.0.1) et outil apis_publiques_identifiants local (4.2)
  remote/           serveur distant :
    main.ts         assemblage Express, chaîne /mcp, routes OAuth, /jeton, /admin
    oauth.ts        serveur d'autorisation (DCR, CIMD, /authorize, /token, jeton personnel)
    seal.ts         jetons scellés (AES-256-GCM, une clé par usage)
    access.ts       codes d'accès : vérification, révocation, suivi d'usage (5.8)
    store.ts        stockage des empreintes de codes : Scaleway Secret Manager ou fichier (5.9)
    admin.ts        page d'administration des codes (5.9)
    check.ts        test réel des identifiants
    pages.ts        pages HTML (accueil, connexion, jeton personnel)
    ratelimit.ts    limites par IP, par connexion, quota journalier (5.7)
    gate.ts         portées OAuth par module
scripts/            smoke.ts, remote-e2e.ts, call.ts, test-*.ts, code-acces.ts, build-mcpb.sh
macos/              application Mac (SwiftUI, moteur Node embarqué)
install/            install.sh, install.ps1, LISEZ-MOI.txt (installeur local)
packaging/          build_cli_bundle.sh (paquet d'installation .zip)
public/             logo et polices des pages du serveur distant, servis localement
mcpb/               manifest.json, icon.png
```

### 2.2 Factory partagée et modules conditionnels

Une seule fonction construit le serveur pour un jeu d'identifiants ; l'entrée locale et l'entrée distante l'appellent (`src/server.ts`) :

```ts
export function createServer(creds: Credentials, opts: { allModules?: boolean; identifiants?: "distant" | "local" } = {}): McpServer {
  const server = new McpServer({ name: "api-publiques-fr", version: VERSION }, { instructions: "..." });
  registerStatut(server, creds);
  if (opts.identifiants === "local") registerIdentifiantsLocal(server, creds);  // ouvre la page locale (4.2)
  else if (opts.allModules) registerIdentifiants(server, creds);              // distant : marche à suivre (2.4)
  registerEntreprises(server); registerBofip(server); /* … modules libres : toujours */
  if (opts.allModules || hasInsee(creds)) registerSirene(server, creds);
  if (opts.allModules || hasPiste(creds)) { registerLegifrance(server, creds); registerJudilibre(server, creds); }
  if (opts.allModules || hasInpi(creds)) registerRne(server, creds);
  return server;
}
```

- **stdio** (`src/index.ts`) : identifiants issus de l'environnement, sinon du trousseau (4.2) ; `serveStdio(() => createServer(creds))` — seuls les modules configurés sont exposés : pas de bruit dans le contexte du modèle.
- **HTTP** (`src/remote/main.ts`) : `createMcpHandler(({ authInfo }) => createServer(authInfo?.extra?.creds ?? {}, { allModules: true }))` — une instance par requête, avec les identifiants extraits du jeton (obligatoire depuis la 0.10.0, 5.8) ; **tous les outils sont toujours listés**, quelles que soient les clés de l'utilisateur.

Pourquoi la différence : dans une organisation Claude Team ou Enterprise, l'administrateur règle les permissions **outil par outil** à partir de la liste que renvoie le serveur ; cette liste doit donc être la même pour tous les membres, quelles que soient leurs clés. Un outil appelé sans les identifiants requis répond par un message du connecteur qui dit comment ajouter la clé (reconnexion en distant, page locale en local) ; les versions 0.3 à 0.9 déclenchaient plutôt une nouvelle autorisation par HTTP, abandonnée (5.8, piège 29).

Les identifiants sont passés en paramètre, jamais lus dans `process.env` depuis un outil : c'est ce qui rend le même code utilisable en multi-utilisateur.

### 2.3 Configuration

`src/config.ts` sépare :

- la **configuration statique** commune (`config` : User-Agent, URL de base, chemins surchargeables comme `LEGIFRANCE_BASE_PATH`) ;
- les **identifiants par utilisateur** (`Credentials`), lus en local de l'environnement puis du trousseau (`src/keychain.ts`, variable renseignée prioritaire), en distant du jeton.

Une seule fonction lit l'environnement et neutralise les valeurs vides et les gabarits MCPB non substitués :

```ts
export function env(name: string): string | undefined {
  const v = process.env[name]?.trim();
  if (!v || v.startsWith("${")) return undefined;
  return v;
}
```

### 2.4 Outil de statut

Toujours exposé (`src/tools/statut.ts`) : liste des modules, actifs ou non, mode d'accès et procédure d'obtention des identifiants. La description dit quand l'appeler (« si un outil attendu est absent »). Le statut « actif » signifie seulement « identifiants chargés » : le guide utilisateur le précise, et la page de connexion distante comme la commande `api-publiques-fr-config tester` testent réellement les identifiants (5.6).

Un second outil, `apis_publiques_identifiants`, sert à ajouter, changer ou retirer des clés : en local, il ouvre la page de connexion locale et les clés s'appliquent sans redémarrer Claude (`src/local/outil-identifiants.ts`) ; en distant, il renvoie la marche à suivre (déconnecter puis reconnecter le connecteur), seul moyen fiable de changer des identifiants inscrits dans un jeton (piège 29). Les messages d'erreur 401 et « clé non renseignée » renvoient vers lui.

### 2.5 Client HTTP unique

Tous les appels passent par `request()` (`src/http.ts`) :

| Règle | Valeur |
| --- | --- |
| Délai par tentative | 30 s (`AbortSignal.timeout`), combiné au signal d'annulation MCP (`AbortSignal.any`) |
| Tentatives | 4, sur erreur réseau, 429, 502, 503, 504 |
| Attente | HTTP : `Retry-After` respecté, à défaut 1 s × n° de tentative, plafonné à 10 s ; erreur réseau : 1, 2, 4, 8 s |
| En-têtes | `User-Agent` configurable, `Accept: application/json` |
| Corps | `json` ou `form` (form-urlencoded) |
| Erreurs | `ApiError(service, status, détail)` avec message actionnable en français |
| Plafonds communs par service amont | `attendreTour()` avant chaque tentative : fenêtre glissante par préfixe d'URL, sous les quotas publiés **par IP** (Recherche d'entreprises 6 req/s, géocodage 40 req/s, autocomplétion 8 req/s, INSEE BDM 25 req/min ; autres hôtes 20 req/s, choix interne) ; attente de 20 s au plus, puis erreur explicite |

Messages par code (extrait) :

```ts
case 403:
  return `${service} : accès refusé (HTTP 403). L'application n'est probablement pas abonnée à cette API sur le portail, ou les CGU n'ont pas été acceptées.${d}`;
case 429:
  return `${service} : quota dépassé (HTTP 429). Attendre avant de relancer.${d}`;
```

Le message nomme le service, le code, la cause probable et l'action. Le détail brut de l'API est tronqué à 400 caractères ; il est retiré des messages affichés à l'utilisateur final sur la page de connexion (`src/remote/check.ts`).

Une erreur levée dans un outil est renvoyée par le SDK au modèle sous forme de résultat `isError` : inutile de l'attraper pour la reformater.

Pourquoi des plafonds côté serveur : sur le serveur distant, tous les utilisateurs partagent la même IP sortante. Sans plafond commun, un seul usage intensif épuiserait le quota par IP d'une API libre pour tout le monde. Les plafonds sont en mémoire : valables pour une instance (5.4).

### 2.6 Réponses compactes

Décision : **JSON compact, sans indentation, élagué**, en un seul bloc texte (`src/format.ts`).

| Fonction | Rôle |
| --- | --- |
| `prune(value, drop?)` | Retire récursivement `null`, chaînes vides, tableaux et objets vides, et les clés listées dans `drop` (champs obsolètes, techniques, ou retirés par minimisation des données personnelles) |
| `stripHtml` / `deepStripHtml` | Convertit le HTML en texte en conservant les paragraphes ; `deepStripHtml` ne touche que les chaînes contenant des balises |
| `json(data, note?)` | Sérialise ; préfixe une note (avertissement juridique) ; tronque au-delà de 25 000 caractères avec un message qui invite à réduire la requête |
| `window(text, offset, 20_000)` | Découpe un texte long ; renvoie `suite` : « Texte de N caractères ; extrait a–b. Rappeler avec debut=b pour la suite. » |
| `readOnly` | Annotations communes (3.3) |

Réductions propres à une API : ne garder que la période Sirene en cours sauf `historique=true` (`trimPeriods`), ne garder que les compléments vrais ou renseignés de l'Annuaire des entreprises (`compact`), tronquer les descriptions de jeux de données (`trunc`).

### 2.7 Authentification OAuth client credentials avec cache

Gabarit pour un fournisseur d'API qui délivre des jetons machine (`src/piste.ts`) :

- jeton demandé en `POST` form-urlencoded (`grant_type=client_credentials`, `client_id`, `client_secret`, `scope`) ;
- **cache par jeu d'identifiants**, clé = SHA-256 de l'environnement, de l'identifiant et du secret (le secret n'est jamais une clé de `Map` en clair) ; renouvellement 30 s avant expiration ; cache borné à 1 000 entrées ;
- `pisteRequest()` renouvelle le jeton **une fois** sur 401, puis abandonne ;
- message dédié sur `invalid_client` (identifiants de bac à sable utilisés en production, ou l'inverse).

Le cache est partagé entre les requêtes HTTP du même utilisateur en distant, ce qui évite un aller-retour OAuth par appel d'outil.

---

## 3. Conception des outils

### 3.1 Nommage

`<module>_<verbe ou objet>`, en français, en snake_case : `bofip_rechercher`, `bofip_document`, `sirene_unite_legale`, `legifrance_table_matieres`. Le préfixe regroupe les outils d'une même API, évite les collisions avec d'autres serveurs connectés à Claude et sert dans l'outil de statut (`outils: "sirene_*"`). Le serveur de statut est préfixé par le nom du serveur (`apis_publiques_statut`).

### 3.2 Descriptions

Une description répond à quatre questions, dans cet ordre : ce que fait l'outil, ce qu'il renvoie, un exemple de paramètres, **quand utiliser un autre outil**. Exemple (`src/tools/sirene.ts`) :

```
"Recherche multicritère dans le répertoire Sirene (syntaxe INSEE). " +
"Variables non historisées : `siren:3*` (...). Variables historisées entourées de periode() : (...). " +
"Pour une recherche simple par nom, préférer entreprises_rechercher (sans quota)."
```

Autres règles appliquées :

- signaler le périmètre réel quand le nom est trompeur (« CETAT : Conseil d'État ET cours administratives d'appel », `src/tools/legifrance.ts`) ;
- indiquer l'outil qui fournit un identifiant attendu (« Les identifiants de codes s'obtiennent avec legifrance_lister_codes ») ;
- `.describe()` sur chaque paramètre non évident, avec format (`AAAA-MM-JJ`) et exemple ;
- contraintes dans le schéma plutôt que dans le texte : `regex(/^\d{9}$/)`, `min`, `max`, `enum`, `startsWith("LEGIARTI")` ;
- valeurs par défaut prudentes (`par_page` 5 à 10) pour limiter la taille des réponses.

Le champ `title` porte un libellé lisible (« Sirene : unité légale (SIREN) ») affiché par les clients.

### 3.3 Annotations

Toutes les API du dépôt sont en lecture seule ; un objet commun est passé à chaque outil :

```ts
export const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;
```

Pour une API en écriture, définir les annotations outil par outil ; ne jamais réutiliser `readOnly` par commodité.

### 3.4 Pagination

Reprendre le paramètre de l'API (page, offset, `debut`, `decalage`) sous un nom français cohérent, et renvoyer systématiquement un champ `suite` qui dit comment obtenir la page suivante :

```ts
...(header?.total && fin < header.total ? { suite: `Rappeler avec debut=${fin}` } : {}),
```

Toujours renvoyer `total` quand l'API le fournit. Pour un texte unique trop long (décision, publication), utiliser `window()` et le paramètre `debut` (2.6). Pour les réponses de consultation au format variable (Légifrance), la fenêtre s'applique au JSON sérialisé.

Cas particulier : quand l'API ne trie pas par pertinence, reclasser localement une fenêtre de résultats et paginer dans cette fenêtre (BOFiP, 8.2).

### 3.5 Avertissements juridiques intégrés aux réponses

Quand une contrainte légale pèse sur la réutilisation des données, l'outil la signale **dans la réponse**, au moment où elle s'applique, plutôt que dans la seule description. Exemple Sirene (`src/tools/sirene.ts`) :

```ts
const NOTE_DIFFUSION =
  "Unités en diffusion partielle (statutDiffusion = P, art. R123-232-1 C. com.) : informations personnelles à ne pas rediffuser intégralement ni utiliser à des fins de prospection.";
const out = (data: unknown) => json(prune(data), hasPartial(data) ? NOTE_DIFFUSION : undefined);
```

Même logique de minimisation en amont : la date de naissance des dirigeants est retirée des réponses de l'Annuaire des entreprises (`DROP`, `src/tools/entreprises.ts`). La référence citée dans l'avertissement doit avoir été vérifiée à la source (1.5).

### 3.6 Gabarit d'outil

```ts
server.registerTool(
  "module_rechercher",
  {
    title: "Module : rechercher",
    description: "Ce que fait l'outil. Ce qu'il renvoie. Ex. q='…'. Détail : module_document.",
    inputSchema: z.strictObject({
      q: z.string().min(2).describe("Termes recherchés"),
      page: z.number().int().min(1).default(1),
      par_page: z.number().int().min(1).max(25).default(10),
    }),
    annotations: readOnly,
  },
  async (a, ctx) => {
    const d = await request<{ total: number; results: unknown[] }>(`${BASE}/search`, {
      service: SERVICE,
      query: { q: a.q, page: a.page, per_page: a.par_page },
      signal: ctx.mcpReq.signal,          // annulation propagée à l'API
    });
    const fin = (a.page - 1) * a.par_page + d.results.length;
    return json(prune({ total: d.total, resultats: d.results, ...(fin < d.total ? { suite: `Rappeler avec page=${a.page + 1}` } : {}) }));
  },
);
```

---

## 4. Distribution locale

Trois voies, par ordre de préférence : installeur sans prérequis qui déclare le serveur dans Claude Desktop et Claude Code avec des identifiants dans le trousseau du système (4.1, 4.2) ; bundle `.mcpb` pour Claude Desktop seul, en dépannage (4.3) ; installation depuis les sources pour le développement (4.4). Ne pas cumuler l'installeur et le bundle : les outils apparaîtraient en double.

### 4.1 Installeur sans prérequis (Claude Desktop + Claude Code)

Adapté du skill `app-command-simple` (conçu pour Python et uv) à un serveur Node.js. Paquet `api-publiques-fr-<version>-cli.zip` construit par `packaging/build_cli_bundle.sh` (`npm run pack:cli`) : `app/` (serveur compilé, `package.json`, `package-lock.json`, licence), `install.sh` (macOS, Linux), `install.ps1` (Windows), `LISEZ-MOI.txt`.

| Étape | `install.sh` | `install.ps1` |
| --- | --- | --- |
| Node.js privé | version fixée (LTS), téléchargée sur nodejs.org, **empreinte comparée à `SHASUMS256.txt`**, installée dans le profil (`~/Library/Application Support/<nom>` sur macOS, `$XDG_DATA_HOME` ou `~/.local/share` sous Linux) | idem dans `%LOCALAPPDATA%\<nom>` |
| Serveur | copie dans `app.new`, `npm ci --omit=dev`, puis bascule vers `app` (mise à jour sans état intermédiaire) | idem |
| Commandes | lanceurs `~/.local/bin/<nom>-config`, `-register-claude`, `-mcp-server` pointant sur le Node privé ; ajout au PATH dans les fichiers de profil du shell | fichiers `.cmd` dans `%LOCALAPPDATA%\<nom>\bin`, ajouté au PATH utilisateur |
| Claude Desktop | `<nom>-register-claude` écrit l'entrée `mcpServers` (sauvegarde `.bak`, autres serveurs et réglages conservés), **sans aucune clé** | idem |
| Claude Code | si `claude` est présent : `claude mcp add-json --scope user <nom> "$(<nom>-register-claude --print)"` ; à défaut, la commande à lancer est affichée | idem, guillemets échappés pour Windows PowerShell 5 |
| Clés | rien n'est demandé par le script ; l'utilisateur lance ensuite `<nom>-config` une seule fois | idem |

Points de conception :

- **aucun droit administrateur, aucun prérequis** : seules nodejs.org et registry.npmjs.org doivent être joignables ;
- **même commande de lancement** pour Claude Desktop et Claude Code (Node privé + `dist/index.js`) : les deux lisent les mêmes identifiants dans le trousseau, saisis une seule fois ;
- **réexécutable** : relancer le script met à jour Node (si la version change) et le serveur ; la désinstallation est affichée en fin de script ;
- `install.ps1` est enregistré en **UTF-8 avec BOM** (sans BOM, Windows PowerShell 5.1 lit mal les accents) ; `build_cli_bundle.sh` vérifie la présence du BOM et des fichiers attendus, puis affiche l'empreinte SHA-256 du paquet ;
- essai isolé sans toucher au poste : `HOME=$(mktemp -d) sh install.sh`, puis `claude mcp get <nom>` avec le même `HOME` (état « Connected ») ;
- emplacement de la configuration de Claude Desktop calculé par plateforme (`src/register-claude.ts`) ; sous Linux, `XDG_CONFIG_HOME` vide doit être traité comme absent (opérateur `||`, pas `??`, piège 23).

État de validation : macOS validé le 29/11/2026 (`docs/RECETTE_CONNECTEUR_DISTANT.md`, cas L1 à L3) ; Windows non testé ; Linux testé en conteneur sans trousseau.

### 4.2 Identifiants dans le trousseau du système

`src/keychain.ts`, sur le modèle de serveurs MCP antérieurs du même contributeur : les clés ne sont jamais écrites en clair dans une configuration (Claude Desktop, Claude Code, fichier `.env`).

- bibliothèque `@napi-rs/keyring` (Keychain macOS, gestionnaire d'identifiants Windows, Secret Service Linux), en **dépendance facultative chargée dynamiquement** (`await import(...)`) : absente (bundle `.mcpb`, conteneur), le serveur se rabat sur les variables d'environnement ; elle est déclarée `--external` dans la construction esbuild du bundle ;
- un service (`api-publiques-fr`), une entrée par identifiant ;
- **priorité** : variable d'environnement renseignée, sinon trousseau ; la source est indiquée au démarrage et par `afficher` ;
- **Linux** : le magasin Secret Service est exigé ; le repli `keyutils` de la bibliothèque est en mémoire et ne survit pas au redémarrage (il ne sert qu'aux tests, variable `APF_KEYRING_STORE`) ; sans Secret Service, l'installeur conseille gnome-keyring ou KWallet ;
- commande `<nom>-config` (`src/cli-config.ts`) : `definir` (assistant, saisie masquée, Entrée = conserver, « - » = supprimer), `afficher` (valeurs masquées aux 4 derniers caractères, avec leur source), `tester` (même test réel que la page de connexion distante, `src/remote/check.ts`), `supprimer` ;
- tests sans trousseau réel : `scripts/test-keychain.ts` injecte un trousseau simulé en mémoire (`__setKeyringForTests`) ;
- **page de connexion locale** (depuis la 0.4.0, `src/local/page-locale.ts`) : même présentation à onglets que la page distante, servie sur 127.0.0.1, port aléatoire, jeton à usage unique, 5 minutes ; ouverte par `<nom>-config` ou par l'outil `apis_publiques_identifiants` ; enregistrement dans le trousseau, clés appliquées sans redémarrer Claude. Test : `scripts/test-page-locale.ts` (contrôles `Host`, jeton, `Origin`).

### 4.3 Bundle `.mcpb` (Claude Desktop seul, dépannage)

Depuis la version 0.3.2, le bundle sert de solution de dépannage : ses identifiants sont saisis dans le formulaire de l'extension et conservés par Claude Desktop, pas dans le trousseau, et ne sont donc pas partagés avec Claude Code.

Source : spécification MCPB `MANIFEST.md` (dépôt modelcontextprotocol/mcpb), manifest 0.3. Fichier : `mcpb/manifest.json`.

Points de conception :

- `server.type: "node"`, `entry_point: "server/index.js"`, `mcp_config.args: ["${__dirname}/server/index.js"]` ;
- `user_config` : un champ par identifiant, tous `required: false` (module désactivé si vide) ; `sensitive: true` pour les secrets (champ masqué, stockage sécurisé par l'application), `false` pour un identifiant public (Client ID) ; un booléen pour le bac à sable ;
- `mcp_config.env` relie chaque variable à `${user_config.x}`. Un champ non rempli peut arriver **vide ou sous forme du gabarit non substitué** : `env()` traite les deux comme absents (2.3). Un booléen arrive en chaîne (`"true"` / `"false"`) ;
- `tools` : liste déclarative affichée à l'installation, à tenir synchronisée avec les outils réellement enregistrés ;
- `long_description` : modules libres, modules à clé, où obtenir les clés, mention d'indépendance vis-à-vis des administrations ;
- `compatibility.runtimes.node` aligné sur `engines` de `package.json`.

Construction (`scripts/build-mcpb.sh`, `npm run pack:mcpb`) :

```bash
npx esbuild src/index.ts --bundle --platform=node --target=node20 --format=esm \
  --banner:js="import { createRequire } from 'module'; const require = createRequire(import.meta.url);" \
  --external:@napi-rs/keyring --outfile=mcpb/build/server/index.js
npx mcpb validate mcpb/build/manifest.json
npx mcpb pack mcpb/build "dist/api-publiques-fr-${VERSION}.mcpb"
```

Un seul fichier JS, sans `node_modules` : bundle léger, pas d'installation de dépendances sur le poste. La bannière `createRequire` est nécessaire pour les dépendances CommonJS embarquées dans un bundle ESM. `mcpb validate` est exécuté avant `pack` et fait échouer la construction.

### 4.4 Depuis les sources

```bash
npm ci && npm run build && npm run config
claude mcp add <nom> -s user -- node "$PWD/dist/index.js"
```

Les identifiants sont lus dans le trousseau ; `-e CLE=...` reste possible (prioritaire) mais écrit la clé en clair dans la configuration de Claude Code.

### 4.5 Releases GitHub

Workflow `.github/workflows/release.yml` :

| Élément | Choix |
| --- | --- |
| Déclencheurs | tag `v*`, ou lancement manuel avec `version`, `target` (SHA complet), `latest`, `replace` |
| Garde-fou | la version demandée doit égaler celle de `mcpb/manifest.json` du commit construit, sinon échec |
| Construction | `npm ci`, `npm run build`, `npm run pack:mcpb`, puis `npm run pack:cli` si le script de paquet existe |
| Artefacts | `.mcpb` et paquet d'installation `-cli.zip`, chacun avec son empreinte `.sha256` |
| Notes | section `## <version>` extraite de `docs/CHANGELOG.md` du commit de lancement |
| Publication | `gh release create`, ou `upload --clobber` si la release existe ; `replace` supprime release et tag avant republication |
| Droits | `permissions: contents: write`, jeton `github.token` |
| Suite | sa réussite déclenche le déploiement (6.2) |
| Actions | `actions/checkout@v5`, `actions/setup-node@v5` (Node 22, cache npm) |

Le paramètre `target` exige un SHA complet : `actions/checkout` n'accepte pas un SHA abrégé.

Versions à synchroniser à chaque publication (aucune n'est dérivée des autres) : `package.json`, `mcpb/manifest.json`, `VERSION` dans `src/server.ts`, User-Agent par défaut dans `src/config.ts`, et une section dans `docs/CHANGELOG.md`.

Lancement depuis une session Claude Code en ligne : le mandataire de la session peut refuser la poussée d'un tag et la suppression d'une branche distante. Lancer alors la release à la main (`workflow_dispatch`, paramètre `version`), qui crée le tag (piège 35).

### 4.6 Application Mac

Depuis la 0.5.0 : application « API publiques françaises » (`macos/`, SwiftUI) avec moteur Node.js embarqué (`src/moteur.ts`, commandes renvoyant du JSON), branchement de Claude Desktop et Claude Code au premier lancement, page de connexion, test des clés, guide intégré. Paquet `.pkg` construit sur un Mac de GitHub (workflow « Application Mac ») et joint à la release. Non signé tant que le compte Apple Developer n'est pas actif : macOS le bloque au premier lancement. Ne pas l'installer en plus de l'installeur (4.1) : elle le remplace dans la configuration de Claude.

---

## 5. Serveur distant pour les connecteurs personnalisés Claude et les autres clients MCP

Le serveur distant permet l'usage depuis claude.ai, Claude Desktop, mobile et Cowork, et depuis tout autre client MCP « Streamable HTTP » (5.10). L'accès est réservé aux personnes munies d'un code d'accès (5.8). Chaque utilisateur s'y connecte avec **ses propres** identifiants d'API. Code : `src/remote/`.

### 5.1 Exigences relevées dans la documentation des connecteurs Claude

Source : documentation Claude sur l'authentification des connecteurs (référencée en tête de `src/remote/oauth.ts`). La spécification MCP elle-même reste à relire à la source (`docs/ROADMAP.md`, point 3).

| Exigence | Mise en œuvre |
| --- | --- |
| Accès refusé faute de jeton : 401 avec `WWW-Authenticate` contenant `resource_metadata` | `requireBearerAuth` sur **tout** appel `/mcp` (jeton obligatoire depuis la 0.10.0, 5.8) |
| Jeton sans les droits requis : 403 `insufficient_scope` (« step-up ») | non utilisé depuis la 0.9.1 : Claude affichait un refus générique au lieu de rouvrir la page (piège 29) |
| Métadonnées de ressource protégée (RFC 9728) | `mcpAuthMetadataRouter` : `/.well-known/oauth-protected-resource…` |
| Métadonnées du serveur d'autorisation (RFC 8414) | même routeur : `/.well-known/oauth-authorization-server` |
| Enregistrement du client : CIMD prioritaire, DCR en repli | `client_id_metadata_document_supported: true` ; `POST /register` (RFC 7591) |
| PKCE S256 obligatoire | `code_challenge_methods_supported: ["S256"]`, refus de toute autre méthode |
| Client public | `token_endpoint_auth_methods_supported: ["none"]` |
| `authorization_code` + `refresh_token` avec rotation | nouveau jeton de rafraîchissement à chaque échange |
| `/token` en `application/x-www-form-urlencoded` | autre type de contenu : 415 |
| URL de rappel de Claude | `https://claude.ai/api/mcp/auth_callback` (déclarée par le client, vérifiée à l'autorisation) |
| Paramètre `resource` | comparé à l'URL `/mcp` sur `/authorize` et `/token` (`invalid_target`) |
| Paramètre `iss` dans la réponse d'autorisation | `authorization_response_iss_parameter_supported: true`, `iss` ajouté à toutes les redirections |

Métadonnées publiées (`src/remote/main.ts`) ; une portée par module protégé (`MODULE_SCOPES`, `src/remote/gate.ts`) :

```ts
const oauthMetadata = {
  issuer, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`,
  registration_endpoint: `${issuer}/register`,
  response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"],
  scopes_supported: ["sirene", "piste", "rne", "offline_access"], client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
};
```

### 5.2 Résolution du client

`resolveClient()` (`src/remote/oauth.ts`) :

- **CIMD** : le `client_id` est une URL https. L'hôte doit figurer dans `CIMD_TRUSTED_HOSTS` (défaut `claude.ai,claude.com`) ; le document est récupéré sans suivre de redirection, en 5 s maximum, limité à 20 000 caractères, mis en cache 10 minutes ; son `client_id` doit égaler son URL ; `redirect_uris` obligatoire. Le libellé affiché à l'utilisateur est l'hôte (vérifiable), pas `client_name` (auto-déclaré).
- **DCR** : le `client_id` émis est lui-même un blob scellé contenant les `redirect_uris` (5.3) ; aucune base de clients.
- **Redirections** : correspondance exacte, sauf sur boucle locale (`localhost`, `127.0.0.1`, `[::1]`) où le port est ignoré (clients en ligne de commande). À l'enregistrement dynamique sont acceptées les URL https, la boucle locale http et les **schémas privés d'applications natives** (RFC 8252, § 7.1 : `cursor://…`, `com.editeur.app:/…`) ; `javascript:`, `data:`, `file:` sont refusés.
- Client ou `redirect_uri` douteux : page d'erreur 400, **jamais de redirection** (RFC 6749, § 4.1.2.1). Les autres erreurs (`response_type`, PKCE, `resource`) sont renvoyées par redirection avec `state` et `iss`.

### 5.3 Conception sans état : jetons scellés

`src/remote/seal.ts`. Le serveur ne stocke rien : les identifiants INSEE / PISTE de l'utilisateur voyagent chiffrés dans ses propres jetons.

- Format : `base64url(IV 12 octets | tag GCM 16 octets | JSON chiffré)`, AES-256-GCM ; le JSON contient `exp`.
- Une clé par usage, dérivée de `SERVER_SECRET` par HKDF-SHA256 (`info = seal:<usage>`) : `client`, `form`, `code`, `access`, `refresh`, `personal` (jeton personnel, 5.10), `cookie`, `admin` (session d'administration, 5.9). Un code d'autorisation ne peut pas être présenté comme jeton d'accès, ni un jeton personnel comme jeton de rafraîchissement.
- `open()` renvoie `undefined` si le jeton est falsifié, d'un autre usage ou expiré ; aucune exception ne remonte.
- `SERVER_SECRET` : au moins 32 octets en base64url (`openssl rand -base64 48`), vérifié au démarrage.

Durées (`TTL`) : formulaire 15 min, code 5 min, accès 1 h, rafraîchissement **30 jours glissants** (90 jusqu'à la 0.9.1), jeton personnel 90 jours non renouvelable, cookie de préremplissage 90 jours, session d'administration 8 h, client DCR 10 ans.

Chaque jeton porte aussi l'**identité du code d'accès** qui l'a obtenu (`u` = identifiant, `k` = début de l'empreinte) et un **identifiant de connexion** (`sid`, conservé lors des rafraîchissements) : la révocation et les limites s'appuient dessus (5.7, 5.8).

Chaîne complète : `/register` scelle le client → `GET /authorize` scelle l'état du formulaire (client, redirection, PKCE, `state`, ressource) dans un champ caché → `POST /authorize` scelle un code contenant les identifiants et un `jti` → `/token` vérifie client, redirection, PKCE et `jti`, puis émet accès et rafraîchissement scellés, avec la portée réellement accordée (modules dont les identifiants ont été fournis, plus `offline_access`) et la date d'autorisation `iat`, conservée lors des rafraîchissements → `verifyAccessToken` ouvre le jeton, **vérifie que son code d'accès est toujours actif**, et place les identifiants dans `authInfo.extra.creds` → `createServer(creds)`.

### 5.4 Limites assumées de la conception sans état

À exposer dans le README et à réexaminer avant tout usage à plus grande échelle :

| Limite | Conséquence | Parade disponible |
| --- | --- | --- |
| Pas de révocation d'un jeton isolé | un jeton ne se révoque qu'avec son code d'accès (effet immédiat depuis la 0.10.0, 5.8) | révoquer ou remplacer le code ; à défaut, révoquer la clé côté fournisseur d'API, ou changer `SERVER_SECRET` (déconnecte tout le monde) |
| Rotation sans invalidation | l'ancien jeton de rafraîchissement reste utilisable après rotation (aucune liste noire) | idem ; une liste de jetons consommés imposerait un stockage partagé |
| Anti-rejeu des codes en mémoire | valable pour une seule instance ; perdu au redémarrage (fenêtre de 5 min) | une instance, ou stockage partagé |
| Limitation de débit, quotas et plafonds amont en mémoire | compteurs par instance, remis à zéro au redémarrage | une instance, ou stockage partagé (feuille de route : déploiement en grappe) |
| Taille des jetons | les identifiants chiffrés allongent les jetons | acceptable pour quelques champs |
| Changement de `SERVER_SECRET` | tous les utilisateurs doivent se reconnecter | conserver le secret dans un coffre |
| Pas de mémoire des clés d'un utilisateur | lors d'une nouvelle autorisation (ajout d'une clé, changement), la page rouverte par Claude ne reçoit pas l'ancien jeton et ne connaît pas les clés déjà saisies : sans précaution, elles sont perdues (anomalie A1, `docs/RECETTE_CONNECTEUR_DISTANT.md`) | cookie scellé dans le navigateur (5.5) et avertissement explicite ; seule parade complète : un compte utilisateur côté serveur |

**Limite structurelle.** Un serveur sans état ne peut pas retrouver les clés d'un utilisateur au moment d'une réautorisation : il ne sait pas qui se connecte. Les connecteurs qui conservent les autorisations d'une connexion à l'autre (par exemple ceux des services Google) s'appuient sur un compte utilisateur tenu par le fournisseur. Pour obtenir ce confort, il faut un compte utilisateur et un stockage chiffré côté serveur, ce qui fait perdre l'avantage « aucune donnée conservée ». Le cookie scellé est un compromis : il ne vaut que pour le navigateur où l'utilisateur s'est connecté.

### 5.5 Page de connexion

`src/remote/pages.ts`, servie par `GET /authorize` :

- en tête, le **champ « Code d'accès »** (5.8), obligatoire sauf si ce navigateur a déjà été vérifié ;
- un onglet par fournisseur d'identifiants (INSEE, PISTE, INPI), chaque champ facultatif, secrets en `type="password"`, `spellcheck="false"` ;
- **gestionnaire de mots de passe du navigateur** pour le couple PISTE : `autocomplete="username"` sur le Client ID, `autocomplete="current-password"` sur le secret ; la clé INSEE reste en `autocomplete="off"` ;
- **préremplissage par cookie scellé** : après chaque autorisation, les clés saisies et l'identité du code d'accès vérifié sont chiffrées (usage `cookie`, 5.3) dans un cookie `HttpOnly; SameSite=Lax; Secure`, chemin `/` (servi à `/authorize` et `/jeton`) ; cookie de session par défaut, 90 jours si la case « Mémoriser mes clés sur ce navigateur » est cochée ; effacé si aucune clé n'est saisie ; à la réouverture, les champs sont préremplis et les clés déjà enregistrées affichées masquées (4 derniers caractères). **Sans cookie**, la page avertit explicitement que le serveur ne conserve pas les identifiants et qu'il faut ressaisir ceux à garder ;
- les modules demandés par Claude (portée de la demande d'autorisation) sont signalés ;
- trois boutons : **Autoriser**, **Tester les identifiants**, **Refuser** (`access_denied`) ;
- rappel des modules disponibles sans identifiant ;
- échappement systématique de toute valeur réinjectée (`esc`) ;
- `noindex`, gabarit responsive, thème clair et sombre (`prefers-color-scheme`), charte graphique du contributeur avec logo et polices servis localement (`public/`, route `/static`) : aucun appel à un service tiers depuis les pages ;
- page d'accueil `/` : accès réservé, URL `/mcp`, procédure pour Claude (dont Team et Enterprise) et pour les autres clients MCP, liste des modules générée depuis le serveur.

### 5.6 Test réel des identifiants

`src/remote/check.ts` : une requête réelle par module avant d'émettre le code (`/informations` Sirene ; jeton PISTE forcé ; appel minimal `/list/code` Légifrance ; `/healthcheck` Judilibre). Chaque résultat a trois niveaux :

| Niveau | Cause | Effet |
| --- | --- | --- |
| `ok` | réponse valide | « Clé acceptée » / « Accès confirmé » |
| `error` | **identifiants refusés** : HTTP 401, 403, ou `invalid_client` | bloque l'autorisation ; le 403 est traduit en procédure (« application non souscrite ou CGU non acceptées ») |
| `warn` | panne ou lenteur du service (5xx, délai) | avertissement « Indisponible » : l'utilisateur peut autoriser, les outils fonctionneront quand le service répondra |

Règle à reprendre : **seule une erreur d'identifiants bloque**. Bloquer sur toute erreur a empêché toute connexion le jour où le point de test de Légifrance renvoyait 500 (anomalie A3, piège 21). Préférer un appel réel minimal à un point de test dédié (`ping`), qui peut être en panne alors que l'API fonctionne.

Le même module sert à la commande locale `<nom>-config tester` (4.2). C'est la seule façon de distinguer « identifiants chargés » et « accès effectif » (2.4).

### 5.7 Durcissement

| Mesure | Mise en œuvre | Raison |
| --- | --- | --- |
| Limitation de débit OAuth et administration | 30 req/min **par IP** sur `/register`, `/authorize`, `/token`, `/jeton` et `/admin` (`RATE_LIMIT_OAUTH`) | empêcher l'usage des pages comme banc d'essai de clés ou de codes |
| Limitation de débit MCP | avant authentification, 600 req/min par IP (`RATE_LIMIT_MCP_IP`) ; après, 120 req/min **par connexion** (`RATE_LIMIT_MCP`, clé = identifiant du code + `sid`) | le trafic de Claude et des autres IA vient de quelques IP partagées : une limite par IP basse bloquerait tout le monde ; la clé par connexion distingue les membres d'une organisation qui partagent un code |
| Quota journalier | 2 000 appels d'outils par connexion et par jour, remis à zéro à minuit heure de Paris (`QUOTA_JOUR`) ; dépassement : erreur JSON-RPC lisible par l'IA | borner un usage intensif ou automatisé |
| Plafonds amont | 2.5 | protéger les quotas par IP partagés par tous les utilisateurs |
| Réponse de limitation | 429 + `Retry-After: 60` | comportement attendu par les clients |
| Contrôle `Origin` | `originValidation([hôte public])` sur `POST /authorize`, `/jeton` et `/admin/*` ; cookie d'administration `SameSite=Strict` | refuser un formulaire soumis depuis un autre site |
| DNS rebinding | `hostHeaderValidation([hôte public, localhost, 127.0.0.1])`, appliqué après la route `/health` | refuser un en-tête `Host` inattendu |
| HTTPS | `PUBLIC_URL` en https obligatoire, http toléré pour `localhost` seulement | jetons et secrets en transit |
| Taille des corps | `express.urlencoded({ limit: "32kb" })` (formulaires OAuth), `express.json({ limit: "4mb" })` (messages MCP) | |
| En-tête `X-Powered-By` | désactivé | ne pas exposer la pile |
| `Cache-Control: no-store` | sur les réponses de `/token` | |
| Journalisation | connexions et jetons délivrés (identifiant du code), appels d'outils (`[appel] identifiant/connexion outil`, sans arguments), actions d'administration, compteur de codes refusés ; jamais d'en-tête `Authorization`, de code, de clé ni d'adresse IP | détection d'abus, traçabilité des actions d'administration |
| Conteneur | utilisateur `node` (non-root), compatible système de fichiers en lecture seule | |

Point à vérifier lors du déploiement : `app.set("trust proxy", true)` fait confiance à tout `X-Forwarded-For` ; derrière un hébergeur, restreindre au nombre de mandataires connus, sinon la limite par IP des pages OAuth est contournable.

### 5.8 Accès réservé : codes d'accès

Depuis la 0.10.0, le serveur n'est plus ouvert : **tout appel `/mcp` exige un jeton** (`initialize` et outils libres compris), et un jeton n'est délivré qu'après saisie d'un **code d'accès** valide, vérifié **avant** tout test d'identifiants (la page ne sert plus de banc d'essai de clés). Code : `src/remote/access.ts`.

| Élément | Choix |
| --- | --- |
| Format du code | `APF-XXXX-XXXX-XXXX-XXXX`, 16 caractères dans un alphabet sans caractères ambigus (80 bits) ; saisie tolérante (casse, espaces, tirets ignorés) |
| Conservation | empreinte SHA-256 du code normalisé, jamais le code ; comparaison en temps constant |
| Identifiant | `prenom.nom`, adresse électronique ou `org.nom` (code commun aux membres d'une organisation) ; minuscules sans accent, `. _ - @ +`, 64 caractères |
| Rôles | `user` ou `admin` (accès à la page d'administration, 5.9) |
| Validité | révocation, remplacement (nouvelle empreinte pour le même identifiant) et date d'expiration, **effet immédiat** : chaque jeton porte `u` et `k` (5.3), refusés dès que le couple n'est plus actif ; le rafraîchissement aussi est refusé |
| Deux sources | administrateurs fixes `ADMIN_CODES` (variable secrète, toujours valables, même si le stockage est indisponible) ; codes gérés depuis `/admin` (stockage 5.9) |
| Code d'organisation | une seule saisie à diffuser, mais révocation pour tous à la fois ; chaque membre garde sa propre connexion (`sid`), ses propres clés et ses propres limites |
| Jetons antérieurs | les jetons émis avant la 0.10.0 ne portent pas de code : refusés, y compris au rafraîchissement ; chaque utilisateur se reconnecte une fois |

Historique utile : de la 0.3 à la 0.9, une « connexion à la demande » laissait les outils libres sans jeton et répondait 401 (outil protégé sans jeton) puis 403 `insufficient_scope` (jeton sans la clé du module) pour déclencher la connexion dans Claude. Le 403 a été abandonné en 0.9.1 (piège 29), puis l'accès anonyme en 0.10.0 : un serveur public relaie gratuitement des API dont les quotas sont comptés par IP, et la page de connexion testait des clés pour n'importe qui.

Organisations Team / Enterprise : tout outil ajouté après le réglage des permissions par l'administrateur n'a pas de permission tant qu'il n'est pas réglé (anomalie A2, piège 22). Le signaler dans le journal des versions à chaque ajout d'outil.

### 5.9 Page d'administration et stockage des codes

`/admin` (`src/remote/admin.ts`) : gestion des codes depuis un navigateur, sans terminal ni GitHub.

- connexion par un code de rôle `admin` ; session scellée de 8 h (cookie `Path=/admin; HttpOnly; SameSite=Strict`) ; refus journalisés ;
- **créer** (identifiant, type personne ou organisation, rôle, note, expiration) : le code s'affiche **une seule fois**, avec un **message prêt à envoyer** (URL, marche à suivre pour Claude, Team et les autres IA) ;
- **remplacer**, **révoquer**, **réactiver** (nouveau code), **supprimer** (codes révoqués ou expirés) ; confirmation avant chaque action ;
- suivi en mémoire : dernier appel, appels du jour, connexions distinctes par code (depuis le dernier redémarrage) ;
- état du stockage affiché (lu, relu chaque minute, ou en erreur avec la dernière liste conservée).

Stockage (`src/remote/store.ts`), interface `read()` / `write()` :

| Implémentation | Usage | Points notables |
| --- | --- | --- |
| Scaleway Secret Manager | production (`CODES_SCW_SECRET_KEY`, `CODES_SCW_PROJECT_ID`, `CODES_SCW_REGION`, `CODES_SECRET_NAME`) | un secret `api-publiques-fr-codes`, créé au premier écrit (`type: opaque`) ; une version par modification (`disable_previous`), la précédente supprimée (chaque version stockée est facturée) ; lecture de `latest_enabled` ; en-tête `X-Auth-Token` ; clé d'API dédiée limitée à Secret Manager |
| Fichier JSON | développement, auto-hébergement (`CODES_FILE`) | écriture atomique (fichier temporaire puis renommage), droits 600 |
| Aucun | — | seuls les administrateurs fixes existent ; `/admin` l'indique |

Les modifications sont sérialisées et partent de la version stockée la plus récente (lecture, modification, écriture, puis application en mémoire). En cas de panne du stockage, la dernière liste lue reste appliquée ; à un redémarrage pendant la panne, seuls les administrateurs fixes fonctionnent.

Coût constaté (tarifs Scaleway relevés le 11/12/2026, région Paris) : relecture chaque minute, soit environ 43 200 accès par mois à 0,03 € les 10 000, et une version stockée à 0,04 € par mois : environ 0,17 € par mois.

Les chemins et champs de l'API Secret Manager ont été vérifiés sur le SDK Go officiel (`scaleway-sdk-go`, `api/secret/v1beta1/secret_sdk.go`) : le site de documentation Scaleway refuse les lecteurs automatiques.

### 5.10 Autres IA et clients MCP

| Client | Parcours |
| --- | --- |
| Avec OAuth (découverte RFC 9728 / 8414, DCR ou CIMD, PKCE) | même parcours que Claude : le client ouvre la page de connexion, l'utilisateur saisit le code d'accès et ses clés |
| Sans OAuth (en-tête fixe seulement) | **jeton personnel** créé sur `/jeton` (même formulaire : code d'accès, clés), affiché une seule fois, valable 90 jours, non renouvelable ; déclaré en `Authorization: Bearer <jeton>` ; révoqué avec son code |

CIMD n'est accepté que pour les hôtes de `CIMD_TRUSTED_HOSTS` (récupération d'URL arbitraires évitée) ; les autres clients passent par l'enregistrement dynamique. Les instructions du serveur sont transmises à tous les clients ; leur prise en compte dépend de l'IA.

### 5.11 Mise en place et exploitation

1. Choisir un code administrateur (16 lettres ou chiffres aléatoires au moins) ; secret GitHub `ADMIN_CODES` : une ligne `identifiant:code` par administrateur fixe. Le workflow en calcule les empreintes ; le conteneur ne reçoit jamais le code en clair (6.2).
2. Clé d'API Scaleway limitée à Secret Manager ; secret GitHub `CODES_SCW_SECRET_KEY`.
3. Secret GitHub `SERVER_SECRET` (64 lettres ou chiffres) pour une clé de scellement stable (6.2, piège 33).
4. Déployer ; se connecter sur `/admin` ; créer un code par personne (ou par organisation) ; envoyer le message préparé.
5. Vérifier dans Secret Manager l'apparition du secret de stockage au premier code créé.

---

## 6. Déploiement

### 6.1 Image Docker

`Dockerfile`, deux étapes sur `node:22-alpine` :

1. construction : `npm ci`, `npx tsc` ;
2. exécution : `npm ci --omit=dev`, puis **suppression de npm et npx** de l'image finale (inutiles à l'exécution, source fréquente d'alertes de vulnérabilité), copie de `dist/` et de `public/` (logo, polices), `USER node`, `EXPOSE 8080`, `HEALTHCHECK` sur `/health`, `CMD ["node", "dist/remote/main.js"]`.

`.dockerignore` exclut `node_modules`, `dist`, `mcpb`, `.git`, `*.mcpb`.

Variables d'exécution :

| Variable | Obligatoire | Rôle |
| --- | --- | --- |
| `PUBLIC_URL` | oui | URL publique HTTPS, sans `/mcp` |
| `SERVER_SECRET` | oui | clé de scellement (secret, ≥ 32 octets en base64url) |
| `ADMIN_CODES` | oui en pratique | codes administrateurs fixes : `identifiant:empreinte` (ou `identifiant:code`), séparés par des virgules (5.8) |
| `CODES_SCW_SECRET_KEY`, `CODES_SCW_PROJECT_ID` (ou `CODES_FILE`) | non | stockage des codes gérés depuis `/admin` (5.9) |
| `PORT` | non | 8080 |
| `CIMD_TRUSTED_HOSTS` | non | `claude.ai,claude.com` |
| `RATE_LIMIT_OAUTH`, `RATE_LIMIT_MCP`, `RATE_LIMIT_MCP_IP` | non | 30, 120 et 600 |
| `QUOTA_JOUR` | non | 2000 |
| `GIT_SHA` | non | commit déployé, renvoyé par `/health` (`commit`, défaut `local`) pour vérifier le déploiement |

La terminaison TLS est assurée par l'hébergeur ou un mandataire inverse. Contraintes héritées de 5.4 : **une seule instance** tant que l'anti-rejeu et la limitation de débit sont en mémoire.

`/health` renvoie `{ ok, version, commit }` et est déclarée **avant** le contrôle de l'en-tête `Host` : les sondes de l'hébergeur appellent l'adresse interne du conteneur, pas le nom public (`src/remote/main.ts`).

### 6.2 Déploiement automatisé vers Scaleway Serverless Containers

Workflow `.github/workflows/deploy-scaleway.yml` ; procédure de mise en place dans le `README.md` (« Déploiement automatique sur Scaleway »). Sources citées en tête du workflow : documentation de la CLI Scaleway (`container.md`, `registry.md`), action `scaleway/action-scw`, pages Scaleway sur la poussée d'images, les limites des conteneurs et les domaines personnalisés. Le site de documentation Scaleway refuse les lecteurs automatiques (403) : la documentation a été lue dans les dépôts officiels `scaleway/docs-content` (fichiers `.mdx`), `scaleway/scaleway-cli` (`docs/commands/container.md`, `registry.md`, `cookbook.md`) et `scaleway/action-scw`.

**Déclencheurs** : lancement manuel, ou fin **réussie** du workflow `Release` (`workflow_run`, condition `conclusion == 'success'`). Après une release, si les secrets Scaleway ne sont pas configurés, le workflow émet un avertissement et ignore toutes les étapes (sortie `ok=false`) au lieu d'échouer ; lancé à la main, il échoue. Le code extrait est celui de la release (`workflow_run.head_sha`). `concurrency` sans annulation : deux déploiements ne se chevauchent pas. Droits GitHub : `contents: read`.

**Configuration GitHub** (noms seulement) :

| Type | Nom | Rôle |
| --- | --- | --- |
| Secret | `SCW_ACCESS_KEY`, `SCW_SECRET_KEY` | clé d'API d'une application IAM dédiée, limitée à Container Registry et Serverless Containers sur le projet |
| Secret | `SCW_DEFAULT_PROJECT_ID`, `SCW_DEFAULT_ORGANIZATION_ID` | projet et organisation cibles |
| Secret | `ADMIN_CODES` (obligatoire) | une ligne `identifiant:code` par administrateur fixe ; le workflow calcule les empreintes ligne par ligne (identifiant mis en minuscules, guillemets et préfixe `ADMIN_CODES=` tolérés) et signale une ligne invalide par son numéro et la nature du défaut, jamais sa valeur |
| Secret | `CODES_SCW_SECRET_KEY` (recommandé) | clé d'API limitée à Secret Manager (5.9) ; absente, `/admin` ne peut pas créer de codes |
| Secret | `SERVER_SECRET` (recommandé) | clé de scellement stable ; absente, elle est générée par le workflow et réécrite (déconnexion de tous) chaque fois que les variables secrètes doivent l'être |
| Variable | `PUBLIC_URL` (facultative) | domaine personnalisé ; à défaut, domaine fourni par Scaleway |

La première étape vérifie la présence des quatre secrets (échec explicite en lancement manuel, déploiement ignoré après une release, voir ci-dessus).

**Étapes** :

| # | Étape | Points notables |
| --- | --- | --- |
| 1 | CLI Scaleway | `scaleway/action-scw@v0`, configuration exportée pour les étapes suivantes |
| 2 | Registre privé | créé s'il n'existe pas (`is-public=false`), région `fr-par` ; image étiquetée par les 12 premiers caractères du commit |
| 3 | Construction | `docker build` |
| 4 | Contrôle de sécurité | Trivy sur l'image : vulnérabilités `HIGH` et `CRITICAL` **corrigeables** bloquantes (`--ignore-unfixed --exit-code 1`) |
| 5 | Poussée | `docker push` |
| 6 | Espace de conteneurs | créé s'il n'existe pas ; attente de l'état `ready` (5 min maximum) |
| 7 | Conteneur | inventaire des conteneurs de l'espace ; à la création : `min-scale=1 max-scale=1` (une instance permanente, cf. 5.4), `memory-limit-bytes=0.256GB`, `mvcpu-limit=140`, port 8080, `https-connections-only`, `enable-default-public-endpoint=true`, sonde complète (`liveness-probe.http.path=/health`, `failure-threshold=3`, `interval=30s`, `timeout=5s`), et variables secrètes (`SERVER_SECRET` du secret GitHub ou généré, `ADMIN_CODES` en empreintes, `CODES_SCW_SECRET_KEY`) ; arrêt si la création échoue ; **attente de sortie des états transitoires** (`creating`, `pending`, `updating`, `deleting`) ; lecture de l'adresse dans `public_endpoint` ; puis, à chaque passage, mise à jour de l'image, de la mémoire, du CPU, de la sonde, de `PUBLIC_URL`, `GIT_SHA` et `CODES_SCW_PROJECT_ID` ; **variables secrètes renvoyées seulement si l'une manque ou a changé**, et alors toutes ensemble (une mise à jour qui en mentionne une remplace la liste entière, piège 32) : comparaison des valeurs aux empreintes argon2id renvoyées par l'API (`argon2-cffi`) ; contrôle final de la présence de `SERVER_SECRET` |
| 8 | Vérification | `/health` doit renvoyer le commit **et la version** attendus (15 min maximum, redéploiement forcé une fois à 3 min ; Scaleway applique la configuration, donc `GIT_SHA`, avant la nouvelle image, piège 31) ; `initialize` et un outil libre sans jeton doivent répondre 401 ; `/jeton` et `/admin` doivent répondre 200 ; `/.well-known/oauth-protected-resource/mcp` doit annoncer `resource = <URL>/mcp` ; en cas d'échec, état, message d'erreur et journal du conteneur (15 dernières minutes) affichés ; résumé de l'exécution avec l'URL à saisir dans Claude |

Toutes les étapes s'exécutent avec `bash -eo pipefail` : une commande `scw` en échec dans un tube arrête l'étape.

**Premier démarrage en erreur, attendu** : `PUBLIC_URL` n'est connue qu'une fois le conteneur créé (adresse attribuée par Scaleway). Le premier démarrage s'arrête donc sur « PUBLIC_URL et SERVER_SECRET sont requis » ; la mise à jour qui suit renseigne `PUBLIC_URL` et relance le conteneur.

**Résultat** : premier déploiement réussi le 28/11/2026, après quatre corrections consignées dans `docs/SOURCES.md` (écarts 7 à 10, repris en section 8, pièges 17 à 20). L'adresse publique attribuée par Scaleway figure dans le résumé de l'exécution ; l'URL à saisir dans Claude est `https://<adresse-attribuée>/mcp` (ou `https://mcp.exemple.fr/mcp` avec un domaine personnalisé).

Choix à retenir pour un autre serveur :

- **idempotence** : chaque ressource est recherchée par nom avant création ; le même workflow sert au premier déploiement et aux suivants ;
- **secret de scellement stable** : conservé dans un secret GitHub (la conception initiale, secret créé côté hébergeur et connu de personne, ne résiste pas à une réécriture des variables secrètes, piège 32) ; le changer déconnecte tous les utilisateurs ;
- **codes administrateurs en empreintes** : le workflow hache, l'hébergeur ne voit jamais les codes ;
- **vérification par commit** (`GIT_SHA` dans `/health`) plutôt que par simple disponibilité : détecte un conteneur resté sur l'ancienne image ;
- **contrôle de la découverte OAuth** après déploiement, puisque `PUBLIC_URL` conditionne `issuer` et `resource`.

Domaine personnalisé : créer chez le registraire un enregistrement DNS CNAME du sous-domaine vers l'adresse Scaleway du conteneur, renseigner la variable `PUBLIC_URL`, relancer le workflow. Le workflow **rattache lui-même le domaine** : il vérifie le CNAME (`dig` sur un résolveur public ; à défaut, erreur indiquant l'enregistrement exact à créer), crée le domaine sur le conteneur s'il n'existe pas, puis attend l'état `ready` du certificat TLS (10 minutes maximum). Changer d'URL publique invalide les connexions existantes (la ressource est inscrite dans les jetons) : chaque utilisateur se reconnecte.

Points de vigilance : l'image Trivy (`aquasec/trivy:latest`) et l'action (`scaleway/action-scw@v0`) ne sont pas épinglées sur une version exacte ; les épingler (version ou SHA) pour un déploiement reproductible.

Exploitation : workflow « Surveillance » (`/health` toutes les 30 minutes, issue GitHub ouverte en cas de panne et fermée au rétablissement) ; workflow « Diagnostic Scaleway » en lecture seule (état, configuration sans valeurs, domaine, images, journal du conteneur) ; journal du serveur (démarrage, état et mémoire chaque heure, arrêt, erreur imprévue). Un déploiement dont le conteneur refuse de démarrer laisse l'**ancienne révision en service** : le diagnostic donne le message d'erreur exact (`error_message`, journal).

Restent hors workflow : retour arrière (relancer le workflow sur un commit antérieur par une release, ou mettre à jour l'image à la main), `npm run e2e:remote` contre l'URL publique, recette dans claude.ai (`docs/ROADMAP.md`, point 2).

---

## 7. Tests

### 7.1 Smoke test stdio

`scripts/smoke.ts`, `npm run build && npm run smoke` :

- démarre le serveur compilé en stdio avec le client MCP officiel, comme Claude ;
- vérifie la présence des outils attendus, puis appelle chaque outil avec une assertion sur le contenu (`/BOI-/`, `/"siren"/`…) ;
- enchaîne les appels comme le ferait le modèle (identifiant tiré d'une recherche, puis lecture du document) ;
- reste anonyme (1.6) : recherche d'entreprises par critères (code NAF, département), et le SIREN testé sur Sirene est tiré de ce résultat, jamais écrit en dur ;
- teste les modules à clé seulement si les variables sont présentes, sinon « ignoré » ;
- vérifie qu'une entrée invalide (`par_page: 99`) revient en `isError` ;
- code de sortie 1 au moindre échec.

Le transport stdio du client ne transmet pas tout l'environnement : passer explicitement les identifiants et les variables de mandataire (`HTTPS_PROXY`, `NODE_USE_ENV_PROXY`, `NODE_EXTRA_CA_CERTS`, `NO_PROXY`).

Appel unitaire pour le débogage : `npx tsx scripts/call.ts <outil> '<json>'`.

### 7.2 Test de bout en bout OAuth

`scripts/remote-e2e.ts`, `npm run e2e:remote` contre un serveur lancé avec `PUBLIC_URL=http://localhost:8080` :

0. administration : page `/admin`, refus d'un code faux et d'une action sans session, connexion avec `ADMIN_CODE`, création d'un code personne et d'un code organisation (message prêt à envoyer contrôlé), doublon refusé, code utilisateur refusé sur `/admin` ;
1. sans jeton ou jeton invalide : `initialize`, outil libre et `tools/list` → 401 avec `WWW-Authenticate` ; lecture de `resource_metadata`, PRM, métadonnées AS (S256, CIMD annoncé) ;
2. DCR : https, boucle locale, schéma privé d'application acceptés ; `javascript:` refusé ;
3. autorisation : champ code d'accès présent ; sans code ou code faux, ni test d'identifiants ni autorisation ; clé invalide refusée ; code saisi en minuscules avec espaces accepté ; cookie d'identité, puis reconnexion sur le même navigateur sans ressaisir le code ;
4. jeton : mauvais `code_verifier` refusé, échange valide, **rejeu du code refusé** ;
5. appel MCP authentifié : 32 outils listés, appel réel réussi ; outil à clé sans clé → message du connecteur ; `apis_publiques_identifiants` → marche à suivre ;
6. rafraîchissement : nouveau jeton de rafraîchissement différent du précédent ;
7. jeton personnel `/jeton` : formulaire non accepté par `/authorize`, jeton utilisable en en-tête, refusé comme jeton de rafraîchissement ;
8. code d'organisation accepté ;
9. révocation depuis `/admin` : jeton personnel, jeton OAuth et rafraîchissement refusés **immédiatement** ; réactivation par un nouveau code.

Lancement : `PUBLIC_URL=http://localhost:8080 SERVER_SECRET=… ADMIN_CODES="admin:<code>" CODES_FILE=/tmp/codes.json node dist/remote/main.js`, puis `BASE=http://localhost:8080 ADMIN_CODE=<code> npm run e2e:remote`. Avec `QUOTA_JOUR=3`, le 4e appel d'outil doit renvoyer « Quota journalier atteint ».

Ce script rejoue le parcours de Claude sans dépendre de claude.ai ; il ne remplace pas la recette réelle (parcours CIMD de Claude, carte « Connect »).

Tests unitaires du connecteur local, sans trousseau ni fichier réels :

- `scripts/test-keychain.ts` : priorité environnement / trousseau, écriture et suppression, avec un trousseau simulé ;
- `scripts/test-acces.ts` : codes administrateurs fixes, création, remplacement, révocation, expiration, relecture et panne du stockage, plafond amont partagé ;
- `scripts/test-secret-manager.ts` : stockage Secret Manager contre une imitation locale de l'API (création du secret, versions, lecture, suppression, clé refusée) ;
- `scripts/test-register.ts` : inscription dans une configuration Claude Desktop temporaire (autres serveurs et réglages conservés, sauvegarde `.bak`, aucune clé écrite, retrait), chemins par plateforme dont `XDG_CONFIG_HOME` vide ;
- installeur : essai isolé `HOME=$(mktemp -d) sh install.sh` (4.1).

### 7.3 Recette avec identifiants réels

Modèle : `docs/RECETTE_LEGIFRANCE_JUDILIBRE.md`. Structure :

- en-tête : date, environnement (production / bac à sable, souscriptions), résultat global ;
- périmètre : points restés ouverts ;
- tableau : n°, point testé, outil, paramètres, résultat observé, statut ;
- constats (dont corrections de libellés à reporter) ;
- **limites de la recette** : ce qui n'a pas été testé.

Second modèle, pour le connecteur distant et l'installeur : `docs/RECETTE_CONNECTEUR_DISTANT.md`. Il ajoute un tableau d'**anomalies** (constat, cause, traitement, statut : corrigé, à retester, action administrateur) et des cas par plateforme pour l'installeur (macOS, Windows, Linux). Un cas « à retester après correctif » reste ouvert tant qu'il n'a pas été rejoué dans Claude.

Les résultats attendus du guide utilisateur (« Vérifier l'installation ») servent de tests de non-régression manuels. Vérifier qu'un paramètre est réellement appliqué, pas seulement accepté (ex. comparer l'ordre `PERTINENCE` et `DATE_DESC`). Reporter la synthèse dans `docs/SOURCES.md`.

Données vivantes : les totaux et premiers résultats changent ; consigner la date et ne pas en faire des assertions automatiques.

### 7.4 Contrôle visuel des pages

Les pages HTML du serveur distant (`/`, `/authorize`, `/jeton`, `/admin`, page d'erreur) se contrôlent dans un navigateur sans interface (Playwright, préinstallé dans les environnements cloud) : thème clair et sombre (`colorScheme`), largeur mobile (390 px) et bureau, absence de défilement horizontal, contraste des boutons. Aucun script n'est versionné dans le dépôt ; gabarit :

```ts
import { chromium } from "playwright";
const b = await chromium.launch();
for (const colorScheme of ["light", "dark"] as const)
  for (const width of [390, 1280]) {
    const p = await b.newPage({ colorScheme, viewport: { width, height: 900 } });
    await p.goto("http://localhost:8080/");
    await p.screenshot({ path: `accueil-${colorScheme}-${width}.png`, fullPage: true });
  }
await b.close();
```

Pour `/authorize`, construire l'URL comme dans `scripts/remote-e2e.ts` (client DCR, PKCE).

---

## 8. Pièges rencontrés et contournements

| # | Piège | Constat | Contournement | Source dans le dépôt |
| --- | --- | --- | --- | --- |
| 1 | Chemin Légifrance du swagger | Le swagger référencé déclare `basePath: /dila/legifrance-beta/lf-engine-app`, qui répond 404 en production et en bac à sable ; `/dila/legifrance/lf-engine-app/consult/ping` répond 400 sans jeton, donc existe | Chemin par défaut corrigé, surchargeable (`LEGIFRANCE_BASE_PATH`) | `docs/SOURCES.md` écart 1 ; `src/tools/legifrance.ts` ; `src/config.ts` |
| 2 | BOFiP : champ `contenu` | Les numéros de paragraphe sont collés au texte (« 10À ce titre »), ce qui fausse les citations | Texte reconstruit depuis `contenu_html`, paragraphes marqués « § n » (`bofipText`) | écart 3 ; `src/tools/bofip.ts` |
| 3 | BOFiP : recherche Opendatasoft | `search()` ne trie pas par pertinence | Reclassement local des 100 premiers résultats (mots du titre ×2, Contenu avant Actualité), pagination dans cette fenêtre | écart 6 ; `src/tools/bofip.ts` |
| 4 | Souscription PISTE | Tant que les CGU d'une API ne sont pas acceptées, sa case reste grisée et la souscription n'est pas enregistrée, sans message ; l'appel renvoie 403 | Procédure : CGU d'abord, puis souscription, puis contrôle « API Souscrites » ; message 403 explicite ; test à la connexion | écart 5 ; `docs/GUIDE_UTILISATEUR.md` ; `src/http.ts` ; `src/remote/check.ts` |
| 5 | Fonds Légifrance `CETAT` | Contient aussi les cours administratives d'appel | Libellés corrigés dans la description d'outil et le guide | `docs/RECETTE_LEGIFRANCE_JUDILIBRE.md` ; `src/tools/legifrance.ts` |
| 6 | Recherche d'entreprises depuis un cloud | 429 observés (limite par ASN, 30 req/s, en plus de 7 req/s par IP) | 4 tentatives, `Retry-After` respecté (plafonné à 10 s) | écart 2 ; `src/http.ts` |
| 7 | Sirene 3.11 ou V4 | V4 en bêta depuis le 13/10/2026, officielle mi-2027 ; 3.11 maintenue jusqu'à mi-2028 ; syntaxe multicritère différente en V4 | 3.11 retenue, migration inscrite à la feuille de route | écart 4 ; `src/config.ts` ; `docs/ROADMAP.md` |
| 8 | Identifiants PISTE de bac à sable | Refusés en production et inversement (`invalid_client`) | Case bac à sable, message dédié | `src/piste.ts` |
| 9 | Gabarits MCPB | Champ non rempli transmis vide ou en `${user_config.x}` | `env()` les traite comme absents | `src/config.ts` |
| 10 | Mandataire réseau des sessions cloud | `fetch` de Node ignore `HTTPS_PROXY` par défaut | Node ≥ 22.21 avec `NODE_USE_ENV_PROXY=1` ; transmettre aussi `NODE_EXTRA_CA_CERTS` ; transmettre ces variables au serveur lancé par le client stdio | `README.md` ; `scripts/smoke.ts` ; `scripts/call.ts` |
| 11 | Coupures et hôtes bloqués en session cloud | Coupures intermittentes de connexion ; hôtes d'API refusés tant qu'ils ne sont pas autorisés dans la configuration réseau de l'environnement | Relancer avant de conclure à une panne de l'API ; ajouter les hôtes nécessaires (API, OAuth, spécifications) à l'environnement | constat de session, non consigné dans le dépôt |
| 12 | Clé Judilibre `KeyId` | Le swagger déclare aussi une clé `KeyId` | Non utilisée : le jeton OAuth PISTE suffit | `docs/SOURCES.md` ; `src/tools/judilibre.ts` |
| 13 | Sonde de santé et contrôle `Host` | Les sondes de l'hébergeur appellent l'adresse interne du conteneur : un contrôle `Host` global les rejette | Route `/health` déclarée avant `hostHeaderValidation` | `src/remote/main.ts` |
| 14 | Alertes de vulnérabilité de l'image | npm embarqué dans l'image de base Node déclenche des alertes sans servir à l'exécution | npm et npx supprimés de l'image finale ; Trivy bloquant sur les vulnérabilités corrigeables | `Dockerfile` ; `.github/workflows/deploy-scaleway.yml` |
| 15 | Déploiement « réussi » sur l'ancienne image | Un conteneur peut répondre sur `/health` sans avoir pris la nouvelle image | `GIT_SHA` exposé par `/health`, comparé au commit ; redéploiement forcé une fois | `.github/workflows/deploy-scaleway.yml` |
| 16 | CLI Scaleway : HTTPS seul | L'argument s'écrit `https-connections-only` à la création du conteneur mais `https-connection-only` à la mise à jour | Le workflow ne le passe qu'à la création ; vérifier l'orthographe à chaque nouvel usage | relevé lors de l'écriture du workflow (documentation de la CLI) ; non consigné dans `docs/SOURCES.md` |
| 17 | CLI Scaleway : mémoire | Le format de `memory-limit-bytes` n'est pas précisé ; une valeur en octets est rejetée, seules les unités `G` / `GB` (base 10) sont acceptées ; sans valeur, Scaleway applique 2 048 Mo et 1 000 mvCPU | `0.256GB` (256 Mo), réappliqué à chaque déploiement | `docs/SOURCES.md` écart 7 ; `.github/workflows/deploy-scaleway.yml` |
| 18 | API Scaleway : sonde de santé | Le chemin seul ne suffit pas : `failure-threshold` (3 à 50), `interval` et `timeout` sont exigés | Sonde complète à la création et à chaque mise à jour | écart 8 ; idem |
| 19 | API Scaleway : état `creating` | Une mise à jour juste après la création échoue | Attente de sortie des états transitoires avant mise à jour | écart 9 ; idem |
| 20 | API Containers v1 : adresse publique | L'adresse n'est plus dans `domain_name` mais dans `public_endpoint` (URL complète) ; le point d'accès public par défaut peut être désactivé | Lecture de `public_endpoint`, `enable-default-public-endpoint=true` | écart 10 ; idem |
| 21 | Point de test Légifrance | `/consult/ping` renvoie 500 alors que l'API fonctionne ; la page de connexion, qui bloquait sur toute erreur, empêchait d'autoriser | Test par un appel réel minimal (`/list/code`) ; seule une erreur d'identifiants bloque, une panne est un avertissement | `src/remote/check.ts` ; `docs/RECETTE_CONNECTEUR_DISTANT.md` (A3) |
| 22 | Nouvel outil dans une organisation | Un outil ajouté après le réglage des permissions par outil n'a pas de permission tant que l'administrateur ne l'a pas réglée | Signaler chaque nouvel outil dans le journal des versions ; tous les outils toujours listés pour que le réglage soit possible | `docs/CHANGELOG.md` (0.3.0) ; A2 |
| 23 | `XDG_CONFIG_HOME` vide | Une variable définie mais vide n'est pas « absente » pour `??` : le chemin calculé devient relatif | Utiliser `||` | `src/register-claude.ts` ; `scripts/test-register.ts` |
| 24 | `install.ps1` et accents | Sans BOM UTF-8, Windows PowerShell 5.1 lit les accents de travers | Fichier en UTF-8 avec BOM, contrôlé par `build_cli_bundle.sh` | `install/install.ps1` ; `packaging/build_cli_bundle.sh` |
| 25 | Guillemets et `claude mcp add-json` sous Windows PowerShell 5 | PowerShell 5 retire les guillemets des arguments passés aux exécutables : le JSON arrive invalide | Guillemets échappés (`\"`) si la version est inférieure à 7 | `install/install.ps1` |
| 26 | Trousseau sous Linux | Le repli `keyutils` de `@napi-rs/keyring` est en mémoire et perdu au redémarrage | Exiger Secret Service ; `keyutils` réservé aux tests | `src/keychain.ts` |
| 27 | Bundle `.mcpb` et installeur ensemble | Outils en double dans Claude Desktop | Désactiver l'extension `.mcpb` après l'installeur (message de fin de script) | `install/install.sh` ; `README.md` |
| 28 | Connexion à la demande et résultat `isError` | Une erreur renvoyée par l'outil ne déclenche aucune connexion dans Claude | Contrôle avant le SDK, réponse HTTP 401 avec `WWW-Authenticate` (mécanisme abandonné en 0.10.0 : jeton toujours exigé) | historique, 5.8 |
| 29 | Réautorisation par 403 `insufficient_scope` | Recette du 08/12/2026 : Claude affiche un refus générique au lieu de rouvrir la page de connexion (fonctionnait le 30/11/2026) | Plus de 403 : l'outil répond lui-même par la marche à suivre (reconnecter le connecteur) | `docs/SOURCES.md` écart 21 ; `src/tools/statut.ts` |
| 30 | Serveur ouvert | Un serveur sans contrôle d'accès relaie gratuitement des API dont les quotas sont comptés par IP (épuisables par un seul utilisateur) et sa page de connexion teste des clés pour n'importe qui | Codes d'accès vérifiés avant tout test, jeton exigé partout, limites par connexion, quota journalier, plafonds amont | 5.7, 5.8 ; `src/http.ts` |
| 31 | Scaleway : configuration avant image | Une mise à jour applique les variables (dont `GIT_SHA`) avant la nouvelle image : `/health` peut annoncer le nouveau commit depuis l'ancien code | Vérifier le commit **et** la version renvoyés par le code | `.github/workflows/deploy-scaleway.yml` |
| 32 | Scaleway : variables secrètes remplacées en bloc | Constat du 11/12/2026 : une mise à jour mentionnant une variable secrète remplace toute la liste ; `SERVER_SECRET` a disparu, le conteneur a refusé de démarrer (l'ancienne révision est restée en service). La documentation de la CLI (« seuls les champs présents sont mis à jour ») et celle du SDK v1beta1 (« les variables non mentionnées sont conservées ») ne le laissaient pas prévoir | Variables secrètes renvoyées seulement si l'une manque ou a changé (comparaison aux empreintes argon2id de l'API), et alors toutes ensemble ; contrôle de présence après mise à jour | `docs/SOURCES.md` écart 23 ; `.github/workflows/deploy-scaleway.yml` |
| 33 | Secret de scellement inconnu de tous | Conséquence du piège 32 : un secret généré côté hébergeur et jamais conservé doit être régénéré à chaque réécriture des variables secrètes, ce qui déconnecte tout le monde | Secret GitHub `SERVER_SECRET` facultatif, renvoyé à l'identique | idem |
| 34 | Secret multi-lignes découpé | `ADMIN_CODES` découpé sur les espaces et points-virgules : un code ou une ligne « identifiant : code » est coupé, le serveur refuse de démarrer (« entrée mal formée ») ; un identifiant en adresse électronique était refusé | Lecture ligne par ligne dans le workflow, empreintes calculées avant envoi, `@` accepté, diagnostic par numéro de ligne sans la valeur | idem |
| 35 | Session Claude Code en ligne : poussées restreintes | Le mandataire de la session refuse la poussée d'un tag, la suppression d'une branche distante, et certains appels d'API GitHub en écriture (secrets, renommage de branche) | Release lancée à la main (`workflow_dispatch`) ; suppression et renommage faits dans l'interface GitHub | constat de session |

---

## 9. Liste de contrôle « nouveau serveur MCP »

### Documentation

- [ ] API localisées dans le catalogue `data.gouv.fr/api/1/dataservices/?q=` ; spécification OpenAPI et version relevées.
- [ ] Guides PDF et pages de portail lus (authentification, syntaxe de recherche, quotas).
- [ ] `docs/SOURCES.md` créé : sources datées, limites documentées.
- [ ] Contributeur renseigné (`package.json`, manifest, README) ; exemples anonymes (1.6).
- [ ] Appels exploratoires réels sur chaque point d'accès ; écarts consignés avec contournement.
- [ ] Conditions de réutilisation des données identifiées (données personnelles, licence, CGU).

### Ossature

- [ ] Projet TypeScript strict, ESM, SDK MCP v2, zod v4 ; `engines.node` fixé.
- [ ] `config.ts` : `env()`, configuration statique, type `Credentials`, prédicats `hasX`.
- [ ] `http.ts` repris tel quel (délais, tentatives, messages) ; messages 401/403/429 adaptés aux portails de l'API.
- [ ] `format.ts` repris (prune, HTML → texte, fenêtres, `readOnly`).
- [ ] Authentification du fournisseur isolée (gabarit `piste.ts` si client credentials).
- [ ] `createServer(creds, { allModules })` : modules conditionnels en local, tous les outils listés en distant ; outil de statut.
- [ ] Instructions du serveur : citation des sources, interdiction de compléter une référence.

### Outils

- [ ] Nommage `<module>_<action>` ; `title`, description en quatre points (3.2), `z.strictObject`, contraintes dans le schéma.
- [ ] Pagination avec `total` et `suite` ; fenêtres `debut` pour les textes longs.
- [ ] Champs inutiles retirés (`drop`), données personnelles minimisées, avertissements intégrés aux réponses.
- [ ] Signal d'annulation `ctx.mcpReq.signal` transmis à chaque appel.

### Local

- [ ] `npm run build && npm run smoke` vert, avec et sans identifiants ; jeux de test sans entreprise ni personne nommée (1.6).
- [ ] `mcpb/manifest.json` : `user_config` facultatifs, secrets `sensitive`, liste `tools` à jour ; `npm run pack:mcpb` valide.
- [ ] Trousseau (`keychain.ts`, dépendance facultative, repli sur l'environnement) et commande `<nom>-config` (`definir`, `afficher`, `tester`, `supprimer`).
- [ ] Installeur (`install.sh`, `install.ps1` avec BOM, `build_cli_bundle.sh`) : Node privé vérifié par SHA-256, déclaration dans Claude Desktop et Claude Code sans clé ; essai isolé avec `HOME` vide ; `test-register.ts` et `test-keychain.ts` verts.
- [ ] Installation testée sur chaque plateforme visée (macOS, Windows, Linux avec Secret Service).
- [ ] Bundle `.mcpb` (dépannage) installé et testé dans Claude Desktop.
- [ ] `README.md` (installation, identifiants, variables), `docs/GUIDE_UTILISATEUR.md` (procédure d'obtention des clés, tests attendus, dépannage).

### Distant

- [ ] `src/remote/` repris ; libellés, champs de la page de connexion et `check.ts` adaptés aux identifiants de la nouvelle API.
- [ ] Contexte HKDF (`info`) et nom de ressource propres au nouveau serveur.
- [ ] Accès réservé (`access.ts`) : jeton exigé sur tout `/mcp`, code d'accès vérifié avant tout test de clés, identité du code dans les jetons, révocation immédiate ; page `/admin` et stockage (`store.ts`) ; jeton personnel `/jeton` pour les clients sans OAuth.
- [ ] Anti-abus : limites par connexion, quota journalier, plafonds amont sous les quotas par IP des API libres.
- [ ] Page de connexion : seules les erreurs d'identifiants bloquent ; préremplissage par cookie scellé ou avertissement ; `autocomplete` adapté au gestionnaire de mots de passe.
- [ ] `npm run e2e:remote`, `scripts/test-acces.ts`, `scripts/test-secret-manager.ts` verts.
- [ ] Pages contrôlées visuellement (clair / sombre, mobile / bureau).
- [ ] `trust proxy` ajusté à l'hébergeur ; une seule instance ; `/health` avant le contrôle `Host`.

### Publication

- [ ] Versions synchronisées (`package.json`, manifest, `VERSION`, User-Agent) ; `docs/CHANGELOG.md` complété.
- [ ] Tag `vX.Y.Z` poussé ; release vérifiée (`.mcpb`, `-cli.zip` et leurs `.sha256`).
- [ ] Secrets et variable de déploiement créés (6.2), dont `ADMIN_CODES`, `CODES_SCW_SECRET_KEY`, `SERVER_SECRET` ; applications IAM à droits limités (déploiement ; Secret Manager).
- [ ] Workflow de déploiement vert (pas seulement « ignoré » faute de secrets) : commit et version vérifiés sur `/health`, 401 sur `/mcp` sans jeton, `/jeton` et `/admin` en ligne, métadonnées OAuth cohérentes ; premier code créé sur `/admin` et secret de stockage visible dans Secret Manager.
- [ ] Recette dans claude.ai (ajout du connecteur, connexion avec code d'accès, changement de clé, organisation Team avec code commun et permissions par outil, révocation) consignée sur le modèle de `docs/RECETTE_CONNECTEUR_DISTANT.md`.
- [ ] `docs/ROADMAP.md` : ce qui reste non testé.

---

## 10. Critique des skills utilisés et corrections proposées

Le skill `mcp-builder` a servi de point de départ (structure, SDK v2, annotations, `CHARACTER_LIMIT`). Trois de ses recommandations ont été écartées ou complétées (10.1 à 10.4). Deux autres skills ont été utilisés ponctuellement (10.5, 10.6).

### 10.1 Double format Markdown / JSON

**Recommandation du skill** : paramètre `response_format` (Markdown par défaut, JSON en option) sur chaque outil, avec `structuredContent` et `outputSchema`.

**Constat** : pour des API de référence (textes, décisions, fiches d'entreprise), le Markdown ajoute des titres, listes et libellés sans information supplémentaire, double la logique de chaque outil et ajoute un paramètre que le modèle doit renseigner. Le JSON compact élagué est aussi lisible par le modèle et plus court.

**Retenu** : JSON compact sans indentation, élagué, HTML converti en texte, un seul bloc texte ; pas de `response_format`. `structuredContent` et `outputSchema` ne sont pas utilisés : les réponses des API publiques sont trop variables pour un schéma de sortie utile.

**Correction proposée au skill** : présenter le JSON compact élagué comme option par défaut pour les API de données, le Markdown pour les contenus destinés à être recopiés tels quels ; supprimer l'obligation du double format.

Écart à noter : le skill recommande de rester sous `CHARACTER_LIMIT` en renvoyant moins d'éléments plutôt qu'en tronquant le texte. Le dépôt combine des tailles de page par défaut faibles, des fenêtres `debut` pour les textes longs, et une troncature de dernier recours dans `json()` avec un message explicite. La troncature de dernier recours peut couper un JSON au milieu d'un élément : à remplacer par une réduction du nombre d'éléments si un outil l'atteint en pratique.

### 10.2 Phase d'évaluation à 10 questions « stables »

**Recommandation du skill** : dix questions complexes dont la réponse ne change pas dans le temps, exécutées par un script d'évaluation.

**Constat** : les données des API publiques sont vivantes (nouvelles décisions, textes modifiés, entreprises créées ou cessées, doctrine mise à jour). Une question « stable » doit porter sur des données figées, ce qui ne teste ni la recherche, ni la pagination, ni la version en vigueur. L'évaluation est en outre coûteuse et ne couvre pas le parcours OAuth.

**Retenu** : trois niveaux complémentaires (section 7) : smoke test stdio automatisé à assertions de forme ; test de bout en bout OAuth automatisé ; recette manuelle datée avec identifiants réels, résultats observés et limites.

**Correction proposée au skill** : remplacer la phase 4 par « tests de forme automatisés + recette datée » pour les données vivantes ; conserver l'évaluation à dix questions pour les données figées uniquement ; ajouter un test de bout en bout du serveur d'autorisation pour tout serveur distant.

### 10.3 Absence de section MCPB

**Constat** : le skill cite MCPB comme argument en faveur de TypeScript mais ne décrit ni le manifest, ni `user_config`, ni la construction du bundle. C'est pourtant l'installation la plus rapide pour Claude Desktop seul ; dans ce projet, il est devenu une solution de dépannage derrière l'installeur (4.1), parce qu'il ne partage pas les identifiants avec Claude Code.

**Correction proposée au skill** : ajouter une section reprenant 4.3 : manifest 0.3, `user_config` facultatifs et `sensitive`, valeurs `${user_config.x}` vides ou non substituées à traiter comme absentes, bundle esbuild en un seul fichier avec bannière `createRequire`, `mcpb validate` avant `mcpb pack`, workflow de release.

### 10.4 Compléments utiles

À ajouter également au skill, d'après ce projet :

- modules conditionnels selon les identifiants et outil de statut (2.2, 2.4) ;
- factory `createServer(creds)` partagée stdio / HTTP, identifiants jamais lus depuis l'environnement dans un outil ;
- serveur d'autorisation conforme aux connecteurs Claude (section 5), y compris la limitation de débit par jeton (IP partagées) ;
- contrôle d'accès par codes, administration et révocation sans base de données (5.8, 5.9), et permissions par outil des organisations (2.2) ;
- plafonds communs par service amont pour un serveur partagé (2.5) ;
- identifiants locaux dans le trousseau du système plutôt qu'en variables d'environnement (4.2) ;
- registre des sources et des écarts (1.4).

### 10.5 Skill `app-command-simple`

**Constat** : le skill produit un installeur sans prérequis (scripts `install.sh` et `install.ps1`, déclaration dans Claude Desktop et Claude Code) mais seulement pour un outil Python installé avec uv. Pour ce serveur Node.js, la démarche a été transposée à la main : Node.js privé téléchargé et vérifié à la place d'uv, `npm ci --omit=dev` à la place de l'environnement isolé, lanceurs dans `~/.local/bin` ou `%LOCALAPPDATA%\<nom>\bin`.

**Correction proposée au skill** : ajouter une variante Node.js reprenant 4.1 (version de Node fixée, contrôle `SHASUMS256.txt`, bascule `app.new` → `app`, même commande déclarée dans les deux clients, `install.ps1` en UTF-8 avec BOM, guillemets de `claude mcp add-json` sous PowerShell 5, essai isolé avec `HOME` vide, `XDG_CONFIG_HOME` vide traité comme absent) et une étape trousseau (4.2).

### 10.6 Skill `offre-site-seo-geo-aeo`

**Constat du projet** : utilisé pour la page d'accueil du serveur distant, le skill est dimensionné pour un site complet (arborescence, pages multiples, données structurées, offre de service). Pour une page unique d'installation, l'essentiel du parcours est sans objet.

**Correction proposée au skill** : prévoir un mode « page unique » limité au titre, à la description, aux balises d'indexation (`noindex` le cas échéant), aux données structurées minimales et à la lisibilité par les assistants.
