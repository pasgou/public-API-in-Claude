/**
 * Serveur d'autorisation OAuth 2.1 intégré (même origine que le serveur MCP), conforme aux exigences des
 * connecteurs personnalisés Claude (doc claude.com/docs/connectors/building/authentication) :
 * - enregistrement du client par CIMD (prioritaire pour Claude) ou DCR (repli) ;
 * - PKCE S256 obligatoire, client public (token_endpoint_auth_method = none) ;
 * - grant authorization_code + refresh_token avec rotation ;
 * - /token en application/x-www-form-urlencoded.
 * Sans état : client DCR, code, jetons d'accès et de rafraîchissement sont des blobs scellés (seal.ts).
 * Accès réservé : un code d'accès valide (access.ts) est exigé avant tout test d'identifiants et toute autorisation.
 * Clients sans OAuth (autres IA, outils en ligne de commande) : jeton personnel obtenu sur /jeton, à placer dans
 * l'en-tête Authorization.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import type { Credentials } from "../config.js";
import { type Identity, isActive, verifyCode } from "./access.js";
import { checkCredentials, type Check } from "./check.js";
import { grantedScopes, MODULE_SCOPES, type Scope } from "./gate.js";
import { authorizePage, errorPage, tokenPage } from "./pages.js";
import { open, seal } from "./seal.js";

/** refresh : glissant (renouvelé à chaque rafraîchissement) ; personal : jeton personnel, non renouvelable. */
export const TTL = { form: 900, code: 300, access: 3600, refresh: 30 * 24 * 3600, personal: 90 * 24 * 3600, cookie: 90 * 24 * 3600, client: 10 * 365 * 24 * 3600 };

export interface OAuthSettings {
  issuer: string; // ex. https://mcp.exemple.fr
  resource: string; // ex. https://mcp.exemple.fr/mcp
  cimdTrustedHosts: string[];
}

// ---------- Clients ----------

type Client = { id: string; label: string; redirectUris: string[] };
const cimdCache = new Map<string, { client: Client; until: number }>();

const isLoopback = (u: URL) => ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
/** Schéma privé d'application native (RFC 8252 §7.1, nom de domaine inversé ou nom d'éditeur : cursor://, com.editeur.app:/). */
const isPrivateScheme = (u: URL) => /^[a-z][a-z0-9+-]*(\.[a-z0-9+-]+)*:$/.test(u.protocol) && !["http:", "https:", "javascript:", "data:", "file:", "vbscript:", "blob:", "about:"].includes(u.protocol);
function redirectAllowed(client: Client, redirect: string): boolean {
  let r: URL;
  try {
    r = new URL(redirect);
  } catch {
    return false;
  }
  return client.redirectUris.some((allowed) => {
    if (allowed === redirect) return true;
    const a = new URL(allowed);
    // Boucle locale (Claude Code) : port ignoré.
    return isLoopback(a) && isLoopback(r) && a.protocol === r.protocol && a.hostname === r.hostname && a.pathname === r.pathname;
  });
}

async function resolveClient(clientId: string, s: OAuthSettings): Promise<Client> {
  if (/^https:\/\//.test(clientId)) {
    // Client ID Metadata Document : l'identifiant est l'URL d'un document JSON publié par le client.
    const url = new URL(clientId);
    if (!s.cimdTrustedHosts.includes(url.hostname)) {
      throw new Error(`Client « ${url.hostname} » non autorisé sur ce serveur (CIMD_TRUSTED_HOSTS).`);
    }
    const hit = cimdCache.get(clientId);
    if (hit && hit.until > Date.now()) return hit.client;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000), redirect: "error", headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`Document client inaccessible (HTTP ${res.status}).`);
    const text = await res.text();
    if (text.length > 20_000) throw new Error("Document client trop volumineux.");
    const doc = JSON.parse(text) as { client_id?: string; redirect_uris?: unknown; client_name?: string };
    if (doc.client_id !== clientId) throw new Error("Document client invalide : client_id différent de son URL.");
    if (!Array.isArray(doc.redirect_uris) || !doc.redirect_uris.every((u) => typeof u === "string")) {
      throw new Error("Document client invalide : redirect_uris manquant.");
    }
    // Affichage : l'hôte de l'URL (vérifiable), pas client_name (auto-déclaré).
    const client = { id: clientId, label: url.hostname, redirectUris: doc.redirect_uris as string[] };
    cimdCache.set(clientId, { client, until: Date.now() + 10 * 60_000 });
    return client;
  }
  const c = open<{ r: string[]; n?: string }>("client", clientId);
  if (!c) throw new Error("Client inconnu : reconnecter le connecteur.");
  return { id: clientId, label: c.n ? `${c.n} (enregistrement dynamique)` : "client enregistré dynamiquement", redirectUris: c.r };
}

