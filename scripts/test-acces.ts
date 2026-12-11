/**
 * Tests unitaires : codes d'accès (vérification, normalisation, révocation, remplacement) et plafonds amont partagés.
 * Usage : npx tsx scripts/test-acces.ts
 */
import { strict as assert } from "node:assert";
import { generateCode, hashCode, initAccess, isActive, verifyCode } from "../src/remote/access.js";
import { attendreTour } from "../src/http.js";

const a = generateCode();
const b = generateCode();
assert.match(a, /^APF-[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
assert.equal(initAccess(`marie.d:${hashCode(a)}\norg.copagex:${hashCode(b)}`), 2);
const ia = verifyCode(a.toLowerCase().replace(/-/g, " "));
assert.equal(ia?.u, "marie.d");
assert.equal(verifyCode(b)?.u, "org.copagex");
assert.equal(verifyCode("APF-AAAA-AAAA-AAAA-AAAA"), undefined);
assert.equal(verifyCode(""), undefined);
assert.ok(isActive(ia));
assert.ok(!isActive({ u: "marie.d" }), "identité sans empreinte acceptée");
assert.ok(!isActive({ u: "marie.d", k: verifyCode(b)!.k }), "empreinte d'un autre code acceptée");
console.error("✓ vérification et normalisation des codes");

// Révocation : entrée retirée → identité inactive ; nouveau code pour le même identifiant → anciens jetons refusés.
initAccess(`org.copagex:${hashCode(b)}`);
assert.ok(!isActive(ia));
const a2 = generateCode();
initAccess(`marie.d:${hashCode(a2)},org.copagex:${hashCode(b)}`);
assert.ok(!isActive(ia), "ancien code encore actif après remplacement");
assert.ok(isActive(verifyCode(a2)));
assert.throws(() => initAccess("marie.d:pas-une-empreinte"), /entrée n° 1 mal formée/);
assert.equal(initAccess(""), 0);
assert.equal(verifyCode(a2), undefined);
console.error("✓ révocation, remplacement de code, configuration invalide ou vide");

// Plafond amont : 6 requêtes/s pour Recherche d'entreprises → la 7e attend environ une seconde.
const url = new URL("https://recherche-entreprises.api.gouv.fr/search?q=x");
const t0 = Date.now();
await Promise.all(Array.from({ length: 7 }, () => attendreTour(url, "test")));
const dt = Date.now() - t0;
assert.ok(dt >= 950 && dt < 3000, `attente ${dt} ms`);
console.error(`✓ plafond amont partagé (7e requête servie après ${dt} ms)`);
console.error("Tests des accès OK");
