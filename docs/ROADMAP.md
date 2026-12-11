# Feuille de route

## Fait (0.1.0)

- Serveur MCP stdio, 21 outils, 6 API ; activation des modules selon identifiants.
- Bundle `.mcpb` avec formulaire de saisie des clés (Claude Desktop).
- Test de bout en bout sur les modules libres (`npm run smoke`).

## Fait (0.2.0)

- Serveur distant Streamable HTTP avec OAuth 2.1 intégré et page de connexion (saisie et test des identifiants par utilisateur), sans base de données ; image Docker ; test de bout en bout du parcours OAuth (`npm run e2e:remote`).

## Fait (0.6.0)

- BODACC (annonces commerciales, DILA) et adresses de la Géoplateforme (géocodage, autocomplétion, IGN), sans clé : 24 outils d'API sur 8 sources.

## Fait (0.7.0)

- Ratios financiers BCE/INPI, annuaire de l'administration (compétence géographique) et BOAMP, sans clé : 27 outils d'API sur 11 sources.

## Fait (0.8.0)

- Indices INSEE (API Séries chronologiques) : 28 outils d'API sur 12 sources.

## Fait (0.9.0)

- RNE (INPI) : fiche entreprise, documents déposés, comptes annuels saisis (compte INPI).

## Fait (0.10.0)

- Serveur distant réservé : codes d'accès (personne ou organisation), jeton exigé sur tout appel, page d'administration `/admin` (création, remplacement, révocation à effet immédiat, message prêt à envoyer), stockage des empreintes dans Scaleway Secret Manager.
- Autres IA : enregistrement dynamique élargi (applications natives), jeton personnel `/jeton` pour les clients sans OAuth.
- Anti-abus : limites par connexion, quota journalier, plafonds communs par service amont.
- Déploiement fiabilisé (variables secrètes Scaleway, `SERVER_SECRET` stable, empreintes des codes administrateurs calculées par le workflow).

## Évolutions envisagées (11/12/2026)

### Déploiement en grappe pour un usage intensif — modèle économique à construire

Aujourd'hui : une instance (`max-scale=1`), parce que plusieurs états sont en mémoire : limites de débit, quotas journaliers, plafonds par service amont, anti-rejeu des codes d'autorisation, suivi d'usage, cache de la liste des codes.

À prévoir :
- stockage partagé de ces états (par exemple Redis managé), puis plusieurs instances derrière l'équilibreur de Scaleway ;
- quotas des API libres comptés par IP sortante : plusieurs instances partagent-elles la même IP ? Sinon, le plafond commun doit devenir distribué ; à vérifier chez Scaleway ;
- quotas et limites par organisation, et non plus seulement par connexion ;
- mesure des coûts (instances, Redis, Secret Manager, trafic) à rapprocher d'une offre : abonnement par organisation, paliers d'appels, facturation (Odoo, Stripe). **Modèle économique à construire.**

### Rôles par entité

Un administrateur de client gère seulement les utilisateurs de son organisation :
- chaque code porte une organisation (étiquette) ; nouveau rôle « administrateur d'organisation » ;
- sur `/admin`, cet administrateur ne voit, ne crée et ne révoque que les codes de son organisation, et ne peut pas créer d'administrateur global ;
- suivi d'usage et quotas par organisation ;
- question à trancher : codes nominatifs obligatoires pour les organisations clientes, ou code commun toléré.

### Déploiement en marque blanche (à étudier)

- personnalisation par configuration : nom du service, logo, couleurs, textes des pages et du message envoyé, domaine personnalisé (CNAME) ;
- deux formes possibles : une instance par client (configuration propre, isolation simple, coût par client) ou une instance mutualisée qui choisit la marque selon le nom d'hôte ;
- points à trancher : mention de Khétys en pied de page, licence MIT et responsabilité vis-à-vis des administrations sources, conditions d'utilisation propres au client, support.

### Administration par API et webhooks (ex. Odoo)

