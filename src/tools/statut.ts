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
 * Version distante : ajout, changement ou retrait des clés sans déconnecter le connecteur.
 * La porte d'accès (src/remote/gate.ts) répond à cet appel par une demande de nouvelle autorisation ;
 * Claude rouvre la page de connexion puis rejoue l'appel, qui renvoie alors l'état des modules.
 */
export function registerIdentifiants(server: McpServer, c: Credentials) {
  server.registerTool(
    "apis_publiques_identifiants",
    {
      title: "Ajouter ou modifier les identifiants (INSEE, PISTE, INPI)",
      description:
        "Rouvre la page de connexion du connecteur pour ajouter, changer ou retirer la clé INSEE (Sirene), les identifiants PISTE (Légifrance, Judilibre) ou le compte INPI (RNE), sans déconnecter le connecteur. " +
        "À appeler quand l'utilisateur veut modifier ses identifiants, ou quand un outil signale une clé refusée. Renvoie ensuite l'état des modules.",
      inputSchema: z.strictObject({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async () => ({
      content: [{ type: "text", text: JSON.stringify({ message: "Identifiants à jour.", modules: modules(c) }) }],
    }),
  );
}
