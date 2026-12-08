#!/usr/bin/env node
/**
 * Serveur distant (Streamable HTTP) pour les connecteurs personnalisés Claude : claude.ai, Desktop, mobile, Cowork.
 * Variables : PUBLIC_URL (https://hôte public, sans /mcp), SERVER_SECRET (≥ 32 octets base64url), PORT (8080),
 * CIMD_TRUSTED_HOSTS (hôtes autorisés à publier un document client CIMD ; défaut claude.ai,claude.com),
 * RATE_LIMIT_OAUTH (requêtes/min par IP sur les pages OAuth, défaut 30), RATE_LIMIT_MCP (requêtes/min par jeton, défaut 120),
 * RATE_LIMIT_MCP_ANON (requêtes/min par IP sans jeton, défaut 600), REAUTH_WINDOW_S (défaut 120).
 * Aucune donnée sensible n'est journalisée (ni en-tête Authorization, ni identifiant).
 */
import { fileURLToPath } from "node:url";
import express from "express";
import { hostHeaderValidation, mcpAuthMetadataRouter, originValidation, requireBearerAuth } from "@modelcontextprotocol/express";
import { toNodeHandler } from "@modelcontextprotocol/node";
import {
  createMcpHandler,
  getOAuthProtectedResourceMetadataUrl,
  OAuthError,
  OAuthErrorCode,
  type AuthInfo,
  type OAuthMetadata,
  type OAuthTokenVerifier,
} from "@modelcontextprotocol/server";
import { type Credentials, env } from "../config.js";
import { createServer, VERSION } from "../server.js";
import { authorizeGet, authorizePost, readAccessToken, register, token, type OAuthSettings } from "./oauth.js";
import { homePage } from "./pages.js";
import { lazyAuthGate, MODULE_SCOPES } from "./gate.js";
import { byIp, byToken, rateLimit } from "./ratelimit.js";
import { initSecret } from "./seal.js";

const publicUrl = env("PUBLIC_URL")?.replace(/\/$/, "");
const secret = env("SERVER_SECRET");
if (!publicUrl || !secret) {
  console.error("PUBLIC_URL et SERVER_SECRET sont requis.");
  process.exit(1);
}
initSecret(secret);
const issuer = new URL(publicUrl);
const insecure = issuer.protocol !== "https:";
if (insecure && !["localhost", "127.0.0.1"].includes(issuer.hostname)) {
  console.error("PUBLIC_URL doit être en https (http accepté uniquement pour localhost).");
  process.exit(1);
}
const mcpUrl = new URL("/mcp", issuer);
const settings: OAuthSettings = {
  issuer: issuer.href.replace(/\/$/, ""),
  resource: mcpUrl.href,
  cimdTrustedHosts: (env("CIMD_TRUSTED_HOSTS") ?? "claude.ai,claude.com").split(",").map((h) => h.trim()),
};

const oauthMetadata = {
  issuer: settings.issuer,
  authorization_endpoint: `${settings.issuer}/authorize`,
  token_endpoint: `${settings.issuer}/token`,
  registration_endpoint: `${settings.issuer}/register`,
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"],
  scopes_supported: [...MODULE_SCOPES, "offline_access"],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
} as OAuthMetadata;

const verifier: OAuthTokenVerifier = {
  async verifyAccessToken(t): Promise<AuthInfo> {
    const g = readAccessToken(t);
    if (!g) throw new OAuthError(OAuthErrorCode.InvalidToken, "Jeton invalide ou expiré");
    return { token: t, clientId: g.cid, scopes: g.sc ? g.sc.split(" ") : [], expiresAt: g.exp, resource: new URL(g.rs), extra: { creds: g.c, iat: g.iat } };
  },
};

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", true);
// Sonde de santé avant le contrôle Host : les sondes de l'hébergeur appellent l'adresse interne du conteneur.
app.get("/health", (_req, res) => void res.json({ ok: true, version: VERSION, commit: env("GIT_SHA") ?? "local" }));
// Protection DNS rebinding : seul le nom public (et localhost pour les tests) est accepté.
app.use(hostHeaderValidation([issuer.hostname, "localhost", "127.0.0.1"]));
app.use(express.json({ limit: "4mb" }));
// Logo et polices de la charte, servis localement (aucun appel à un service tiers depuis les pages).
app.use("/static", express.static(fileURLToPath(new URL("../../public", import.meta.url)), { maxAge: "7d", index: false }));
app.use(express.urlencoded({ extended: false, limit: "32kb" }));
app.use(
  mcpAuthMetadataRouter({
    oauthMetadata,
    resourceServerUrl: mcpUrl,
    resourceName: "API publiques françaises",
    scopesSupported: [...MODULE_SCOPES, "offline_access"],
    ...(insecure ? { dangerouslyAllowInsecureIssuerUrl: true } : {}),
  }),
);

