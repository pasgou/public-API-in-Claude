/**
 * Génère un code administrateur fixe (amorçage de la page /admin ; les autres codes se créent sur cette page).
 * Usage : npm run code-acces -- prenom.nom
 * Ajouter la ligne « identifiant:empreinte » au secret ADMIN_CODES (GitHub → Settings → Secrets and variables →
 * Actions), puis relancer le déploiement.
 */
import { generateCode, hashCode } from "../src/remote/access.js";

const id = (process.argv[2] ?? "").trim().toLowerCase();
if (!/^[a-z0-9][a-z0-9._@+-]{0,63}$/.test(id)) {
  console.error("Usage : npm run code-acces -- <identifiant>   (minuscules sans accent, chiffres, . _ - @ + ; 64 caractères au plus)");
  process.exit(1);
}
const code = generateCode();
console.log(`Code administrateur de « ${id} » (affiché une seule fois, à conserver dans un gestionnaire de mots de passe) :\n\n  ${code}\n`);
console.log(`Entrée à ajouter au secret ADMIN_CODES :\n\n  ${id}:${hashCode(code)}\n`);
