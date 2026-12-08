# Recette du module RNE (INPI)

Prérequis : compte INPI avec accès API activé, saisi dans l'onglet « INPI · RNE » de la page de connexion (connecteur distant ou local). Choisir des entreprises par critères (pas d'entreprise nommée dans ce document).

| # | Cas | Demande à Claude | Résultat attendu | Statut |
|---|---|---|---|---|
| 1 | Test du compte | Page de connexion → « Tester les identifiants » | « RNE (INPI) : Compte INPI accepté » | |
| 2 | Mauvais mot de passe | Même test avec un mot de passe erroné | Échec explicite, autorisation bloquée | |
| 3 | Fiche d'une société | « Fiche RNE du SIREN … » (société commerciale) | Dénomination, forme juridique en clair, capital, clôture, siège, dirigeants avec leur rôle | |
| 4 | Entrepreneur individuel | Idem, SIREN d'un entrepreneur individuel | Nom, forme « Entrepreneur individuel », aucune donnée sensible (n° de sécurité sociale, situation matrimoniale) | |
| 5 | État passé | « État RNE au 31/12/2024 » | Réponse cohérente avec la date | |
| 6 | Documents | « Liste des actes et comptes déposés » | Actes avec leur nature, comptes PDF et saisis avec date de clôture | |
| 7 | Comptes saisis | « Bilan et compte de résultat du dernier exercice » | Postes avec libellés (ex. Capital social, Report à nouveau), colonnes N et N-1 | |
| 8 | Comptes confidentiels | SIREN d'une société ayant déclaré la confidentialité | Message clair : comptes non saisis ou partiels | |
| 9 | Sans compte | Outil RNE sans compte INPI | Connecteur distant : bouton de connexion ; local : message indiquant la page de connexion | |

## Résultats (08/12/2026)

Recette réalisée avec un compte INPI réel : fiches, documents et comptes conformes.

| # | Anomalie | Cause | Correctif |
|---|---|---|---|
| R1 | Premier appel de l'outil de modification des identifiants refusé par Claude avec un message générique ; fonctionne après reconnexion | Le connecteur demandait une nouvelle autorisation par HTTP 403 ; Claude ne l'a pas traitée et a affiché son propre refus | v0.9.1 : le connecteur répond lui-même avec la marche à suivre (reconnecter le connecteur) ; plus de 403 |
| R2 | Libellé « Activité déduite de la reconstitution des données » sur des établissements fermés | Donnée de l'INPI (reprise des anciens registres) | Expliqué dans le guide utilisateur (section Compte INPI) |
