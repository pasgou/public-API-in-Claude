/**
 * Test du stockage Scaleway Secret Manager contre une imitation locale de l'API v1beta1 (chemins et champs du SDK Go
 * officiel) : création du secret au premier écrit, versions successives, lecture de « latest_enabled », suppression de
 * la version précédente, en-tête X-Auth-Token.
 * Usage : npx tsx scripts/test-secret-manager.ts
 */
import { strict as assert } from "node:assert";
import { createServer } from "node:http";
import { ScalewayBackend } from "../src/remote/store.js";

type Version = { revision: number; data: string; enabled: boolean };
const secrets = new Map<string, { name: string; project: string; versions: Version[] }>();
const log: string[] = [];
const srv = createServer(async (req, res) => {
  let body = "";
  for await (const c of req) body += c;
  const url = new URL(req.url!, "http://x");
  log.push(`${req.method} ${url.pathname}`);
  const send = (code: number, v: unknown) => (res.writeHead(code, { "Content-Type": "application/json" }), res.end(JSON.stringify(v)));
  if (req.headers["x-auth-token"] !== "cle-test") return send(401, { message: "unauthorized" });
  const p = url.pathname.replace("/secret-manager/v1beta1/regions/fr-par", "");
  let m: RegExpMatchArray | null;
  if (req.method === "GET" && p === "/secrets") {
    const list = [...secrets].filter(([, s]) => s.name === url.searchParams.get("name") && s.project === url.searchParams.get("project_id")).map(([id, s]) => ({ id, name: s.name }));
    return send(200, { secrets: list, total_count: list.length });
  }
  if (req.method === "POST" && p === "/secrets") {
    const b = JSON.parse(body);
    assert.equal(b.type, "opaque");
    const id = `s${secrets.size + 1}`;
    secrets.set(id, { name: b.name, project: b.project_id, versions: [] });
    return send(200, { id, name: b.name });
  }
  if (req.method === "POST" && (m = p.match(/^\/secrets\/(\w+)\/versions$/))) {
    const s = secrets.get(m[1])!;
    const b = JSON.parse(body);
    if (b.disable_previous && s.versions.length) s.versions[s.versions.length - 1].enabled = false;
    const revision = (s.versions.at(-1)?.revision ?? 0) + 1;
    s.versions.push({ revision, data: b.data, enabled: true });
    return send(200, { revision, secret_id: m[1] });
  }
  if (req.method === "GET" && (m = p.match(/^\/secrets\/(\w+)\/versions\/latest_enabled\/access$/))) {
    const v = secrets.get(m[1])?.versions.filter((x) => x.enabled).at(-1);
    return v ? send(200, { secret_id: m[1], revision: v.revision, data: v.data, type: "opaque" }) : send(404, { message: "not found" });
  }
  if (req.method === "DELETE" && (m = p.match(/^\/secrets\/(\w+)\/versions\/(\d+)$/))) {
    const s = secrets.get(m[1])!;
    s.versions = s.versions.filter((x) => x.revision !== Number(m![2]));
    return (res.writeHead(204), res.end());
  }
  send(404, { message: "route inconnue" });
});
await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
const api = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;

const b = new ScalewayBackend("cle-test", "projet-1", "fr-par", "api-publiques-fr-codes", api);
assert.deepEqual(await b.read(), [], "secret absent : liste vide attendue");
const r1 = { id: "marie.d", h: "a".repeat(64), role: "user" as const, type: "personne" as const, cree: "2026-12-11T00:00:00Z" };
await b.write([r1]);
assert.deepEqual(await b.read(), [r1]);
await b.write([r1, { ...r1, id: "org.cabinet", type: "organisation" }]);
assert.equal((await b.read()).length, 2);
const s = [...secrets.values()][0];
assert.equal(secrets.size, 1, "secret créé plusieurs fois");
assert.deepEqual(s.versions.map((v) => v.revision), [2], "version précédente non supprimée");
// Nouvelle instance (redémarrage) : retrouve le secret par son nom.
assert.equal((await new ScalewayBackend("cle-test", "projet-1", "fr-par", "api-publiques-fr-codes", api).read()).length, 2);
await assert.rejects(new ScalewayBackend("mauvaise", "projet-1", "fr-par", "api-publiques-fr-codes", api).read(), /HTTP 401/);
srv.close();
console.error(`✓ Secret Manager (imitation) : ${log.length} appels — ${[...new Set(log)].join(" ; ")}`);
console.error("Test Secret Manager OK");
