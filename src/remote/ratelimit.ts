/**
 * Limitation de débit en mémoire (fenêtre glissante d'une minute) et quota journalier, sans dépendance.
 * Cohérent parce que le serveur tourne sur une seule instance (max-scale=1).
 * - pages et points OAuth : par adresse IP (protège la page de connexion contre l'abus) ;
 * - /mcp avant authentification : par adresse IP, plafond large (le trafic de Claude et des autres IA provient de
 *   quelques IP partagées entre tous leurs utilisateurs) ;
 * - /mcp authentifié : par connexion (sid), donc par membre même quand une organisation partage un code d'accès.
 */
import type { NextFunction, Request, Response } from "express";

export function rateLimit(perMinute: number, keyOf: (req: Request) => string) {
  const hits = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = keyOf(req);
    const recent = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= perMinute) {
      res.set("Retry-After", "60").status(429).json({ error: "rate_limited", error_description: "Trop de requêtes : réessayer dans une minute." });
      return;
    }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 10_000) for (const [k, v] of hits) if (now - v[v.length - 1] > 60_000) hits.delete(k);
    next();
  };
}

const jourParis = () => new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });

/**
 * Quota journalier d'appels d'outils (tools/call) par clé, remis à zéro à minuit (heure de Paris).
 * Dépassement : réponse JSON-RPC d'erreur lisible par l'IA (et non un refus HTTP générique).
 */
export function dailyToolQuota(perDay: number, keyOf: (req: Request) => string) {
  let day = jourParis();
  const counts = new Map<string, number>();
  return (req: Request, res: Response, next: NextFunction) => {
    const calls = toolCalls(req.body);
    if (!calls.length) return next();
    const today = jourParis();
    if (today !== day) {
      day = today;
      counts.clear();
    }
    const key = keyOf(req);
    const n = (counts.get(key) ?? 0) + calls.length;
    if (n > perDay) {
      const id = Array.isArray(req.body) ? null : ((req.body as { id?: unknown })?.id ?? null);
      res.status(200).json({
        jsonrpc: "2.0",
        id,
        error: { code: -32000, message: `Quota journalier atteint (${perDay} appels d'outils par connexion). Réessayer demain ou contacter l'administrateur du connecteur.` },
      });
      return;
    }
    counts.set(key, n);
    next();
  };
}

/** Noms des outils appelés dans un corps JSON-RPC (message seul ou lot). */
export function toolCalls(body: unknown): string[] {
  const msgs = Array.isArray(body) ? body : [body];
  return msgs
    .filter((m): m is { method: string; params?: { name?: unknown } } => !!m && typeof m === "object" && (m as { method?: unknown }).method === "tools/call")
    .map((m) => String(m.params?.name ?? ""));
}

export const byIp = (req: Request) => req.ip ?? "inconnu";
/** Par connexion authentifiée (code d'accès + identifiant de connexion). */
export const byConnection = (req: Request) => {
  const e = req.auth?.extra as { u?: string; sid?: string } | undefined;
  return `${e?.u ?? "?"}/${e?.sid ?? "?"}`;
};
