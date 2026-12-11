# Recette – Connecteur distant (organisation Claude Team)

Environnement : `https://mcp-api-publique.khetys.com/mcp`, connecteur personnalisé ajouté par un propriétaire de l'organisation, membre connecté avec ses propres identifiants.

## Cas de test

| # | Cas | Attendu | Statut |
|---|---|---|---|
| 1 | Liste des outils dans « Restrictions d'autorisation des outils » | 22 outils, avec ou sans clés | OK (29/11/2026) |
| 2 | Outil libre (BOFiP, Annuaire, data.gouv.fr) sans clé | Réponse directe | OK |
| 3 | Outil Sirene / Légifrance / Judilibre sans la clé correspondante | Bouton « Connect » dans la conversation, puis réponse après autorisation | OK (bouton affiché) |
| 4 | Test des identifiants sur la page de connexion | OK par module ; panne d'API = « Indisponible » non bloquant ; identifiants refusés = « Échec » bloquant | OK après correctif A3 |
| 5 | Ajout des identifiants PISTE à une connexion qui a déjà une clé INSEE | Clé INSEE conservée (préremplie) ou signalée | OK (30/11/2026) |
| 5 bis | Même connexion utilisée depuis un autre appareil | Réponse sans reconnexion | OK (30/11/2026) |
| 6 | « Modifie mes identifiants API publiques » | La page de connexion se rouvre sans déconnecter le connecteur | OK (30/11/2026) ; non reproductible le 08/12/2026 (refus générique de Claude) : remplacé en v0.9.1 par la marche à suivre de reconnexion (voir RECETTE_RNE.md, R1) |
| 7 | Changement de clé puis appel Sirene | La nouvelle clé est utilisée | OK (30/11/2026) |
| 8 | Retrait d'une clé (champ vidé puis autoriser) | Le module redemande une connexion | OK (30/11/2026) |

### Contrôle d'accès (v0.10.0)

Tests automatisés (`scripts/test-acces.ts`, `scripts/remote-e2e.ts`) : OK le 11/12/2026 en local. Recette en ligne à faire après déploiement.

| # | Cas | Attendu | Statut |
|---|---|---|---|
| 9 | Connexion existante (antérieure à 0.10.0) | Refusée une fois ; reconnexion avec code d'accès, puis réponses normales | OK (11/12/2026) : connecteur reconnecté avec un code, `apis_publiques_statut` et `bofip_rechercher` répondent (BOI-BIC-RICI-10-10) |
| 10 | Page de connexion sans code, ou code faux, avec « Tester » | Message « code d'accès », aucun résultat de test d'identifiants | OK (automatisé) ; à confirmer en ligne |
| 11 | Code valide saisi en minuscules ou avec espaces | Accepté | OK (automatisé) |
| 12 | Reconnexion sur le même navigateur | Code non redemandé (« Accès déjà vérifié ») | OK (automatisé) ; à confirmer en ligne |
| 13 | Organisation Team : deux membres avec le même code commun | Chacun sa connexion et ses clés ; journal avec deux identifiants de connexion distincts | À tester |
| 14 | Révocation depuis /admin | Appels, jeton personnel et rafraîchissement refusés immédiatement ; page de connexion refuse le code | OK (automatisé) ; à tester en ligne |
| 15 | Appel `/mcp` sans jeton (outil libre, initialize) | 401 | OK (automatisé, vérifié aussi au déploiement) |
| 16 | Autre IA avec OAuth (enregistrement dynamique) | Page de connexion Khétys, puis outils utilisables | À tester avec le client retenu |
| 17 | Client sans OAuth avec jeton personnel `/jeton` | Outils utilisables avec l'en-tête `Authorization: Bearer` | OK (automatisé) ; à tester avec le client retenu |
| 18 | Quota journalier atteint | Message « Quota journalier atteint » transmis à l'IA | OK (automatisé, `QUOTA_JOUR=3`) |
| 19 | /admin : connexion avec code administrateur fixe, création d'un code personne et d'un code organisation | Code affiché une fois avec message prêt à envoyer ; code utilisateur refusé sur /admin | OK (automatisé, stockage fichier) ; connexion et création en ligne OK (11/12/2026) |
| 20 | Premier code créé en production | Secret `api-publiques-fr-codes` créé dans Secret Manager ; code utilisable après redémarrage du conteneur | Secret créé : OK (11/12/2026) ; maintien après redémarrage à vérifier au prochain déploiement |
| 21 | Remplacement d'un code | Ancien code et ses connexions refusés, nouveau code accepté | OK (automatisé) |
| 22 | Code avec date d'expiration passée | Refusé ; présenté dans « Codes révoqués ou expirés » | OK (unitaire) |

## Anomalies

| # | Constat | Cause | Traitement | Statut |
|---|---|---|---|---|
| A1 | En ajoutant les identifiants PISTE, la clé INSEE déjà enregistrée disparaît, sans avertissement | Le serveur ne stocke rien et la page rouverte par Claude ne reçoit pas l'ancien jeton : elle ne connaît pas les clés précédentes | Après chaque autorisation, les clés restent chiffrées dans un cookie du navigateur jusqu'à sa fermeture (90 jours avec « Mémoriser ») et préremplissent la page, avec les clés déjà enregistrées affichées masquées (4 derniers caractères). Sans cookie, avertissement explicite : ressaisir les clés à conserver | Corrigé et validé (cas 5, 30/11/2026) |
| A2 | L'outil `apis_publiques_identifiants`, ajouté après le réglage des restrictions, n'a pas de permission dans l'organisation | Un outil nouveau doit être autorisé par l'administrateur | Administrateur : régler la permission de `apis_publiques_identifiants` dans « Restrictions d'autorisation des outils ». À refaire à chaque ajout d'outil (signalé dans le journal des versions) | Réglée par l'administrateur (cas 6 validé) |
| A3 | Page de connexion bloquée : « Légifrance : erreur HTTP 500 », impossible d'autoriser | Le point de test `/consult/ping` de Légifrance renvoie 500 alors que l'API fonctionne ; la page bloquait sur toute erreur | Test par un appel réel (`/list/code`) ; seule une erreur d'identifiants bloque, une panne d'API est un avertissement | Corrigé (29/11/2026) |

## Connecteur local (installeur v0.3.2)

| # | Cas | Attendu | Statut |
|---|---|---|---|
| L1 | Installation sur macOS par `sh install.sh`, sans Node.js préinstallé | Node.js privé téléchargé et vérifié, serveur déclaré dans Claude Desktop et Claude Code | OK (29/11/2026, Mac) |
| L2 | `api-publiques-fr-config` puis `afficher` | Clés enregistrées dans le trousseau macOS, affichées « (trousseau) » | OK (29/11/2026, Mac) |
| L3 | Claude Desktop et Claude Code utilisent les clés du trousseau | Modules Sirene, Légifrance, Judilibre actifs dans les deux, une seule saisie | OK (29/11/2026, Mac) |
| L4 | Installation sur Windows (`install.ps1`, Windows PowerShell 5.1) | Même résultat qu'en L1 à L3 | À tester |
| L5 | Installation sur Linux avec Secret Service | Même résultat | Testé en conteneur sans trousseau (installation et Claude Code « Connected ») ; trousseau réel à tester |
