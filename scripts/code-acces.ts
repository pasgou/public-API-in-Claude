/**
 * Génère un code d'accès au serveur distant.
 * Usage : npm run code-acces -- prenom.nom      (une personne)
 *         npm run code-acces -- org.copagex     (un code commun à une organisation)
 * Remettre le code à la personne par un canal sûr ; ajouter la ligne « identifiant:empreinte » au secret
 * ACCESS_CODES (GitHub → Settings → Secrets and variables → Actions), puis relancer le déploiement.
 */
import { generateCode, hashCode } from "../src/remote/access.js";

const id = (process.argv[2] ?? "").trim().toLowerCase();
if (!/^[a-z0-9][a-z0-9._-]{0,39}$/.test(id)) {
  console.error("Usage : npm run code-acces -- <identifiant>   (minuscules, chiffres, . _ - ; 40 caractères au plus)");
  process.exit(1);
}
const code = generateCode();
console.log(`Code à remettre à « ${id} » (affiché une seule fois) :\n\n  ${code}\n`);
console.log(`Entrée à ajouter au secret ACCESS_CODES :\n\n  ${id}:${hashCode(code)}\n`);
