/**
 * Connexion à la demande (doc Claude « lazy authentication ») :
 * - sans jeton, initialize, tools/list et les outils libres répondent normalement ;
 * - un outil Sirene / Légifrance / Judilibre / RNE appelé sans jeton reçoit un 401 + WWW-Authenticate (scope du
 *   module) : Claude affiche une carte « Connect », ouvre la page de connexion, puis rejoue l'appel.
 * - avec un jeton, l'appel passe toujours : un outil dont les identifiants manquent, et l'outil
 *   apis_publiques_identifiants, répondent par un message du connecteur expliquant comment reconnecter.
 *   (Version ≤ 0.9.0 : 403 insufficient_scope pour forcer une nouvelle autorisation ; recette du 08/12/2026 :
 *   Claude affichait alors un refus générique au lieu de rouvrir la page — remplacé par un message explicite.)
 * Le contrôle se fait avant le SDK, sur le corps JSON-RPC : un résultat isError ne déclencherait pas la connexion.
 */
import type { NextFunction, Request, Response } from "express";
import { type Credentials, hasInpi, hasInsee, hasPiste } from "../config.js";

export type Scope = "sirene" | "piste" | "rne";
export const MODULE_SCOPES: Scope[] = ["sirene", "piste", "rne"];

function scopeOf(tool: string): Scope | undefined {
  if (tool.startsWith("sirene_")) return "sirene";
  if (tool.startsWith("legifrance_") || tool.startsWith("judilibre_")) return "piste";
  if (tool.startsWith("rne_")) return "rne";
  return undefined;
}

const has = (c: Credentials, s: Scope) => (s === "sirene" ? hasInsee(c) : s === "piste" ? hasPiste(c) : hasInpi(c));

/** Portée accordée à un jeton : modules dont l'utilisateur a fourni les identifiants. */
export function grantedScopes(c: Credentials, offline: boolean): string {
  return [...MODULE_SCOPES.filter((s) => has(c, s)), ...(offline ? ["offline_access"] : [])].join(" ");
}

function toolCalls(body: unknown): string[] {
  const msgs = Array.isArray(body) ? body : [body];
  return msgs
    .filter((m): m is { method: string; params?: { name?: unknown } } => !!m && typeof m === "object" && (m as { method?: unknown }).method === "tools/call")
    .map((m) => String(m.params?.name ?? ""));
}

export function lazyAuthGate(resourceMetadataUrl: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.auth) return next();
    const needed = [...new Set(toolCalls(req.body).map(scopeOf).filter((s): s is Scope => !!s))];
    if (!needed.length) return next();
    const reason = needed.includes("sirene") ? "Cle API INSEE requise pour cet outil" : needed.includes("piste") ? "Identifiants PISTE requis pour cet outil" : "Compte INPI requis pour cet outil";
    // Messages d'en-tête en ASCII (les en-têtes HTTP ne garantissent pas l'UTF-8).
    const scope = [...needed, "offline_access"].join(" ");
    res
      .status(401)
      .set("WWW-Authenticate", `Bearer error="invalid_token", error_description="${reason}", resource_metadata="${resourceMetadataUrl}", scope="${scope}"`)
      .json({ error: "invalid_token", error_description: reason });
  };
}
