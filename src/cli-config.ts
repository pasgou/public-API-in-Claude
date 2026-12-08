#!/usr/bin/env node
/**
 * Configuration des identifiants du connecteur local dans le trousseau du système.
 *   api-publiques-fr-config            page de connexion dans le navigateur (onglets par administration)
 *   api-publiques-fr-config terminal   assistant dans le Terminal (saisie masquée ; Entrée = conserver, « - » = supprimer)
 *   api-publiques-fr-config afficher   état des identifiants (valeurs masquées) et leur source
 *   api-publiques-fr-config tester     test réel de chaque module
 *   api-publiques-fr-config supprimer  efface toutes les entrées du trousseau
 */
import { createInterface } from "node:readline";
import { credentialsFromEnv } from "./config.js";
import { checkCredentials } from "./remote/check.js";
import { ACCOUNTS, type Field, keychainAvailable, localCredentials, readField, writeField } from "./keychain.js";
import { demarrerPageLocale } from "./local/page-locale.js";

const mask = (v?: string) => (v ? `…${v.slice(-4)}` : "non renseigné");

function ask(question: string, hidden: boolean): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // Masque la saisie : rien n'est renvoyé à l'écran après la question.
      (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
        if (s.startsWith(question)) process.stdout.write(question);
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer.trim());
    });
  });
}

async function show() {
  const c = await localCredentials(credentialsFromEnv());
  console.log(`Trousseau : ${(await keychainAvailable()) ? "disponible" : "indisponible"}`);
  console.log(`Clé API INSEE      : ${mask(c.inseeApiKey)}${c.source.inseeApiKey ? ` (${c.source.inseeApiKey})` : ""}`);
  console.log(`PISTE Client ID    : ${mask(c.pisteClientId)}${c.source.pisteClientId ? ` (${c.source.pisteClientId})` : ""}`);
  console.log(`PISTE Client Secret: ${mask(c.pisteClientSecret)}${c.source.pisteClientSecret ? ` (${c.source.pisteClientSecret})` : ""}`);
  console.log(`PISTE bac à sable  : ${c.pisteSandbox ? "oui" : "non"}`);
  console.log(`Compte INPI        : ${c.inpiUsername ?? "(vide)"}${c.source.inpiUsername ? ` (${c.source.inpiUsername})` : ""}`);
  console.log(`Mot de passe INPI  : ${mask(c.inpiPassword)}${c.source.inpiPassword ? ` (${c.source.inpiPassword})` : ""}`);
}

async function wizard() {
  if (!(await keychainAvailable())) {
    console.error("Trousseau indisponible sur ce système. Utiliser les variables d'environnement (voir README).");
    process.exit(1);
  }
  console.log("Identifiants du connecteur « API publiques françaises » (trousseau du système).");
  console.log("Entrée = conserver la valeur actuelle ; « - » = supprimer.\n");
  const fields: Array<[Field, string, boolean]> = [
    ["inseeApiKey", "Clé API INSEE (Sirene)", true],
    ["pisteClientId", "PISTE Client ID (Légifrance, Judilibre)", false],
    ["pisteClientSecret", "PISTE Client Secret", true],
    ["inpiUsername", "Compte INPI (adresse électronique, registre national des entreprises)", false],
    ["inpiPassword", "Mot de passe INPI", true],
  ];
  for (const [f, label, hidden] of fields) {
    const current = await readField(f);
    const v = await ask(`${label} [${mask(current)}] : `, hidden);
    if (v === "-") await writeField(f, undefined);
    else if (v) await writeField(f, v);
  }
  const sb = await ask(`PISTE en bac à sable ? (o/N) [${(await readField("pisteSandbox")) === "true" ? "oui" : "non"}] : `, false);
  if (/^o/i.test(sb)) await writeField("pisteSandbox", "true");
  else if (/^n/i.test(sb)) await writeField("pisteSandbox", undefined);
  console.log("\nEnregistré. Redémarrer Claude Desktop ou Claude Code pour prise en compte.\n");
  await show();
}

async function test() {
  const { source: _s, ...c } = await localCredentials(credentialsFromEnv());
  const checks = await checkCredentials(c);
  if (!checks.length) console.log("Aucun identifiant à tester (modules libres uniquement).");
  for (const k of checks) console.log(`${k.module.padEnd(11)} ${k.level === "ok" ? "OK" : k.level === "warn" ? "Indisponible" : "Échec"}  ${k.message}`);
}

async function purge() {
  for (const f of Object.keys(ACCOUNTS) as Field[]) await writeField(f, undefined);
  console.log("Entrées du trousseau supprimées.");
}

async function page() {
  const { url, fermee } = await demarrerPageLocale();
  console.log(`Page de connexion ouverte dans le navigateur (valable 5 minutes) :\n  ${url}`);
  const issue = await fermee;
  console.log(issue === "enregistre" ? "Identifiants enregistrés dans le trousseau." : issue === "annule" ? "Aucune modification." : "Délai dépassé : relancer la commande.");
  if (issue === "enregistre") await show();
}

const cmd = process.argv[2] ?? "page";
const actions: Record<string, () => Promise<void>> = { page, terminal: wizard, definir: wizard, afficher: show, tester: test, supprimer: purge };
if (!actions[cmd]) {
  console.error("Usage : api-publiques-fr-config [page|terminal|afficher|tester|supprimer]");
  process.exit(2);
}
await actions[cmd]();