- API d'administration (`/admin/api`) : lister, créer, remplacer, révoquer, réactiver des codes ; authentification par clé d'API dédiée (portée : globale ou une organisation, cf. rôles par entité), journalisée ;
- webhooks entrants : par exemple, abonnement confirmé dans Odoo → création du code et envoi du message ; abonnement résilié → révocation ; signature HMAC et rejeu impossible (horodatage, identifiant unique) ;
- webhooks sortants : code créé, révoqué ou expiré, première connexion, quota atteint, vers Odoo (actions automatisées) ou tout autre outil ; signés HMAC, nouvelles tentatives en cas d'échec ;
- correspondance avec Odoo : identifiant externe du partenaire ou du contrat sur chaque code.

### Privatisation du dépôt GitHub

Le dépôt reste public pour l'instant (décision du 11/12/2026). Le serveur en ligne et les déploiements ne dépendent pas de la visibilité du dépôt ; les points ci-dessous sont à traiter avant de le rendre privé.

1. **Autre point de téléchargement pour les installeurs** (paquet `-cli.zip`, `.mcpb`, `.pkg` Mac) : les releases d'un dépôt privé ne sont téléchargeables que par ses membres. Trois options :
   - un dépôt public dédié aux seules releases (le workflow Release y publie les fichiers) ;
   - une page de téléchargement servie par le serveur lui-même (fichiers de la release, empreintes SHA-256, éventuellement réservée aux titulaires d'un code d'accès) ;
   - une livraison via Odoo : téléchargement depuis le portail client, ou envoi après paiement.
2. **Liens GitHub remplacés par khetys.com** : pied de page des pages du serveur (`src/remote/pages.ts`), manifeste du bundle (`mcpb/manifest.json`), User-Agent envoyé aux administrations (`src/config.ts`, identification recommandée par l'API Recherche d'entreprises : URL ou adresse de contact joignable).
3. **Surveillance hors de GitHub selon le coût** : sur un dépôt privé, les minutes d'Actions sont décomptées (la surveillance toutes les 30 minutes en consommerait à elle seule environ 1 400 à 1 500 par mois ; quota de l'offre à vérifier). Solution idéalement facile à consulter : tableau de bord de l'hébergeur (Cockpit Scaleway) ou service de surveillance externe avec page d'état et alerte par courriel ; à défaut, fréquence réduite.
4. **README et guide utilisateur** : procédure d'installation réécrite selon le point de téléchargement retenu (liens, vérification des empreintes, mises à jour).

## À faire

- Évolution possible (écartée le 08/12/2026) : lien personnel de modification des identifiants sans reconnexion — suppose de conserver les clés chiffrées côté serveur (base de données Scaleway), donc d'abandonner le fonctionnement sans état.

- Annuaire de facturation électronique : API réservée aux plateformes agréées (spécifications externes DGFiP v3.2, § 3.3 et § 3.5.4) ; B2G : API Chorus Pro « Structures » possible avec un raccordement et un compte technique Chorus Pro — spécification à obtenir (PISTE, connexion requise).
- Téléchargement des actes et comptes annuels PDF du RNE (`/api/actes/{id}/download`, `/api/bilans/{id}/download`).

1. **Recette résiduelle** : fonds CIRC, ACCO, CNIL, *_DATE et quatre outils non testés (voir `SOURCES.md`).
2. **Recette du connecteur distant** : cas 1 à 8 terminés le 30/11/2026 ; contrôle d'accès 0.10.0 : `/admin` et Secret Manager validés en production le 11/12/2026, restent les cas 9, 13, 16, 17 et le maintien des codes après redémarrage (`docs/RECETTE_CONNECTEUR_DISTANT.md`).
3. **Spécification MCP** (modelcontextprotocol.io) à relire à la source : le serveur d'autorisation a été construit d'après la documentation des connecteurs Claude.
4. **Sirene V4** quand elle deviendra la version officielle (mi-2027 annoncé).
5. **API supplémentaires** à évaluer : API tabulaire de data.economie.gouv.fr (autres jeux DGFiP), API Entreprise (habilitation requise, réservée aux administrations). BODACC, RNE et adresses : faits (0.6.0, 0.9.0).
6. **Application Mac** (vitrine, skill app-mac-simple) : en attente de la notarisation Apple.
