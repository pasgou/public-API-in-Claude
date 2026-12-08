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

## À faire

- Évolution possible (écartée le 08/12/2026) : lien personnel de modification des identifiants sans reconnexion — suppose de conserver les clés chiffrées côté serveur (base de données Scaleway), donc d'abandonner le fonctionnement sans état.

- Annuaire de facturation électronique : API réservée aux plateformes agréées (spécifications externes DGFiP v3.2, § 3.3 et § 3.5.4) ; B2G : API Chorus Pro « Structures » possible avec un raccordement et un compte technique Chorus Pro — spécification à obtenir (PISTE, connexion requise).
- Téléchargement des actes et comptes annuels PDF du RNE (`/api/actes/{id}/download`, `/api/bilans/{id}/download`).

1. **Recette résiduelle** : fonds CIRC, ACCO, CNIL, *_DATE et quatre outils non testés (voir `SOURCES.md`).
2. **Recette du connecteur distant** : terminée le 30/11/2026 (cas 1 à 8, docs/RECETTE_CONNECTEUR_DISTANT.md). URL `https://mcp-api-publique.khetys.com/mcp` : parcours CIMD réel, URL de rappel `https://claude.ai/api/mcp/auth_callback`, paramètre `resource`.
3. **Spécification MCP** (modelcontextprotocol.io) à relire à la source : le serveur d'autorisation a été construit d'après la documentation des connecteurs Claude.
4. **Sirene V4** quand elle deviendra la version officielle (mi-2027 annoncé).
5. **API supplémentaires** à évaluer : API tabulaire de data.economie.gouv.fr (autres jeux DGFiP), BODACC, RNE (INPI), Base Adresse Nationale, API Entreprise (habilitation requise, réservée aux administrations).
6. **Application Mac** (vitrine, skill app-mac-simple) : en attente de la notarisation Apple.
