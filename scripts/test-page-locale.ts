/** Test de la page de connexion locale avec un trousseau simulé : npx tsx scripts/test-page-locale.ts */
import { strict as assert } from "node:assert";
import { request as httpRequest } from "node:http";
import { __setKeyringForTests, credentialsFromKeychain } from "../src/keychain.js";
import { demarrerPageLocale } from "../src/local/page-locale.js";

const store = new Map<string, string>();
class MemEntry {
  constructor(private s: string, private a: string) {}
  getPassword() { const v = store.get(`${this.s}/${this.a}`); if (v === undefined) throw new Error("No entry found"); return v; }
  setPassword(v: string) { store.set(`${this.s}/${this.a}`, v); }
  deletePassword() { return store.delete(`${this.s}/${this.a}`); }
}
__setKeyringForTests(MemEntry);
store.set("api-publiques-fr/insee_api_key", "ancienne-cle-1234");

// Requête HTTP brute (en-têtes Host et Origin maîtrisés).
function req(url: string, opts: { method?: string; host?: string; origin?: string; body?: string } = {}): Promise<{ status: number; text: string }> {
  const u = new URL(url);
  return new Promise((resolve, reject) => {
    const r = httpRequest(
      { hostname: "127.0.0.1", port: u.port, path: u.pathname, method: opts.method ?? "GET",
        headers: { Host: opts.host ?? u.host, ...(opts.origin ? { Origin: opts.origin } : {}), ...(opts.body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) } },
      (res) => { let t = ""; res.on("data", (d) => (t += d)); res.on("end", () => resolve({ status: res.statusCode ?? 0, text: t })); },
    );
    r.on("error", reject);
    if (opts.body) r.write(opts.body);
    r.end();
  });
}

let recu: unknown;
const { url, fermee } = await demarrerPageLocale((c) => (recu = c), { ouvrir: false });
const jeton = url.split("/").pop()!;
const g = await req(url);
assert.equal(g.status, 200);
assert.match(g.text, /INSEE · Sirene/);
assert.match(g.text, /enregistrée …1234/);
assert.match(g.text, /Enregistrer dans le trousseau/);
assert.equal((await req(url, { host: "evil.example" })).status, 403);
assert.equal((await req(url.replace(jeton, "0".repeat(32)))).status, 404);
assert.equal((await req(`${new URL(url).origin}/static/logo-khetys.png`)).status, 200);
const form = (o: Record<string, string>) => new URLSearchParams({ form: jeton, ...o }).toString();
assert.equal((await req(url, { method: "POST", origin: "http://evil.example", body: form({ action: "autoriser" }) })).status, 403);
// Fausse clé INSEE : refusée par l'INSEE (si le réseau répond), rien n'est enregistré.
const t = await req(url, { method: "POST", origin: new URL(url).origin, body: form({ action: "autoriser", insee_api_key: "fausse" }) });
assert.equal(t.status, 200);
assert.equal(store.get("api-publiques-fr/insee_api_key"), "ancienne-cle-1234", "une clé en échec ne doit pas être enregistrée");
// Enregistrement : champs vidés = retrait.
const e = await req(url, { method: "POST", origin: new URL(url).origin, body: form({ action: "autoriser" }) });
assert.match(e.text, /Identifiants enregistrés/);
assert.equal(await fermee, "enregistre");
assert.deepEqual(recu, { inseeApiKey: undefined, pisteClientId: undefined, pisteClientSecret: undefined, pisteSandbox: false, inpiUsername: undefined, inpiPassword: undefined });
assert.equal((await credentialsFromKeychain()).inseeApiKey, undefined);
console.error(`Page locale : affichage, sécurité (Host, jeton, Origin), refus d'une clé en échec (${/Échec|Indisponible/.test(t.text) ? "testée" : "non testée"}), enregistrement et mise à jour à chaud OK`);
