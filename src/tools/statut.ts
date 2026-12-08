import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { type Credentials, hasInpi, hasInsee, hasPiste } from "../config.js";
import { readOnly } from "../format.js";

export function modules(c: Credentials) {
  return [
    { module: "Recherche d'entreprises", outils: "entreprises_*", actif: true, acces: "libre" },
    { module: "BOFiP-Impôts", outils: "bofip_*", actif: true, acces: "libre" },
    { module: "data.gouv.fr", outils: "datagouv_*", actif: true, acces: "libre" },
    { module: "BODACC", outils: "bodacc_*", actif: true, acces: "libre" },
    { module: "Adresses (Géoplateforme IGN)", outils: "adresse_*", actif: true, acces: "libre" },
    { module: "Ratios financiers (BCE/INPI)", outils: "finances_ratios", actif: true, acces: "libre" },
    { module: "Annuaire de l'administration", outils: "administration_competente", actif: true, acces: "libre" },
    { module: "BOAMP (marchés publics)", outils: "boamp_*", actif: true, acces: "libre" },
    { module: "Indices INSEE (séries chronologiques)", outils: "insee_indice", actif: true, acces: "libre" },
    {
      module: "Sirene (INSEE)",
      outils: "sirene_*",
      actif: hasInsee(c),
      acces: "clé API INSEE",
      activation: "portail-api.insee.fr → compte externe → application (mode « simple ») → souscrire à « API Sirene », plan Public → copier la clé.",
    },
    {
      module: "Légifrance",
      outils: "legifrance_*",
      actif: hasPiste(c),
      acces: "Client ID + Secret PISTE",
      activation: "piste.gouv.fr → compte → application → accès à l'API « Légifrance » (CGU à accepter) → identifiants OAuth de l'application.",
    },
    {
      module: "Judilibre",
      outils: "judilibre_*",
      actif: hasPiste(c),
      acces: "Client ID + Secret PISTE",
      activation: "Même application PISTE, avec accès à l'API « JUDILIBRE » (CGU à accepter).",
    },
    {
      module: "RNE (INPI)",
      outils: "rne_*",
      actif: hasInpi(c),
      acces: "compte INPI (adresse électronique + mot de passe)",
      activation: "data.inpi.fr → créer un compte INPI → activer l'accès API/FTP (« Vous pouvez accéder à l'API / FTP en utilisant vos identifiants INPI ») → saisir l'adresse électronique et le mot de passe.",
    },
  ];
}

export function registerStatut(server: McpServer, c: Credentials) {
  server.registerTool(
    "apis_publiques_statut",
    {
      title: "État des connexions aux API publiques",
      description: "Indique quels modules sont actifs, lesquels nécessitent une clé, et comment l'obtenir. À appeler si un outil attendu est absent.",
      inputSchema: z.strictObject({}),
      annotations: readOnly,
    },
    async () => ({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            environnement_piste: c.pisteSandbox ? "sandbox" : "production",
            modules: modules(c),
          }),
        },
      ],
    }),
  );
}

/**
 * Version distante : ajout, changement ou retrait des clés. Les identifiants sont chiffrés dans le jeton que détient
 * Claude : seule une reconnexion du connecteur peut les changer. L'outil le dit clairement à l'utilisateur
 * (recette du 08/12/2026 : la demande de nouvelle autorisation par HTTP 403 produisait un refus générique de Claude).
 */
export function registerIdentifiants(server: McpServer, c: Credentials) {
  server.registerTool(
    "apis_publiques_identifiants",
    {
      title: "Ajouter ou modifier les identifiants (INSEE, PISTE, INPI)",
      description:
        "À appeler quand l'utilisateur veut ajouter, changer ou retirer la clé INSEE (Sirene), les identifiants PISTE (Légifrance, Judilibre) ou le compte INPI (RNE), " +
        "ou quand un outil signale des identifiants manquants ou refusés. Renvoie la marche à suivre (reconnexion du connecteur) et l'état des modules : la transmettre à l'utilisateur telle quelle.",
      inputSchema: z.strictObject({}),
      annotations: readOnly,
    },
    async () => ({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            action_requise: "Reconnecter le connecteur pour saisir ou modifier les identifiants.",
            etapes: [
              "Dans Claude : Paramètres → Connecteurs → « API publiques françaises » (nom choisi à l'ajout du connecteur).",
              "Cliquer sur « Déconnecter », puis sur « Connecter » : la page de connexion du serveur s'ouvre.",
              "Dans l'onglet de l'administration concernée (INSEE, PISTE ou INPI), saisir ou modifier les identifiants, cliquer sur « Tester les identifiants », puis sur « Autoriser ».",
              "Revenir dans la conversation et relancer la demande.",
            ],
            a_savoir: [
              "Les clés déjà saisies sont préremplies si ce navigateur les a mémorisées (case « Mémoriser » ou session encore ouverte) ; sinon, ressaisir toutes celles à conserver : un champ vide retire la clé.",
              "Organisation Team ou Enterprise : chaque membre se reconnecte lui-même ; l'administrateur n'a rien à refaire.",
            ],
            modules: modules(c),
          }),
        },
      ],
    }),
  );
}
