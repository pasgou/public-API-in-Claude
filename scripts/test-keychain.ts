/** Test de la logique trousseau avec un trousseau simulé en mémoire : npx tsx scripts/test-keychain.ts */
import { strict as assert } from "node:assert";
import { __setKeyringForTests, credentialsFromKeychain, keychainAvailable, localCredentials, writeField } from "../src/keychain.js";

const store = new Map<string, string>();
class MemEntry {
  constructor(private s: string, private a: string) {}
  getPassword() { const v = store.get(`${this.s}/${this.a}`); if (v === undefined) throw new Error("No entry found"); return v; }
  setPassword(v: string) { store.set(`${this.s}/${this.a}`, v); }
  deletePassword() { return store.delete(`${this.s}/${this.a}`); }
}
__setKeyringForTests(MemEntry);

assert.equal(await keychainAvailable(), true);
await writeField("inseeApiKey", "cle-1234");
await writeField("pisteClientId", "id-abcd");
await writeField("pisteClientSecret", "sec-wxyz");
await writeField("pisteSandbox", "true");
await writeField("inpiUsername", "compte@exemple.fr");
await writeField("inpiPassword", "mdp-5678");
assert.deepEqual(await credentialsFromKeychain(), { inseeApiKey: "cle-1234", pisteClientId: "id-abcd", pisteClientSecret: "sec-wxyz", pisteSandbox: true, inpiUsername: "compte@exemple.fr", inpiPassword: "mdp-5678" });
assert.ok([...store.keys()].every((k) => k.startsWith("api-publiques-fr/")), "service attendu : api-publiques-fr");

const mixed = await localCredentials({ inseeApiKey: "env-9999" });
assert.equal(mixed.inseeApiKey, "env-9999");
assert.equal(mixed.source.inseeApiKey, "environnement");
assert.equal(mixed.pisteClientId, "id-abcd");
assert.equal(mixed.source.pisteClientId, "trousseau");

await writeField("inseeApiKey", undefined);
assert.equal((await credentialsFromKeychain()).inseeApiKey, undefined);
console.error("Trousseau (simulé) : écriture, lecture, priorité de l'environnement, suppression OK");