/** POST /register — enregistrement dynamique (RFC 7591), client public. */
export function register(req: Request, res: Response) {
  const b = (req.body ?? {}) as { redirect_uris?: unknown; client_name?: unknown };
  const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.filter((u): u is string => typeof u === "string") : [];
  const valid = uris.length > 0 && uris.every((u) => {
    try {
      const x = new URL(u);
      return x.protocol === "https:" || (x.protocol === "http:" && isLoopback(x)) || isPrivateScheme(x);
    } catch {
      return false;
    }
  });
  if (!valid) return res.status(400).json({ error: "invalid_redirect_uri", error_description: "redirect_uris : URL https, boucle locale http ou schéma privé d'application requis." });
  const name = typeof b.client_name === "string" ? b.client_name.slice(0, 80) : undefined;
  const clientId = seal("client", { r: uris, n: name }, TTL.client);
  res.status(201).json({
    client_id: clientId,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    redirect_uris: uris,
    client_name: name,
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  });
}

// ---------- Autorisation ----------

/** j = formulaire de la page /jeton (jeton personnel), jamais accepté par /authorize et inversement. */
type FormState = { cid: string; ru: string; cc: string; st?: string; sc: string; rs: string; lb: string; j?: boolean };

const sameResource = (a: string, b: string) => a.replace(/\/$/, "") === b.replace(/\/$/, "");

function redirectWith(res: Response, redirectUri: string, params: Record<string, string | undefined>) {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.set(k, v);
  res.redirect(302, u.toString());
}

/** GET /authorize — vérifie la demande puis affiche la page de connexion. */
export async function authorizeGet(req: Request, res: Response, s: OAuthSettings) {
  const q = req.query as Record<string, string | undefined>;
  let client: Client;
  try {
    if (!q.client_id || !q.redirect_uri) throw new Error("Paramètres client_id et redirect_uri requis.");
    client = await resolveClient(q.client_id, s);
    if (!redirectAllowed(client, q.redirect_uri)) throw new Error("redirect_uri non déclarée pour ce client.");
  } catch (e) {
    // Client ou redirection douteux : ne jamais rediriger (RFC 6749 §4.1.2.1).
    return res.status(400).type("html").send(errorPage((e as Error).message));
  }
  const fail = (error: string, d: string) => redirectWith(res, q.redirect_uri!, { error, error_description: d, state: q.state, iss: s.issuer });
  if (q.response_type !== "code") return fail("unsupported_response_type", "response_type=code attendu");
  if (!q.code_challenge || q.code_challenge_method !== "S256") return fail("invalid_request", "PKCE S256 obligatoire");
  if (q.resource && !sameResource(q.resource, s.resource)) return fail("invalid_target", `resource attendu : ${s.resource}`);
  const form: FormState = { cid: client.id, ru: q.redirect_uri!, cc: q.code_challenge, st: q.state, sc: q.scope ?? "", rs: s.resource, lb: client.label };
  sendForm(req, res, form);
}

/** GET /jeton — page de création d'un jeton personnel (clients MCP sans OAuth). */
export function jetonGet(req: Request, res: Response, s: OAuthSettings) {
  sendForm(req, res, { cid: "jeton-personnel", ru: "", cc: "", sc: "", rs: s.resource, lb: "jeton personnel", j: true });
}

