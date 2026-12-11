import { McpServer } from "@modelcontextprotocol/server";
import { type Credentials, hasInpi, hasInsee, hasPiste } from "./config.js";
import { registerAdresse } from "./tools/adresse.js";
import { registerAnnuaire } from "./tools/annuaire.js";
import { registerBoamp } from "./tools/boamp.js";
import { registerFinances } from "./tools/finances.js";
import { registerInsee } from "./tools/insee.js";
import { registerBodacc } from "./tools/bodacc.js";
import { registerBofip } from "./tools/bofip.js";
import { registerDatagouv } from "./tools/datagouv.js";
import { registerEntreprises } from "./tools/entreprises.js";
import { registerJudilibre } from "./tools/judilibre.js";
import { registerLegifrance } from "./tools/legifrance.js";
import { registerRne } from "./tools/rne.js";
import { registerSirene } from "./tools/sirene.js";
import { registerIdentifiantsLocal } from "./local/outil-identifiants.js";
import { registerIdentifiants, registerStatut } from "./tools/statut.js";

export const VERSION = "0.10.0";

/** Une instance par connexion stdio ou par requête HTTP, avec les identifiants de l'utilisateur concerné. */
/**
 * allModules = true (serveur distant) : tous les outils sont toujours listés, pour que la liste soit identique pour
 * tous les membres d'une organisation (restrictions par outil) ; un outil sans identifiants renvoie une erreur
 * expliquant comment les saisir. allModules = false (local) : seuls les modules configurés sont exposés.
 */
export function createServer(creds: Credentials, opts: { allModules?: boolean; identifiants?: "distant" | "local" } = {}): McpServer {
  const server = new McpServer(
    { name: "api-publiques-fr", version: VERSION },
    {
      instructions:
        "Sources officielles françaises. Citer systématiquement la source renvoyée (identifiant BOI, LEGIARTI/LEGITEXT, ECLI ou n° de pourvoi, SIREN, annonce BODACC, avis BOAMP, idbank et date JO des indices INSEE, dépôt RNE) avec sa date de version. " +
        "Ne jamais compléter une référence absente des résultats. Si un module attendu manque, appeler apis_publiques_statut.",
    },
  );
  registerStatut(server, creds);
  if (opts.identifiants === "local") registerIdentifiantsLocal(server, creds);
  else if (opts.allModules) registerIdentifiants(server, creds);
  registerEntreprises(server);
  registerBofip(server);
  registerDatagouv(server);
  registerBodacc(server);
  registerAdresse(server);
  registerFinances(server);
  registerAnnuaire(server);
  registerBoamp(server);
  registerInsee(server);
  if (opts.allModules || hasInsee(creds)) registerSirene(server, creds);
  if (opts.allModules || hasPiste(creds)) {
    registerLegifrance(server, creds);
    registerJudilibre(server, creds);
  }
  if (opts.allModules || hasInpi(creds)) registerRne(server, creds);
  return server;
}
