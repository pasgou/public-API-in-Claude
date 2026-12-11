/**
 * Codes d'accès au serveur distant. Sans code valide, aucun jeton n'est délivré et aucun outil n'est utilisable.
 *
 * ACCESS_CODES (variable secrète) : entrées « identifiant:empreinte » séparées par des virgules, espaces ou retours
 * à la ligne. L'identifiant nomme une personne (prenom.nom) ou une organisation entière (org.copagex : un code
 * commun aux membres d'une organisation Claude Team, ou d'une équipe utilisant une autre IA). L'empreinte est le
 * SHA-256 (hexadécimal) du code normalisé ; le serveur ne connaît jamais les codes eux-mêmes.
 * Génération : `npm run code-acces -- prenom.nom`.
 *
 * Révocation : retirer l'entrée (ou la remplacer par un nouveau code) puis redéployer. Chaque jeton porte
 * l'identifiant et le début de l'empreinte du code qui l'a obtenu ; il est refusé dès que ce couple n'est plus actif.
 */
import { createHash, randomInt, timingSafeEqual } from "node:crypto";

/** Alphabet sans caractères ambigus (0/O, 1/I/L). 16 caractères → 80 bits d'entropie. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const ID = /^[a-z0-9][a-z0-9._-]{0,39}$/;
const HASH = /^[0-9a-f]{64}$/;

export type Identity = { u: string; k: string };

/** Normalisation : majuscules, sans espaces ni tirets (le code se lit et se recopie par groupes). */
export const normalize = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const hashCode = (code: string) => createHash("sha256").update(normalize(code)).digest("hex");

export function generateCode(): string {
  const groups = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(""));
  return `APF-${groups.join("-")}`;
}

let entries: { id: string; hash: Buffer }[] = [];

/** Lit ACCESS_CODES ; lève une erreur (sans afficher les valeurs) si une entrée est mal formée. */
export function initAccess(raw: string | undefined): number {
  const list = (raw ?? "").split(/[\s,;]+/).filter(Boolean);
  entries = list.map((e, i) => {
    const [id, hash] = e.split(":");
    if (!id || !hash || !ID.test(id) || !HASH.test(hash.toLowerCase())) {
      throw new Error(`ACCESS_CODES : entrée n° ${i + 1} mal formée (attendu identifiant:empreinte SHA-256 hexadécimale).`);
    }
    return { id, hash: Buffer.from(hash.toLowerCase(), "hex") };
  });
  return entries.length;
}

/** Vérifie un code saisi ; renvoie l'identité à inscrire dans les jetons. */
export function verifyCode(code: string | undefined): Identity | undefined {
  if (!code || normalize(code).length < 12) return undefined;
  const h = createHash("sha256").update(normalize(code)).digest();
  const hit = entries.find((e) => timingSafeEqual(e.hash, h));
  return hit ? { u: hit.id, k: hit.hash.toString("hex").slice(0, 16) } : undefined;
}

/** Une identité portée par un jeton ou un cookie est-elle toujours autorisée ? */
export function isActive(i: Partial<Identity> | undefined): i is Identity {
  return !!i?.u && !!i.k && entries.some((e) => e.id === i.u && e.hash.toString("hex").startsWith(i.k!));
}
