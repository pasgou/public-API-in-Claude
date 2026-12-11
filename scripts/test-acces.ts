/**
 * Tests unitaires : codes administrateurs fixes, codes du stockage (création, remplacement, révocation, expiration,
 * relecture), stockage indisponible, et plafonds amont partagés.
 * Usage : npx tsx scripts/test-acces.ts
 */
import { strict as assert } from "node:assert";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateCode, hashCode, initAccess, initStore, isActive, isAdmin, listRecords, mutate, refreshStore, storeStatus, verifyCode } from "../src/remote/access.js";
import { FileBackend, type Backend, type CodeRecord } from "../src/remote/store.js";
import { attendreTour } from "../src/http.js";

const dir = await mkdtemp(join(tmpdir(), "apf-codes-"));
try {
  // Administrateurs fixes
  const adm = generateCode();
  assert.match(adm, /^APF-[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
  assert.equal(initAccess(`pascal.g:${hashCode(adm)}`), 1);
  const ia = verifyCode(adm.toLowerCase().replace(/-/g, " "));
  assert.equal(ia?.u, "pascal.g");
  assert.ok(isAdmin(ia));
  assert.equal(verifyCode("APF-AAAA-AAAA-AAAA-AAAA"), undefined);
  assert.equal(verifyCode(""), undefined);
  assert.ok(!isActive({ u: "pascal.g" }), "identité sans empreinte acceptée");
  assert.throws(() => initAccess("x:trop-court"), /trop court/);
  assert.throws(() => initAccess("Majuscules:APF-AAAA-AAAA-AAAA-AAAA-AAAA"), /mal formée/);
  // Code en clair choisi par l'administrateur (secret GitHub), casse et ponctuation ignorées.
  initAccess("secours:Kz7-pQ2m-Xw9r-Tb4n-Hc6v-Ld8s");
  assert.equal(verifyCode("KZ7PQ2MXW9RTB4NHC6VLD8S")?.u, "secours");
  initAccess(`pascal.g:${hashCode(adm)}`);
  console.error("✓ codes administrateurs fixes");

  // Stockage fichier
  const file = join(dir, "codes.json");
  await initStore(new FileBackend(file), 3_600_000);
  const c1 = generateCode();
  const c2 = generateCode();
  await mutate((l) => void l.push({ id: "marie.d", h: hashCode(c1), role: "user", type: "personne", cree: new Date().toISOString() }));
  await mutate((l) => void l.push({ id: "org.cabinet", h: hashCode(c2), role: "user", type: "organisation", cree: new Date().toISOString() }));
  const im = verifyCode(c1);
  assert.equal(im?.u, "marie.d");
  assert.ok(isActive(im) && !isAdmin(im));
  assert.equal(verifyCode(c2)?.u, "org.cabinet");
  console.error("✓ création de codes (personne, organisation), sans droit d'administration");

  // Remplacement : l'ancien code et ses jetons sont refusés, le nouveau fonctionne.
  const c1b = generateCode();
  await mutate((l) => void (l.find((x) => x.id === "marie.d")!.h = hashCode(c1b)));
  assert.ok(!isActive(im), "jeton de l'ancien code encore accepté");
  assert.equal(verifyCode(c1), undefined);
  assert.ok(isActive(verifyCode(c1b)));
  // Révocation immédiate
  const io = verifyCode(c2);
  await mutate((l) => void (l.find((x) => x.id === "org.cabinet")!.revoque = new Date().toISOString()));
  assert.ok(!isActive(io));
  assert.equal(verifyCode(c2), undefined);
  // Expiration (date passée)
  await mutate((l) => void (l.find((x) => x.id === "marie.d")!.expire = "2000-01-01"));
  assert.ok(!isActive(verifyCode(c1b) ?? { u: "marie.d", k: hashCode(c1b).slice(0, 16) }));
  assert.equal(listRecords().filter((r) => r.actif).length, 0);
  console.error("✓ remplacement, révocation et expiration à effet immédiat");

  // Relecture : une modification extérieure du stockage est prise en compte.
  const c3 = generateCode();
  const ext: CodeRecord[] = [{ id: "jean.m", h: hashCode(c3), role: "admin", type: "personne", cree: new Date().toISOString() }];
  await writeFile(file, JSON.stringify({ version: 1, codes: ext }));
  await refreshStore();
  assert.ok(isAdmin(verifyCode(c3)));
  console.error("✓ relecture du stockage (code administrateur du stockage)");

  // Stockage indisponible : la dernière liste connue reste appliquée, les administrateurs fixes aussi.
  const panne: Backend = { label: "panne", read: () => Promise.reject(new Error("indisponible")), write: () => Promise.reject(new Error("indisponible")) };
  await initStore(panne, 3_600_000).catch(() => undefined);
  assert.ok(isAdmin(verifyCode(adm)));
  assert.match(storeStatus().error ?? "", /indisponible/);
  await assert.rejects(mutate(() => undefined), /indisponible/);
  console.error("✓ stockage indisponible : administrateurs fixes valables, écriture refusée");
} finally {
  await rm(dir, { recursive: true, force: true });
}

// Plafond amont : 6 requêtes/s pour Recherche d'entreprises → la 7e attend environ une seconde.
const url = new URL("https://recherche-entreprises.api.gouv.fr/search?q=x");
const t0 = Date.now();
await Promise.all(Array.from({ length: 7 }, () => attendreTour(url, "test")));
const dt = Date.now() - t0;
assert.ok(dt >= 950 && dt < 3000, `attente ${dt} ms`);
console.error(`✓ plafond amont partagé (7e requête servie après ${dt} ms)`);
console.error("Tests des accès OK");
process.exit(0);
