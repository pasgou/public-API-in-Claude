# Sources documentaires (consultées le 26/11/2026)

Règle du projet : implémentation à partir des seules documentations officielles (URL ou PDF des administrations, ou spécifications qu'elles référencent). Aucun code tiers repris.

## Point d'entrée commun

Catalogue des API de l'État (data.gouv.fr, objets `dataservices`) : `https://www.data.gouv.fr/api/1/dataservices/?q=<nom>` — fournit pour chaque API l'URL de base, l'URL de la spécification OpenAPI et les limites d'usage. Toutes les spécifications ci-dessous ont été localisées par ce moyen.

| API | Spécification utilisée | Version | Auth | Limite documentée |
|---|---|---|---|---|
| Recherche d'entreprises | https://recherche-entreprises.api.gouv.fr/openapi.json | 1.0.0 | aucune | 7 req/s par IP, 30 req/s par ASN, 429 + `Retry-After` |
| Sirene | Swagger 3.11 du portail INSEE (`api-apimanager.insee.fr/portal/environments/DEFAULT/apis/2ba0e549-…/pages/6548510e-…/content`) + pages « Comment interroger l'API Sirene », « Recherche multicritère » | 3.11 | en-tête `X-INSEE-Api-Key-Integration` | 30 req/min (open data) |
| Sirene V4 (non implémentée) | Swagger V4 (`…/apis/e4d83b91-…/pages/55b07575-…/content`) | 4.0.9.0 bêta | idem | idem |
| Légifrance | https://raw.githubusercontent.com/betagouv/api_gouv_swaggers/main/swaggers/api-legifrance-v2.json (référencée par data.gouv.fr) | 1.6.2.5 | OAuth2 PISTE | quotas PISTE |
| Judilibre | https://raw.githubusercontent.com/Cour-de-cassation/judilibre-search/dev/public/JUDILIBRE-public.json (dépôt de la Cour de cassation, référencé par data.gouv.fr) | 1.2.5 | OAuth2 PISTE (le swagger déclare aussi une clé `KeyId`) | quotas par jeton |
| PISTE (auth) | Guide utilisateur PDF : https://piste.gouv.fr/images/com_apiportal/documentation/UserGuide_navigation_FR.pdf (AIFE), § 7.5 et annexe 12.2 | — | `client_credentials`, `scope=openid` | codes 401/403/429 |
| BOFiP | Métadonnées Opendatasoft du jeu `bofip-vigueur` : https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/bofip-vigueur | Explore API v2.1 | aucune | — |
| BODACC | Spécification Explore API v2.1 du portail : https://www.bodacc.fr/api/explore/v2.1/swagger.json ; métadonnées du jeu `annonces-commerciales` ; fiche API et fiche données DILA du 27/03/2026 (https://echanges.dila.gouv.fr/OPENDATA/BODACC/DILA_API-BODACC_Presentation_20260327.pdf, …/DILA_BODACC_Presentation_20260327.pdf) ; avertissement DILA sur les données personnelles (https://echanges.dila.gouv.fr/OPENDATA/AVERTISSEMENT-Donnees_a_caractere_personnel.pdf) ; pages bodacc.fr « Données ouvertes et API » et « API » (consultées le 30/11/2026) | Explore API v2.1 | aucune ; Licence Ouverte 2.0, paternité « bodacc.fr/DILA » | `limit` ≤ 100, `offset + limit` < 10 000 |
| Géoplateforme – géocodage | Guide https://cartes.gouv.fr/aide/fr/guides-utilisateur/utiliser-les-services-de-la-geoplateforme/geocodage/ (modifié le 24/11/2026) + OpenAPI https://data.geopf.fr/geocodage/openapi.yaml ; fiche data.gouv.fr `api-geoplateforme-geocodage` | 1.0.0 | aucune | 50 req/s par IP ; au-delà 429 + `retry-after` (5 s) — page « Limites d'usage » (modifiée le 07/08/2026) |
| Géoplateforme – autocomplétion | Guide https://cartes.gouv.fr/aide/fr/guides-utilisateur/utiliser-les-services-de-la-geoplateforme/autocompletion/ (24/11/2026) + OpenAPI https://data.geopf.fr/geocodage/completion/openapi.yaml | — | aucune | 10 req/s par IP |
| Ratios financiers BCE/INPI | Métadonnées du jeu `ratios_inpi_bce` (DGE) : https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/ratios_inpi_bce — formule de chaque ratio par type de bilan (C/K/S) en codes de la liasse (consulté le 30/11/2026) | Explore API v2.1 | aucune ; Licence Ouverte 2.0 | `limit` ≤ 100 |
| Annuaire de l'administration | Fiches data.gouv.fr « API Annuaire de l'administration et des services publics » et « … compétence géographique des services locaux » ; documentation technique DILA du 06/12/2023 (https://api-lannuaire.service-public.gouv.fr/api/datasets/1.0/api-lannuaire-administration/attachments/documentation_technique_api_annuaire_de_l_administration_pdf/) ; spécification https://api-lannuaire.service-public.gouv.fr/api/explore/v2.1/swagger.json | Explore API v2.1 | aucune ; Licence Ouverte 2.0 | `/records` ≤ 100 résultats |
| BOAMP | Fiche data.gouv.fr « API Bulletin officiel des annonces des marchés publics (BOAMP) » ; spécification https://boamp-datadila.opendatasoft.com/api/v2/swagger.json ; métadonnées du jeu `boamp` | Explore API v2.1 | aucune ; Licence Ouverte 2.0 | `limit` ≤ 100, `offset + limit` < 10 000 |
| data.gouv.fr | https://www.data.gouv.fr/api/1/swagger.json | v1 | aucune en lecture | — |
| API tabulaire | https://tabular-api.data.gouv.fr/api/doc/swagger.json + README officiel `datagouv/api-tabular` (syntaxe des filtres) | 0.4.2 | aucune | `page_size` ≤ 50 |
| Bundle Claude Desktop | Spécification MCPB `MANIFEST.md` (modelcontextprotocol/mcpb) | manifest 0.3 | — | — |

Points d'accès PISTE (annexe 12.2 du guide) : production `https://api.piste.gouv.fr` + `https://oauth.piste.gouv.fr/api/oauth/token` ; bac à sable `https://sandbox-api.piste.gouv.fr` + `https://sandbox-oauth.piste.gouv.fr/api/oauth/token`.

## Écarts constatés entre documentation et service réel

| # | API | Documentation | Constat | Contournement |
|---|---|---|---|---|
| 1 | Légifrance | Le swagger référencé par data.gouv.fr déclare `basePath: /dila/legifrance-beta/lf-engine-app` | Ce chemin répond **404** en production et en bac à sable ; `/dila/legifrance/lf-engine-app/consult/ping` répond 400 (jeton manquant), donc existe | Chemin par défaut `/dila/legifrance/lf-engine-app`, surchargeable par `LEGIFRANCE_BASE_PATH` |
| 2 | Recherche d'entreprises | Limite par ASN signalée comme « probable sur les clouds publics » | 429 observés depuis un conteneur cloud | 4 tentatives, respect de `Retry-After` (plafonné à 10 s) |
| 3 | BOFiP | Le champ `contenu` est présenté comme le texte | Les numéros de paragraphe y sont collés au texte (« 10À ce titre »), ce qui fausse les citations de § | Texte reconstruit depuis `contenu_html`, paragraphes marqués « § n » |
| 4 | Sirene | Page « Comment interroger » de l'API V4 | La V4 est en bêta depuis le 13/10/2026, officielle mi-2027 ; la 3.11 reste maintenue jusqu'à mi-2028 | 3.11 retenue |
| 5 | PISTE | Le guide utilisateur PISTE ne précise pas l'ordre CGU / souscription | Tant que les CGU d'une API ne sont pas acceptées, sa case reste grisée dans l'application et la souscription n'est pas enregistrée, sans message d'erreur ; l'appel renvoie alors 403 | Accepter les CGU (page de consentement) puis cocher les API dans « Modifier l'application » ; contrôler « API Souscrites » (constat utilisateur, 26/11/2026) |
| 6 | BOFiP | — | La recherche `search()` d'Opendatasoft ne trie pas par pertinence : la publication attendue peut être hors des premiers résultats | Reclassement local des 100 premiers résultats (mots du titre, Contenu avant Actualité) |
| 7 | Scaleway CLI | Les tableaux d'arguments de `container create/update` ne précisent pas le format de `memory-limit-bytes` | Le CLI n'accepte que les unités `G`/`GB` (base 10) ; une valeur en octets est rejetée | `0.256GB` (256 Mo). Sans valeur, Scaleway applique 2048 Mo / 1000 mvCPU |
| 8 | Scaleway API | Sonde de santé : seul `liveness-probe.http.path` semble suffire | L'API exige aussi `failure-threshold` (3 à 50), `interval` et `timeout` | Sonde complète passée à la création et à chaque mise à jour |
| 9 | Scaleway API | — | Une mise à jour juste après la création échoue (état transitoire `creating`) | Attente de sortie des états transitoires avant mise à jour |
| 10 | Scaleway API v1 | Le champ `domain_name` des anciennes versions | L'adresse publique est dans `public_endpoint` (URL complète) ; `default_public_endpoint_enabled` peut être à `false` | Lecture de `public_endpoint`, `enable-default-public-endpoint=true` |
| 11 | BODACC | Les pages bodacc.fr « Données ouvertes et API » et « API » renvoient vers la « documentation de l'API v1 de recherche » d'Opendatasoft et vers une fiche DILA de 2021 | La fiche de 2021 répond 404 ; les fiches à jour (27/03/2026) sont dans le répertoire `echanges.dila.gouv.fr/OPENDATA/BODACC/`. La console du portail sert l'Explore API **v2.1** | Implémentation sur la v2.1 (spécification `swagger.json` du portail) et les fiches DILA du 27/03/2026 |
| 12 | BODACC | — | Les champs `listepersonnes`, `jugement`, `acte`, `depot`, `modificationsgenerales`, `radiationaurcs`, etc. sont des **chaînes JSON** et non des objets ; `registre` contient le SIREN deux fois (avec et sans espaces) | Décodage des chaînes JSON ; SIREN normalisé et dédoublonné |
| 13 | Géoplateforme – géocodage | L'exemple de recherche de parcelle du Swagger est `q=75056104AE0003` | Cet identifiant ne renvoie rien ; le format servi est département (2) + commune ou arrondissement (3) + préfixe (3) + section (2) + numéro (4), ex. `75103000AE0003`. La recherche structurée (`q=` vide + `departmentcode`, `municipalitycode`, `section`, `number`) fonctionne | Description de l'outil avec le format constaté et recherche structurée |
| 14 | Géoplateforme – géocodage | Le mode autocomplétion est le comportement par défaut de `/search` | Pour une adresse complète abrégée, le score est meilleur sans autocomplétion (ex. 0,70 contre 0,64 ; identique pour une adresse complète non abrégée) | `autocomplete=0` pour la normalisation ; outil `adresse_completer` pour les saisies partielles |
| 15 | Géoplateforme – autocomplétion | `terr` accepte « code(s) INSEE de département, code(s) postaux de commune » | Avec un code département ou postal, `terr` ne renvoie aucun résultat pour une saisie qui en a sans filtre (l'exemple de la documentation, `terr=94`, fonctionne) ; `depcode`, `zipcode` et `citycode`, documentés plus bas sur la même page, filtrent correctement | `terr` limité à METROPOLE / DOMTOM ; filtres `depcode`, `zipcode`, `citycode` |
| 16 | Annuaire de l'administration | Le jeu « compétence géographique » renvoie « l'identifiant du service compétent » pour une commune | Dans les grandes villes, plusieurs services d'un même type sont renvoyés pour une même commune (ex. 6 SIE pour Lyon 1er, 17 pour Paris 7e ; une dizaine d'Urssaf partout) ; `id_service_local` et `adresse`, `telephone`, `plage_ouverture` sont des chaînes JSON | Tous les services listés (10 au plus par type) avec l'avertissement de choisir selon l'adresse ; décodage des chaînes JSON |
| 17 | BOAMP | La fiche data.gouv.fr indique l'Explore API **v2.0** | Le portail sert aussi la v2.1 (même plateforme que BODACC) ; `code_departement` est codé **sans zéro initial** (« 1 » pour l'Ain) ; `nature_categorise` est hiérarchique (`appeloffre/standard`, `attribution/…`), l'égalité sur le libellé ne renvoie rien | v2.1 ; zéro initial retiré ; filtre `startswith(nature_categorise, …)` |

## Recettes avec identifiants (26/11/2026)

- Recette initiale concluante sur les six modules (`GUIDE_UTILISATEUR.md`, « Vérifier l'installation »).
- Recette complémentaire Légifrance / Judilibre (`RECETTE_LEGIFRANCE_JUDILIBRE.md`) : consultation `CETATEXT` et `CONSTEXT` via `/consult/juri` validée ; tri `PERTINENCE` accepté sur CETAT, CONSTIT, LODA_ETAT, JORF, KALI, et effectivement appliqué sur CETAT (ordre différent de `DATE_DESC`).
- Constat : le fonds `CETAT` inclut les cours administratives d'appel ; libellés corrigés.

Recette complémentaire Légifrance par l'utilisateur le 30/11/2026 : concluante (fonds et outils restants).
