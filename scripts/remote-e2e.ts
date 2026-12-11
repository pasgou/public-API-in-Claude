/**
 * Test de bout en bout du serveur distant : simule le parcours de Claude ou d'une autre IA (DCR → /authorize → page de
 * connexion avec code d'accès → code → /token → appel MCP authentifié → refresh), puis le jeton personnel (/jeton).
 * Commence par la page /admin : connexion administrateur, création du code d'accès utilisé ensuite ; finit par sa
 * révocation (effet immédiat).
 * Usage : PUBLIC_URL=http://localhost:8080 SERVER_SECRET=… ADMIN_CODES="admin:<code>" CODES_FILE=/tmp/codes.json node dist/remote/main.js &
 * puis BASE=http://localhost:8080 ADMIN_CODE=<code> npx tsx scripts/remote-e2e.ts
 */
import { strict as assert } from "node:assert";
import { createHash, randomBytes } from "node:crypto";
import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const BASE = process.env.BASE ?? "http://localhost:8080";
const REDIRECT = "http://localhost:3118/callback";
const ok = (m: string) => console.error(`✓ ${m}`);
const ADMIN_CODE = process.env.ADMIN_CODE ?? "";
assert.ok(ADMIN_CODE, "variable ADMIN_CODE (code déclaré dans ADMIN_CODES du serveur) requise");

