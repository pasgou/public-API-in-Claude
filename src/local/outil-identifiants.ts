/**
 * Version locale de l'outil apis_publiques_identifiants : ouvre la page de connexion locale dans le navigateur.
 * Les identifiants enregistrés mettent à jour à chaud l'objet creds partagé par le serveur en cours :
 * pas besoin de redémarrer Claude Desktop ou Claude Code.
 */
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import type { Credentials } from "../config.js";
import { modules } from "../tools/statut.js";
import { demarrerPageLocale } from "./page-locale.js";

export function registerIdentifiantsLocal(server: McpServer, creds: Credentials) {
  server.registerTool(
    "apis_publiques_identifiants",
    {
      title: "Ajouter ou modifier les identifiants (INSEE, PISTE, INPI)",
      description:
        "Ouvre dans le navigateur la page de connexion locale pour ajouter, changer ou retirer la clé INSEE (Sirene), les identifiants PISTE (Légifrance, Judilibre) ou le compte INPI (RNE). " +
        "Les clés sont saisies sur la page, jamais dans la conversation, et enregistrées dans le trousseau du système ; elles s'appliquent immédiatement. " +
        "À appeler quand l'utilisateur veut modifier ses identifiants, ou quand un outil signale une clé absente ou refusée.",
      inputSchema: z.strictObject({}),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async () => {
      const { url } = await demarrerPageLocale((c) => Object.assign(creds, c));
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              message:
                "Page de connexion ouverte dans le navigateur. Saisir ou modifier les identifiants dans l'onglet de chaque administration, tester, puis « Enregistrer dans le trousseau ». La page reste valable 5 minutes. Ensuite, redemander l'état des modules (apis_publiques_statut).",
              adresse_si_la_page_ne_s_ouvre_pas: url,
              modules_actuels: modules(creds),
            }),
          },
        ],
      };
    },
  );
}
