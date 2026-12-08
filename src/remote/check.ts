/**
 * Test réel des identifiants saisis sur la page de connexion : une requête par module.
 * Seuls des identifiants refusés (401, 403, invalid_client) bloquent l'autorisation ; une panne ou une lenteur
 * d'une API publique (5xx, délai) n'est qu'un avertissement : l'utilisateur peut autoriser quand même.
 */
import { type Credentials, config, hasInpi, hasInsee, hasPiste, pisteUrls } from "../config.js";
import { ApiError, request } from "../http.js";
import { inpiToken } from "../inpi.js";
import { pisteToken } from "../piste.js";

export type Check = { module: string; level: "ok" | "warn" | "error"; message: string };

/** Message lisible : sans le détail brut renvoyé par l'API. */
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/ Détail : .*$/s, "");
/** Identifiants refusés (bloquant) ou panne du service (avertissement). */
const isAuthError = (e: unknown) =>
  (e instanceof ApiError && (e.status === 401 || e.status === 403)) || (e instanceof Error && e.message.includes("invalid_client"));

function warn(module: string, e: unknown): Check {
  return {
    module,
    level: "warn",
    message: `Le service ne répond pas correctement pour le moment (${msg(e).replace(/^[^:]+ : /, "")}). Vos identifiants ne sont pas en cause : vous pouvez autoriser, les outils fonctionneront dès que le service répondra.`,
  };
}

export async function checkCredentials(c: Credentials): Promise<Check[]> {
  const out: Check[] = [];
  const signal = AbortSignal.timeout(20_000);

  if (hasInsee(c)) {
    try {
      await request(`${config.inseeBase}/informations`, { service: "API Sirene (INSEE)", headers: { "X-INSEE-Api-Key-Integration": c.inseeApiKey! }, signal });
      out.push({ module: "Sirene", level: "ok", message: "Clé acceptée." });
    } catch (e) {
      out.push(isAuthError(e) ? { module: "Sirene", level: "error", message: msg(e) } : warn("Sirene", e));
    }
  }

  if (hasPiste(c)) {
    let token: string | undefined;
    try {
      token = await pisteToken(c, signal, true);
    } catch (e) {
      out.push(isAuthError(e) ? { module: "PISTE", level: "error", message: msg(e) } : warn("PISTE", e));
    }
    if (token) {
      const api = pisteUrls(c.pisteSandbox).api;
      const headers = { Authorization: `Bearer ${token}` };
      const probes: Array<[string, () => Promise<unknown>]> = [
        // Appel réel minimal (le point /consult/ping peut renvoyer 500 alors que l'API fonctionne).
        ["Légifrance", () => request(`${api}${config.legifrancePath}/list/code`, { service: "Légifrance", method: "POST", headers, json: { pageNumber: 1, pageSize: 1, states: ["VIGUEUR"], sort: "TITLE_ASC" }, signal })],
        ["Judilibre", () => request(`${api}${config.judilibrePath}/healthcheck`, { service: "Judilibre", headers, signal, raw: true })],
      ];
      for (const [module, probe] of probes) {
        try {
          await probe();
          out.push({ module, level: "ok", message: "Accès confirmé." });
        } catch (e) {
          if (isAuthError(e)) {
            out.push({
              module,
              level: "error",
              message: "Identifiants valides mais application non souscrite à cette API (ou CGU non acceptées). Voir le guide : accepter les CGU, puis cocher l'API dans « Modifier l'application ».",
            });
          } else out.push(warn(module, e));
        }
      }
    }
  }
  if (hasInpi(c)) {
    try {
      await inpiToken(c, signal, true);
      out.push({ module: "RNE (INPI)", level: "ok", message: "Compte INPI accepté." });
    } catch (e) {
      out.push(isAuthError(e) ? { module: "RNE (INPI)", level: "error", message: msg(e) } : warn("RNE (INPI)", e));
    }
  }
  return out;
}