// 0. Administration : connexion, création d'un code d'accès
const formPost = (path: string, body: Record<string, string>, cookie?: string) =>
  fetch(`${BASE}${path}`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", ...(cookie ? { Cookie: cookie } : {}) }, body: new URLSearchParams(body) });
assert.match(await (await fetch(`${BASE}/admin`)).text(), /Code administrateur/);
assert.equal((await formPost("/admin/connexion", { code: "APF-AAAA-AAAA-AAAA-AAAA" })).status, 401);
assert.equal((await formPost("/admin/creer", { id: "intrus" })).status, 401, "création sans session acceptée");
const login = await formPost("/admin/connexion", { code: ADMIN_CODE });
assert.equal(login.status, 303);
const adminCookie = (login.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).find((c) => c.startsWith("apf_admin="))!;
assert.ok(adminCookie, "session administrateur absente");
const created = await (await formPost("/admin/creer", { id: "e2e", type: "personne", note: "test de bout en bout" }, adminCookie)).text();
const CODE = created.match(/APF(-[A-Z2-9]{4}){4}/)?.[0];
assert.ok(CODE, "code créé non affiché");
assert.ok(created.includes(`${BASE}/mcp`) && created.includes(`${BASE}/jeton`), "message prêt à envoyer incomplet");
assert.ok(/existe déjà/.test(await (await formPost("/admin/creer", { id: "e2e" }, adminCookie)).text()), "doublon accepté");
const orgPage = await (await formPost("/admin/creer", { id: "cabinet", type: "organisation" }, adminCookie)).text();
const ORG = orgPage.match(/APF(-[A-Z2-9]{4}){4}/)![0];
assert.ok(orgPage.includes("org.cabinet") && /commun à votre organisation/.test(orgPage));
assert.equal((await formPost("/admin/connexion", { code: CODE })).status, 401, "code utilisateur accepté comme administrateur");
ok("administration : connexion, création de codes (personne, organisation), refus sans droit");

// 1. Sans jeton : tout appel est refusé (401 + WWW-Authenticate), y compris initialize et les outils libres
const rpc = (method: string, params: object, token?: string) =>
  fetch(`${BASE}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "anon", version: "1" } });
assert.equal(init.status, 401);
assert.equal((await rpc("tools/call", { name: "bofip_rechercher", arguments: { texte: "x" } })).status, 401);
assert.equal((await rpc("tools/list", {}, "jeton-bidon")).status, 401);
const www = init.headers.get("www-authenticate") ?? "";
assert.match(www, /resource_metadata="([^"]+)"/);
const prm = await (await fetch(www.match(/resource_metadata="([^"]+)"/)![1])).json();
assert.equal(prm.resource, `${BASE}/mcp`);
const as = await (await fetch(`${prm.authorization_servers[0]}/.well-known/oauth-authorization-server`)).json();
assert.deepEqual(as.code_challenge_methods_supported, ["S256"]);
assert.equal(as.client_id_metadata_document_supported, true);
ok("sans jeton ou jeton invalide : 401 + WWW-Authenticate, découverte PRM / AS");

// 2. DCR
const reg = await fetch(as.registration_endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ redirect_uris: [REDIRECT], client_name: "e2e" }) });
assert.equal(reg.status, 201);
const { client_id } = await reg.json();
const regApp = await fetch(as.registration_endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ redirect_uris: ["cursor://editeur.exemple/oauth/callback"] }) });
assert.equal(regApp.status, 201, "schéma privé d'application refusé");
const regJs = await fetch(as.registration_endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ redirect_uris: ["javascript:alert(1)"] }) });
assert.equal(regJs.status, 400);
ok("enregistrement dynamique (https, boucle locale, schéma privé d'application ; javascript: refusé)");

// 3. Autorisation (port différent sur boucle locale : doit être accepté)
const verifier = randomBytes(32).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");
const redirectUsed = "http://localhost:4555/callback";
const authUrl = `${as.authorization_endpoint}?${new URLSearchParams({ response_type: "code", client_id, redirect_uri: redirectUsed, code_challenge: challenge, code_challenge_method: "S256", state: "xyz", resource: prm.resource, scope: "offline_access" })}`;
const page = await (await fetch(authUrl)).text();
const form = page.match(/name="form" value="([^"]+)"/)?.[1];
assert.match(page, /ne conserve pas d'identifiants/, "avertissement de perte des clés absent");
assert.ok(form, "page de connexion sans formulaire");
const post = (body: Record<string, string>) =>
  fetch(as.authorization_endpoint, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body) });
assert.match(page, /name="access_code"/, "champ code d'accès absent");
const sansCode = await (await post({ form, action: "autoriser" })).text();
assert.ok(/Saisir le code d(&#39;|')accès/.test(sansCode), "message « code d'accès manquant » absent");
const mauvaisCode = await (await post({ form, action: "tester", access_code: "APF-AAAA-AAAA-AAAA-AAAA", insee_api_key: "fausse-cle" })).text();
assert.ok(/Code d(&#39;|')accès invalide/.test(mauvaisCode), "message « code invalide » absent");
assert.ok(!/Échec/.test(mauvaisCode), "identifiants testés sans code d'accès valide");
ok("sans code d'accès valide : ni test d'identifiants ni autorisation");
const bad = await post({ form, action: "autoriser", access_code: CODE, insee_api_key: "fausse-cle" });
assert.equal(bad.status, 200);
assert.match(await bad.text(), /Échec/);
ok("clé invalide refusée sur la page de connexion");
const auth = await post({ form, action: "autoriser", access_code: CODE.toLowerCase().replace(/-/g, " ") });
assert.equal(auth.status, 302, "code saisi en minuscules avec espaces refusé");
const cookie = (auth.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).filter((c) => /^apf_cles=./.test(c)).pop();
assert.ok(cookie, "cookie d'identité absent");
// Reconnexion sur le même navigateur : code non redemandé.
const page2 = await (await fetch(authUrl, { headers: { Cookie: cookie } })).text();
assert.ok(page2.includes("Accès déjà vérifié sur ce navigateur (<b>e2e</b>)"), "identité mémorisée absente");
const form2 = page2.match(/name="form" value="([^"]+)"/)![1];
const auth2 = await fetch(as.authorization_endpoint, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie }, body: new URLSearchParams({ form: form2, action: "autoriser" }) });
assert.equal(auth2.status, 302);
ok("reconnexion sur le même navigateur sans ressaisir le code");
const loc = new URL(auth.headers.get("location")!);
assert.equal(loc.searchParams.get("state"), "xyz");
const code = loc.searchParams.get("code")!;
ok("autorisation → code");

// 4. Jeton
const tok = (body: Record<string, string>) => fetch(as.token_endpoint, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body) });
assert.equal((await tok({ grant_type: "authorization_code", code, client_id, redirect_uri: redirectUsed, code_verifier: "mauvais" })).status, 400);
const t1 = await (await tok({ grant_type: "authorization_code", code, client_id, redirect_uri: redirectUsed, code_verifier: verifier, resource: prm.resource })).json();
assert.ok(t1.access_token && t1.refresh_token, JSON.stringify(t1));
assert.equal((await tok({ grant_type: "authorization_code", code, client_id, redirect_uri: redirectUsed, code_verifier: verifier })).status, 400);
ok("échange du code (PKCE vérifié, rejeu refusé)");

// 5. Appel MCP authentifié (jeton sans clé INSEE)
const client = new Client({ name: "e2e", version: "1" });
await client.connect(new StreamableHTTPClientTransport(new URL(prm.resource), { requestInit: { headers: { Authorization: `Bearer ${t1.access_token}` } } }));
const names = (await client.listTools()).tools.map((t) => t.name);
assert.equal(names.length, 32, names.join(","));
const r = await client.callTool({ name: "bofip_rechercher", arguments: { texte: "crédit d'impôt recherche", limite: 1 } });
assert.ok(!r.isError, JSON.stringify(r.content));
ok(`appel MCP authentifié (${names.length} outils)`);
// Jeton sans clé INSEE ni compte INPI : réponse du connecteur (et non refus HTTP générique) indiquant comment faire.
const texte = (x: Awaited<ReturnType<typeof client.callTool>>) => (x.content as Array<{ text?: string }>).map((c) => c.text ?? "").join("");
const sansCle = await client.callTool({ name: "sirene_unite_legale", arguments: { siren: "000000000" } });
assert.ok(sansCle.isError && /apis_publiques_identifiants/.test(texte(sansCle)), texte(sansCle));
const sansInpi = await client.callTool({ name: "rne_entreprise", arguments: { siren: "000000000" } });
assert.ok(sansInpi.isError && /compte INPI/.test(texte(sansInpi)), texte(sansInpi));
ok("outil protégé sans identifiants dans le jeton : message explicite du connecteur");
const ident = await client.callTool({ name: "apis_publiques_identifiants", arguments: {} });
assert.ok(!ident.isError && /Reconnecter le connecteur/.test(texte(ident)) && /Déconnecter/.test(texte(ident)), texte(ident));
ok("apis_publiques_identifiants : marche à suivre de reconnexion");
await client.close();

// 6. Rafraîchissement
const t2 = await (await tok({ grant_type: "refresh_token", refresh_token: t1.refresh_token, client_id })).json();
assert.ok(t2.access_token && t2.refresh_token && t2.refresh_token !== t1.refresh_token);
ok("rafraîchissement avec rotation");

// 7. Jeton personnel (client MCP sans OAuth)
const pj = await (await fetch(`${BASE}/jeton`)).text();
const formJ = pj.match(/name="form" value="([^"]+)"/)![1];
assert.equal((await post({ form: formJ, action: "autoriser", access_code: CODE })).status, 400, "formulaire /jeton accepté par /authorize");
const rj = await fetch(`${BASE}/jeton`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ form: formJ, action: "autoriser", access_code: CODE }) });
const personnel = (await rj.text()).match(/<textarea[^>]*>([^<]+)<\/textarea>/)?.[1];
assert.ok(personnel, "jeton personnel absent");
const viaJeton = new Client({ name: "autre-ia", version: "1" });
await viaJeton.connect(new StreamableHTTPClientTransport(new URL(prm.resource), { requestInit: { headers: { Authorization: `Bearer ${personnel}` } } }));
assert.equal((await viaJeton.listTools()).tools.length, 32);
await viaJeton.close();
assert.equal((await tok({ grant_type: "refresh_token", refresh_token: personnel!, client_id })).status, 400, "jeton personnel accepté comme jeton de rafraîchissement");
ok("jeton personnel : utilisable en en-tête Authorization, non rafraîchissable");

// 8. Code d'organisation : deux membres, deux connexions distinctes
const rjo = await fetch(`${BASE}/jeton`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ form: formJ, action: "autoriser", access_code: ORG }) });
assert.ok(/<textarea[^>]*>[^<]+<\/textarea>/.test(await rjo.text()), "code d'organisation refusé");
ok("code d'organisation accepté");

// 9. Révocation depuis /admin : effet immédiat sur tous les jetons du code
assert.equal((await rpc("tools/list", {}, personnel)).status, 200);
const rev = await (await formPost("/admin/revoquer", { id: "e2e" }, adminCookie)).text();
assert.ok(/révoqué/.test(rev));
assert.equal((await rpc("tools/list", {}, personnel)).status, 401, "jeton personnel accepté après révocation");
assert.equal((await rpc("tools/list", {}, t2.access_token)).status, 401, "jeton OAuth accepté après révocation");
assert.equal((await tok({ grant_type: "refresh_token", refresh_token: t2.refresh_token, client_id })).status, 400, "rafraîchissement accepté après révocation");
const rempl = await (await formPost("/admin/remplacer", { id: "e2e" }, adminCookie)).text();
const CODE2 = rempl.match(/APF(-[A-Z2-9]{4}){4}/)![0];
assert.notEqual(CODE2, CODE);
ok("révocation immédiate (jetons OAuth, jeton personnel, rafraîchissement), réactivation par nouveau code");
console.error("E2E distant OK");