function sendForm(req: Request, res: Response, form: FormState) {
  const saved = readKeysCookie(req);
  const known = isActive(saved) ? saved.u : undefined;
  res.type("html").send(
    authorizePage({
      form: seal("form", form, TTL.form), client: form.lb, values: saved?.c, remember: saved?.p ?? false,
      requested: requestedModules(form.sc), prefilled: Boolean(saved?.c), access: { id: known },
      mode: form.j ? "jeton" : "distant", action: form.j ? "/jeton" : "/authorize",
    }),
  );
}

// ---------- Mémorisation facultative des clés dans le navigateur (cookie scellé, jamais stocké côté serveur) ----------

const COOKIE = "apf_cles";
type Saved = { c?: Credentials; p: boolean; u?: string; k?: string };
/** p = persistant (case « Mémoriser » cochée, 90 jours) ; sinon cookie de session (jusqu'à la fermeture du navigateur).
 *  u, k = identité du code d'accès déjà vérifié sur ce navigateur (évite de le ressaisir à chaque reconnexion). */
function readKeysCookie(req: Request): Saved | undefined {
  const raw = (req.headers.cookie ?? "").split(";").map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`));
  return raw ? open<Saved>("cookie", decodeURIComponent(raw.slice(COOKIE.length + 1))) : undefined;
}
function writeKeysCookie(res: Response, c: Credentials | undefined, id: Identity, persistent: boolean, secure: boolean) {
  // Chemin / : le cookie sert à /authorize et à /jeton (HttpOnly, jamais lu par une page).
  const attrs = `Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
  const value = seal("cookie", { c, p: persistent, u: id.u, k: id.k }, persistent ? TTL.cookie : 12 * 3600);
  res.append("Set-Cookie", `${COOKIE}=; Max-Age=0; Path=/authorize; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`); // ancien chemin (≤ 0.9.1)
  res.append("Set-Cookie", `${COOKIE}=${value}; ${persistent ? `Max-Age=${TTL.cookie}; ` : ""}${attrs}`);
}
const requestedModules = (scope: string): Scope[] => MODULE_SCOPES.filter((m) => scope.split(" ").includes(m));

const used = new Map<string, number>(); // codes déjà échangés (anti-rejeu, instance unique)
function markUsed(jti: string, exp: number): boolean {
  const now = Date.now() / 1000;
  for (const [k, e] of used) if (e < now) used.delete(k);
  if (used.has(jti)) return false;
  used.set(jti, exp);
  return true;
}

const field = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** Accès refusé : journalisé sans le code saisi ni l'adresse IP. */
let refusals = 0;
const logRefusal = () => void (++refusals % 10 === 1 && console.error(`[accès refusé] code d'accès absent ou invalide (${refusals} depuis le démarrage)`));

/**
 * Traitement commun des boutons Tester / Autoriser de /authorize et /jeton. Renvoie les identifiants validés et
 * l'identité du code d'accès, ou undefined si une page (erreur, résultats de test) a déjà été envoyée.
 */
