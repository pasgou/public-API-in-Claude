/**
 * Connexion à la demande (doc Claude « lazy authentication ») :
 * - sans jeton, initialize, tools/list et les outils libres répondent normalement ;
 * - un outil Sirene / Légifrance / Judilibre appelé sans jeton reçoit un 401 + WWW-Authenticate (scope du module) :
 *   Claude affiche une carte « Connect », ouvre la page de connexion, puis rejoue l'appel ;
 * - avec un jeton auquel manquent les identifiants du module : 403 insufficient_scope, Claude demande une
 *   nouvelle autorisation (doc Claude « step-up ») ;
 * - l'outil apis_publiques_identifiants déclenche volontairement cette nouvelle autorisation pour ajouter,
 *   modifier ou retirer des clés, sauf si le jeton vient d'être émis (l'appel rejoué après connexion aboutit).
 * Le contrôle se fait avant le SDK, sur le corps JSON-RPC : un résultat isError ne déclencherait pas la connexion.
 */
import type { NextFunction, Request, Response } from "express";
import { type Credentials, hasInpi, hasInsee, hasPiste } from "../config.js";

export type Scope = "sirene" | "piste" | "rne";
export const MODULE_SCOPES: Scope[] = ["sirene", "piste", "rne"];
export const REAUTH_TOOL = "apis_publiques_identifiants";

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

export function lazyAuthGate(resourceMetadataUrl: string, reauthWindowSeconds: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const calls = toolCalls(req.body);
    if (!calls.length) return next();
    const auth = req.auth;
    const creds = (auth?.extra?.creds as Credentials | undefined) ?? {};
    const iat = Number(auth?.extra?.iat ?? 0);

    let needed: Scope[] = [];
    let reason = "";
    for (const name of calls) {
      if (name === REAUTH_TOOL) {
        // Jeton récent = l'utilisateur sort de la page de connexion : laisser passer l'appel rejoué.
        if (!auth || Date.now() / 1000 - iat > reauthWindowSeconds) {
          needed = [...MODULE_SCOPES];
          reason = "Modification des identifiants demandee";
        }
        continue;
      }
      const s = scopeOf(name);
      if (s && !has(creds, s)) {
        needed.push(s);
        reason = s === "sirene" ? "Cle API INSEE requise pour cet outil" : "Identifiants PISTE requis pour cet outil";
      }
    }
    if (!needed.length) return next();

    // Messages d'en-tête en ASCII (les en-têtes HTTP ne garantissent pas l'UTF-8).
    // Claude demande à la nouvelle autorisation l'union de ces scopes et des scopes de découverte (doc Claude).
    const scope = [...new Set([...needed, "offline_access"])].join(" ");
    if (!auth) {
      res
        .status(401)
        .set("WWW-Authenticate", `Bearer error="invalid_token", error_description="${reason}", resource_metadata="${resourceMetadataUrl}", scope="${scope}"`)
        .json({ error: "invalid_token", error_description: reason });
      return;
    }
    res
      .status(403)
      .set("WWW-Authenticate", `Bearer error="insufficient_scope", error_description="${reason}", resource_metadata="${resourceMetadataUrl}", scope="${scope}"`)
      .json({ error: "insufficient_scope", error_description: reason });
  };
}
