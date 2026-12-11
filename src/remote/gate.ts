/**
 * Portées OAuth des modules à identifiants (Sirene, PISTE, RNE).
 * Depuis la version 0.10.0, tout appel à /mcp exige un jeton (code d'accès vérifié à la connexion) : la connexion
 * « à la demande » (outils libres sans jeton, 401 sur un outil protégé) est supprimée. Avec un jeton, un outil dont
 * les identifiants manquent répond par un message du connecteur expliquant comment reconnecter.
 */
import { type Credentials, hasInpi, hasInsee, hasPiste } from "../config.js";

export type Scope = "sirene" | "piste" | "rne";
export const MODULE_SCOPES: Scope[] = ["sirene", "piste", "rne"];

const has = (c: Credentials, s: Scope) => (s === "sirene" ? hasInsee(c) : s === "piste" ? hasPiste(c) : hasInpi(c));

/** Portée accordée à un jeton : modules dont l'utilisateur a fourni les identifiants. */
export function grantedScopes(c: Credentials, offline: boolean): string {
  return [...MODULE_SCOPES.filter((s) => has(c, s)), ...(offline ? ["offline_access"] : [])].join(" ");
}
