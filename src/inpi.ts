/**
 * Authentification au Registre national des entreprises (INPI) : identifiant (adresse électronique du compte
 * INPI / e-procédures) et mot de passe, échangés contre un jeton.
 * Source : documentations techniques INPI « Accéder aux formalités » v5.0 (août 2026), « Accéder aux actes » v4.0,
 * « Accéder aux comptes annuels » v6.1 (septembre 2026), section « Connexion ».
 *   POST https://registre-national-entreprises.inpi.fr/api/sso/login  {"username": …, "password": …} → {"token": …}
 *   puis en-tête « Authorization: Bearer <token> ». Codes : 401 non authentifié, 403 non habilité, 429 quota journalier.
 */
import { createHash } from "node:crypto";
import { type Credentials, hasInpi } from "./config.js";
import { ApiError, request, type RequestOptions } from "./http.js";

export const RNE_BASE = "https://registre-national-entreprises.inpi.fr/api";
export const RNE_SERVICE = "RNE (INPI)";

/** La documentation ne précise pas la durée du jeton : conservé 20 minutes, renouvelé une fois sur 401. */
const DUREE_JETON_MS = 20 * 60_000;
const cache = new Map<string, { token: string; expiresAt: number }>();
const cacheKey = (c: Credentials) => createHash("sha256").update(`${c.inpiUsername}\n${c.inpiPassword}`).digest("hex");

export async function inpiToken(c: Credentials, signal?: AbortSignal, force = false): Promise<string> {
  if (!hasInpi(c)) {
    throw new Error(
      "RNE (INPI) : compte INPI non renseigné (adresse électronique et mot de passe du compte INPI, avec accès API activé sur data.inpi.fr). Pour le saisir : outil apis_publiques_identifiants (page de connexion dans le navigateur).",
    );
  }
  const key = cacheKey(c);
  const hit = cache.get(key);
  if (!force && hit && hit.expiresAt > Date.now()) return hit.token;
  const res = await request<{ token?: string }>(`${RNE_BASE}/sso/login`, {
    service: RNE_SERVICE,
    method: "POST",
    json: { username: c.inpiUsername, password: c.inpiPassword },
    signal,
  }).catch((e: unknown) => {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
      e.message = `${RNE_SERVICE} : identifiant ou mot de passe refusé (HTTP ${e.status}). Vérifier l'adresse électronique et le mot de passe du compte INPI, et que l'accès API/FTP est activé sur data.inpi.fr.`;
    }
    throw e;
  });
  if (!res.token) throw new Error(`${RNE_SERVICE} : connexion sans jeton dans la réponse.`);
  cache.set(key, { token: res.token, expiresAt: Date.now() + DUREE_JETON_MS });
  if (cache.size > 1000) cache.delete(cache.keys().next().value!);
  return res.token;
}

/** Appel authentifié ; renouvelle le jeton une fois en cas de 401. */
export async function rneRequest<T>(c: Credentials, path: string, opts: Omit<RequestOptions, "headers" | "service">): Promise<T> {
  for (const force of [false, true]) {
    const t = await inpiToken(c, opts.signal, force);
    try {
      return await request<T>(`${RNE_BASE}${path}`, { ...opts, service: RNE_SERVICE, headers: { Authorization: `Bearer ${t}` } });
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401) || force) throw e;
    }
  }
  throw new Error("unreachable");
}