async function handleForm(req: Request, res: Response, f: FormState, b: Record<string, unknown>) {
  const creds: Credentials = {
    inseeApiKey: field(b.insee_api_key),
    pisteClientId: field(b.piste_client_id),
    pisteClientSecret: field(b.piste_client_secret),
    pisteSandbox: b.piste_sandbox === "on",
    inpiUsername: field(b.inpi_username),
    inpiPassword: field(b.inpi_password),
  };
  const remember = b.remember === "on";
  const code = field(b.access_code);
  const saved = readKeysCookie(req);
  // Code saisi prioritaire ; sinon identité déjà vérifiée sur ce navigateur, si elle est toujours active.
  const identity = code ? verifyCode(code) : isActive(saved) ? { u: saved.u, k: saved.k } : undefined;
  const page = (o: { checks?: Check[]; error?: string }) =>
    res.type("html").send(
      authorizePage({
        form: String(b.form), client: f.lb, values: creds, remember, requested: requestedModules(f.sc),
        access: { id: identity?.u, code: identity ? code : undefined, error: !identity },
        mode: f.j ? "jeton" : "distant", action: f.j ? "/jeton" : "/authorize", ...o,
      }),
    );
  // Le code d'accès est contrôlé avant tout appel aux administrations : sans lui, pas de test d'identifiants.
  if (!identity) {
    logRefusal();
    page({ error: code ? "Code d'accès invalide ou révoqué. Vérifier sa saisie ou le demander à l'administrateur du connecteur." : "Saisir le code d'accès remis par l'administrateur du connecteur." });
    return undefined;
  }
  if (Boolean(creds.pisteClientId) !== Boolean(creds.pisteClientSecret)) {
    page({ error: "PISTE : renseigner le Client ID et le Client Secret, ou aucun des deux." });
    return undefined;
  }
  if (Boolean(creds.inpiUsername) !== Boolean(creds.inpiPassword)) {
    page({ error: "INPI : renseigner l'adresse électronique et le mot de passe, ou aucun des deux." });
    return undefined;
  }
  const checks: Check[] = await checkCredentials(creds);
  // Seuls des identifiants refusés bloquent ; une panne d'API (avertissement) n'empêche pas d'autoriser.
  const failed = checks.some((c) => c.level === "error");
  if (b.action === "tester" || failed) {
    page({ checks, error: failed && b.action !== "tester" ? "Identifiants refusés : corriger ou vider les champs en échec, puis valider. Les autres modules restent utilisables." : undefined });
    return undefined;
  }
  // Clés et identité conservées le temps de la session du navigateur (préremplissage lors d'une reconnexion) ;
  // 90 jours si « Mémoriser » est coché.
  writeKeysCookie(res, creds.inseeApiKey || creds.pisteClientId || creds.inpiUsername ? creds : undefined, identity, remember, req.secure || req.protocol === "https");
  return { creds, identity };
}

/** Identifiant de connexion : distingue les membres d'une organisation qui partagent un même code (limites, journal). */
const newSid = () => randomBytes(6).toString("base64url");

/** POST /authorize — boutons Tester / Autoriser / Refuser de la page de connexion. */
export async function authorizePost(req: Request, res: Response, s: OAuthSettings) {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const f = open<FormState>("form", String(b.form ?? ""));
  if (!f || f.j) return res.status(400).type("html").send(errorPage("Demande expirée (15 min) ou invalide. Relancer la connexion depuis l'application."));
  if (b.action === "refuser") return redirectWith(res, f.ru, { error: "access_denied", state: f.st, iss: s.issuer });
  const ok = await handleForm(req, res, f, b);
  if (!ok) return;
  // Portée du jeton = modules effectivement configurés (+ offline_access si demandé).
  const sc = grantedScopes(ok.creds, f.sc.split(" ").includes("offline_access"));
  const code = seal("code", { c: ok.creds, cid: f.cid, ru: f.ru, cc: f.cc, rs: f.rs, sc, u: ok.identity.u, k: ok.identity.k, jti: randomUUID() }, TTL.code);
  console.error(`[connexion] ${ok.identity.u} — ${f.lb}`);
  redirectWith(res, f.ru, { code, state: f.st, iss: s.issuer });
}

/** POST /jeton — délivre un jeton personnel à placer dans l'en-tête Authorization d'un client sans OAuth. */
export async function jetonPost(req: Request, res: Response, s: OAuthSettings) {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const f = open<FormState>("form", String(b.form ?? ""));
  if (!f || !f.j) return res.status(400).type("html").send(errorPage("Demande expirée (15 min) ou invalide. Recharger la page /jeton."));
  if (b.action === "refuser") return res.redirect(302, "/");
  const ok = await handleForm(req, res, f, b);
  if (!ok) return;
  const g: Grant = { c: ok.creds, cid: "jeton-personnel", rs: s.resource, sc: grantedScopes(ok.creds, false), iat: Math.floor(Date.now() / 1000), u: ok.identity.u, k: ok.identity.k, sid: newSid() };
  console.error(`[jeton personnel] ${g.u}/${g.sid}`);
  res.set("Cache-Control", "no-store").type("html").send(tokenPage(seal("personal", g, TTL.personal), new Date((g.iat + TTL.personal) * 1000), s.resource));
}

