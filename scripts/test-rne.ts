/**
 * Contrôle du module RNE (INPI) sans compte : décodage des exemples de la documentation technique INPI
 * (formalités v5.0 annexe 3 ; comptes annuels v6.1 § C–D), puis refus d'identifiants factices par l'API réelle.
 * Usage : npx tsx scripts/test-rne.ts
 */
import { strict as assert } from "node:assert";
import { inpiToken } from "../src/inpi.js";
import { comptes, synthese } from "../src/tools/rne.js";

// Annexe 3 (personne morale), extrait — données de l'exemple officiel.
const pm = {
  siren: "000000000",
  diffusionCommerciale: false,
  content: {
    formeExerciceActivitePrincipale: "COMMERCIALE",
    natureCreation: { formeJuridique: "5410", microEntreprise: null },
    personneMorale: {
      identite: {
        entreprise: { denomination: "INPI", formeJuridique: "5410" },
        description: { objet: "administration", sigle: "INPI", duree: 99, dateClotureExerciceSocial: "3112", montantCapital: 0, ess: true, natureGerance: "6" },
        nomsDeDomaine: [{ nomDomaine: "inpi.fr" }],
      },
      adresseEntreprise: { adresse: { codePays: "FRA", codePostal: "92400", commune: "Courbevoie", typeVoie: "RUE", voie: "des Minimes", numVoie: "15" } },
      composition: {
        pouvoirs: [
          {
            individu: { descriptionPersonne: { numeroSecu: "151019240000000", prenoms: ["Jean"], situationMatrimoniale: "4" } },
            roleEntreprise: "30",
            typeDePersonne: "INDIVIDU",
            beneficiaireEffectif: true,
            secondRoleEntreprise: "66",
          },
        ],
      },
      autresEtablissements: [{ descriptionEtablissement: { rolePourEntreprise: "3" }, activites: [{ indicateurPrincipal: true, dateDebut: "1951-01-01", formeExercice: "COMMERCIALE", descriptionDetaillee: "administration", origine: { typeOrigine: "1" } }] }],
    },
  },
};
const s = synthese(pm) as Record<string, unknown>;
const texte = JSON.stringify(s);
assert.equal(s.denomination, "INPI");
assert.match(String(s.forme_juridique), /\D/, "forme juridique décodée");
assert.equal(s.cloture_exercice, "31/12");
assert.match(String(s.siege), /15 RUE des Minimes, 92400 Courbevoie/);
assert.match(texte, /prospection/, "opposition à la prospection signalée");
assert.ok(!texte.includes("151019240000000") && !texte.includes("beneficiaire"), "données sensibles exclues");
const d = (s.dirigeants_et_associes as Array<Record<string, string>>)[0];
assert.ok(d.role && d.role !== "30", `rôle décodé (${d.role})`);
assert.match(texte, /Création/, "origine de l'activité décodée");

// Comptes annuels saisis (exemple officiel, bilan complet).
const b = comptes({
  siren: "555555555",
  confidentiality: "Public",
  bilanSaisi: {
    bilan: {
      identite: { siren: "555555555", dateClotureExercice: "2021-12-31", codeSaisie: "00", codeTypeBilan: "C", codeDevise: "EUR", codeConfidentialite: "0" },
      detail: {
        pages: [
          { numero: 1, liasses: [{ code: "AB", m1: "000000000001220", m2: "000000000001220", m3: "", m4: "" }, { code: "CO", m1: "000000000002597", m2: "000000000001220", m3: "000000000001378", m4: "" }] },
          { numero: 2, liasses: [{ code: "DA", m1: "000000000038113", m2: "", m3: "", m4: "" }, { code: "DH", m1: "-000000001127414", m2: "", m3: "", m4: "" }] },
        ],
      },
    },
  },
}) as { type_bilan: string; saisie: string; pages: Array<{ intitule: string; postes: Array<Record<string, unknown>> }> };
assert.equal(b.type_bilan, "complet");
assert.equal(b.saisie, "saisis sans anomalie");
assert.equal(b.pages[0].intitule, "bilan actif");
assert.deepEqual(b.pages[0].postes[1], { code: "CO", libelle: "TOTAL GENERAL (0 à VI)", brut_N: 2597, amortissements_N: 1220, net_N: 1378 });
assert.deepEqual(b.pages[1].postes[1], { code: "DH", libelle: "Report à nouveau", N: -1127414 });
console.error("✓ décodage des exemples de la documentation INPI (fiche entreprise, comptes annuels)");

// Identifiants factices : l'API réelle doit les refuser avec un message explicite (aucun compte réel utilisé).
try {
  await inpiToken({ inpiUsername: "compte-inexistant@exemple.invalid", inpiPassword: "x" }, AbortSignal.timeout(30_000), true);
  assert.fail("identifiants factices acceptés");
} catch (e) {
  const m = e instanceof Error ? e.message : String(e);
  if (/échec réseau|pas de réponse/.test(m)) console.error(`- API INPI injoignable depuis cet environnement : ${m}`);
  else {
    assert.match(m, /RNE \(INPI\)/);
    console.error(`✓ identifiants factices refusés par l'API : ${m.slice(0, 160)}`);
  }
}