app.get("/", (_req, res) => void res.type("html").send(homePage(mcpUrl.href)));
const oauthLimit = rateLimit(Number(env("RATE_LIMIT_OAUTH") ?? 30), byIp);
// Formulaire de connexion : n'accepter que les envois depuis la page du serveur lui-même.
const sameOrigin = originValidation([issuer.hostname]);
app.post("/register", oauthLimit, register);
app.get("/authorize", oauthLimit, (req, res) => void authorizeGet(req, res, settings));
app.post("/authorize", oauthLimit, sameOrigin, (req, res) => void authorizePost(req, res, settings));
app.post("/token", oauthLimit, (req, res) => token(req, res, settings));

const handler = createMcpHandler(({ authInfo }) => createServer((authInfo?.extra?.creds as Credentials | undefined) ?? {}, { allModules: true }));
const nodeHandler = toNodeHandler(handler);
const prmUrl = getOAuthProtectedResourceMetadataUrl(mcpUrl);
const requireAuth = requireBearerAuth({ verifier, expectedResource: mcpUrl, resourceMetadataUrl: prmUrl });
// Jeton facultatif : présent, il est vérifié (401 si invalide ou expiré, Claude le rafraîchit) ; absent, accès aux outils libres.
const optionalAuth: express.RequestHandler = (req, res, next) => (req.headers.authorization ? requireAuth(req, res, next) : next());
const mcpLimit = rateLimit((req) => Number(req.headers.authorization ? (env("RATE_LIMIT_MCP") ?? 120) : (env("RATE_LIMIT_MCP_ANON") ?? 600)), byToken);
app.all("/mcp", mcpLimit, optionalAuth, lazyAuthGate(prmUrl, Number(env("REAUTH_WINDOW_S") ?? 120)), (req, res) => void nodeHandler(req, res, req.body));

const port = Number(env("PORT") ?? 8080);
const server = app.listen(port, "0.0.0.0", () => console.error(`api-publiques-fr ${VERSION} (HTTP) — ${mcpUrl.href} — écoute sur le port ${port}`));

// Traces d'exploitation (journal Scaleway) : arrêt demandé, erreur imprévue, mémoire. Sans elles, une panne ne laisse
// aucune trace (constat du 08/12/2026 : instance injoignable plusieurs heures, journal limité aux démarrages).
const mo = (n: number) => `${Math.round(n / 1_048_576)} Mo`;
const memoire = () => {
  const m = process.memoryUsage();
  return `mémoire : rss ${mo(m.rss)}, tas ${mo(m.heapUsed)}/${mo(m.heapTotal)}, externe ${mo(m.external)}`;
};
const debut = Date.now();
setInterval(() => console.error(`[état] en service depuis ${Math.round((Date.now() - debut) / 3_600_000)} h — ${memoire()}`), 3_600_000).unref();
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    console.error(`[arrêt] signal ${signal} reçu — ${memoire()}`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 10_000).unref();
  });
}
process.on("uncaughtException", (e) => {
  console.error(`[erreur imprévue] ${e instanceof Error ? (e.stack ?? e.message) : String(e)} — ${memoire()}`);
  process.exit(1); // état incertain : laisser la plateforme redémarrer l'instance
});
process.on("unhandledRejection", (e) => console.error(`[promesse rejetée non traitée] ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`));
process.on("exit", (code) => console.error(`[sortie] code ${code}`));