// ---------- Jetons ----------

/** iat = date de l'autorisation (conservée lors des rafraîchissements) ; u, k = code d'accès ; sid = connexion. */
type Grant = { c: Credentials; cid: string; rs: string; sc: string; iat: number; u: string; k: string; sid: string };

function issue(res: Response, g: Grant) {
  res.set("Cache-Control", "no-store").json({
    access_token: seal("access", g, TTL.access),
    token_type: "Bearer",
    expires_in: TTL.access,
    refresh_token: seal("refresh", g, TTL.refresh),
    scope: g.sc || undefined,
  });
}

const tokenError = (res: Response, error: string, d: string, status = 400) =>
  res.status(status).set("Cache-Control", "no-store").json({ error, error_description: d });

/** POST /token — authorization_code (PKCE) et refresh_token (rotation). */
export function token(req: Request, res: Response, s: OAuthSettings) {
  if (!req.is("application/x-www-form-urlencoded")) return tokenError(res, "invalid_request", "Content-Type application/x-www-form-urlencoded attendu", 415);
  const b = req.body as Record<string, string | undefined>;
  if (b.resource && !sameResource(b.resource, s.resource)) return tokenError(res, "invalid_target", `resource attendu : ${s.resource}`);

  if (b.grant_type === "authorization_code") {
    const c = open<Omit<Grant, "iat" | "sid"> & { ru: string; cc: string; jti: string }>("code", b.code ?? "");
    if (!c) return tokenError(res, "invalid_grant", "Code invalide ou expiré");
    if (c.cid !== b.client_id) return tokenError(res, "invalid_grant", "Code émis pour un autre client");
    if (c.ru !== b.redirect_uri) return tokenError(res, "invalid_grant", "redirect_uri différente de celle de l'autorisation");
    const challenge = createHash("sha256").update(b.code_verifier ?? "").digest("base64url");
    if (!b.code_verifier || challenge !== c.cc) return tokenError(res, "invalid_grant", "code_verifier PKCE invalide");
    if (!isActive(c)) return tokenError(res, "invalid_grant", "Code d'accès révoqué");
    if (!markUsed(c.jti, c.exp)) return tokenError(res, "invalid_grant", "Code déjà utilisé");
    return issue(res, { c: c.c, cid: c.cid, rs: c.rs, sc: c.sc, iat: Math.floor(Date.now() / 1000), u: c.u, k: c.k, sid: newSid() });
  }

  if (b.grant_type === "refresh_token") {
    const r = open<Grant>("refresh", b.refresh_token ?? "");
    if (!r) return tokenError(res, "invalid_grant", "Jeton de rafraîchissement invalide ou expiré");
    if (b.client_id && b.client_id !== r.cid) return tokenError(res, "invalid_grant", "Jeton émis pour un autre client");
    // Jetons antérieurs aux codes d'accès (sans u) ou code révoqué : reconnexion obligatoire.
    if (!isActive(r)) return tokenError(res, "invalid_grant", "Accès révoqué ou connexion antérieure aux codes d'accès : reconnecter le connecteur");
    return issue(res, { c: r.c, cid: r.cid, rs: r.rs, sc: r.sc, iat: r.iat ?? 0, u: r.u, k: r.k, sid: r.sid ?? newSid() });
  }

  return tokenError(res, "unsupported_grant_type", "authorization_code ou refresh_token");
}

/** Lecture d'un jeton d'accès (OAuth) ou d'un jeton personnel ; refusé si son code d'accès n'est plus actif. */
export function readAccessToken(t: string) {
  const g = open<Grant>("access", t) ?? open<Grant>("personal", t);
  return g && isActive(g) ? g : undefined;
}
