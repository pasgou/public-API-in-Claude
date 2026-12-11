/**
 * Codes d'accès au serveur distant. Sans code valide, aucun jeton n'est délivré et aucun outil n'est utilisable.
 *
 * Deux sources :
 * - ADMIN_CODES (variable secrète) : codes administrateurs fixes, « identifiant:code » ou « identifiant:empreinte »
 *   séparés par des virgules, espaces ou retours à la ligne. Le code peut être choisi librement (16 lettres ou
 *   chiffres aléatoires au moins, casse et ponctuation ignorées) ; l'empreinte vient de `npm run code-acces -- prenom.nom`.
 *   Ils ouvrent la page /admin (et le connecteur) ; non révocables depuis la page.
 * - Le stockage des codes (store.ts : Scaleway Secret Manager ou fichier), géré depuis la page /admin : codes
 *   nominatifs (prenom.nom) ou d'organisation (org.nom, un code commun aux membres d'une organisation Claude Team ou
 *   d'une équipe utilisant une autre IA), avec révocation, remplacement et expiration à effet immédiat.
 * Seules les empreintes SHA-256 des codes normalisés sont conservées, jamais les codes.
 *
 * Chaque jeton porte l'identifiant et le début de l'empreinte du code qui l'a obtenu ; il est refusé dès que ce couple
 * n'est plus actif (code révoqué, remplacé ou expiré).
 */
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import type { Backend, CodeRecord } from "./store.js";

/** Alphabet sans caractères ambigus (0/O, 1/I/L). 16 caractères → 80 bits d'entropie. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
/** Identifiant : prenom.nom, org.nom ou adresse électronique ; minuscules sans accent, 64 caractères au plus. */
export const ID_PATTERN = /^[a-z0-9][a-z0-9._@+-]{0,63}$/;
const HASH = /^[0-9a-f]{64}$/;

export type Identity = { u: string; k: string };

/** Normalisation : majuscules, sans espaces ni tirets (le code se lit et se recopie par groupes). */
export const normalize = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const hashCode = (code: string) => createHash("sha256").update(normalize(code)).digest("hex");

export function generateCode(): string {
  const groups = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(""));
  return `APF-${groups.join("-")}`;
}

const jourParis = () => new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" }); // AAAA-MM-JJ

let admins: { id: string; h: string }[] = [];
let records: CodeRecord[] = [];

/** Lit ADMIN_CODES ; lève une erreur (sans afficher les valeurs) si une entrée est mal formée. */
export function initAccess(raw: string | undefined): number {
  const list = (raw ?? "").split(/[\s,;]+/).filter(Boolean);
  admins = list.map((e, i) => {
    const at = e.indexOf(":");
    const id = at > 0 ? e.slice(0, at) : "";
    const value = at > 0 ? e.slice(at + 1) : "";
    if (!ID_PATTERN.test(id)) throw new Error(`ADMIN_CODES : entrée n° ${i + 1} mal formée (attendu identifiant:code).`);
    if (HASH.test(value.toLowerCase())) return { id, h: value.toLowerCase() };
    if (normalize(value).length < 16) throw new Error(`ADMIN_CODES : code de l'entrée n° ${i + 1} trop court (16 lettres ou chiffres au moins).`);
    return { id, h: hashCode(value) };
  });
  return admins.length;
}

export const fixedAdminIds = () => admins.map((a) => a.id);

/** Code du stockage utilisable aujourd'hui ? */
const usable = (r: CodeRecord) => !r.revoque && (!r.expire || r.expire >= jourParis());

type Entry = { id: string; h: string; role: "user" | "admin" };
const entries = (): Entry[] => [...admins.map((a) => ({ ...a, role: "admin" as const })), ...records.filter(usable).map((r) => ({ id: r.id, h: r.h, role: r.role }))];

/** Vérifie un code saisi ; renvoie l'identité à inscrire dans les jetons. */
export function verifyCode(code: string | undefined): Identity | undefined {
  if (!code || normalize(code).length < 12) return undefined;
  const h = createHash("sha256").update(normalize(code)).digest();
  const hit = entries().find((e) => timingSafeEqual(Buffer.from(e.h, "hex"), h));
  return hit ? { u: hit.id, k: hit.h.slice(0, 16) } : undefined;
}

const find = (i: Partial<Identity> | undefined) => (i?.u && i.k ? entries().find((e) => e.id === i.u && e.h.startsWith(i.k!)) : undefined);

/** Une identité portée par un jeton ou un cookie est-elle toujours autorisée ? */
export function isActive(i: Partial<Identity> | undefined): i is Identity {
  return !!find(i);
}
export const isAdmin = (i: Partial<Identity> | undefined): i is Identity => find(i)?.role === "admin";

// ---------- Suivi d'usage (mémoire, remis à zéro au redémarrage) ----------

const usage = new Map<string, { vu: number; jour: string; appels: number; connexions: Set<string> }>();
export function noteUsage(u: string, sid: string, calls: number) {
  const j = jourParis();
  let x = usage.get(u);
  if (!x || x.jour !== j) usage.set(u, (x = { vu: 0, jour: j, appels: 0, connexions: new Set() }));
  x.vu = Date.now();
  x.appels += calls;
  x.connexions.add(sid);
}
export function usageOf(u: string) {
  const x = usage.get(u);
  const today = x?.jour === jourParis();
  return { vu: x?.vu, appels: today ? x!.appels : 0, connexions: today ? x!.connexions.size : 0 };
}

// ---------- Stockage (page /admin) ----------

let backend: Backend | undefined;
let chain: Promise<unknown> = Promise.resolve();
let lastError: string | undefined;
let loadedAt: number | undefined;

const serial = <T>(f: () => Promise<T>): Promise<T> => {
  const p = chain.then(f);
  chain = p.catch(() => undefined);
  return p;
};

/** Relit le stockage ; en cas d'échec, conserve la dernière liste connue. */
export function refreshStore(): Promise<void> {
  if (!backend) return Promise.resolve();
  const b = backend;
  return serial(async () => {
    try {
      records = await b.read();
      loadedAt = Date.now();
      lastError = undefined;
    } catch (e) {
      lastError = (e as Error).message;
      console.error(`[codes] lecture du stockage impossible (dernière liste conservée) : ${lastError}`);
    }
  });
}

export async function initStore(b: Backend | undefined, refreshMs = 60_000) {
  backend = b;
  if (!b) return;
  await refreshStore();
  setInterval(() => void refreshStore(), refreshMs).unref();
}

export const storeStatus = () => ({ label: backend?.label, loaded: loadedAt !== undefined, loadedAt, error: lastError });
export const listRecords = () => records.map((r) => ({ ...r, actif: usable(r) }));

/**
 * Modifie la liste à partir de la version stockée la plus récente, l'écrit, puis l'applique en mémoire.
 * `f` lève une erreur métier (message affiché) ou renvoie une valeur ; aucune modification en cas d'échec.
 */
export function mutate<T>(f: (list: CodeRecord[]) => T): Promise<T> {
  if (!backend) return Promise.reject(new Error("Aucun stockage des codes configuré (CODES_SCW_SECRET_KEY ou CODES_FILE)."));
  const b = backend;
  return serial(async () => {
    const list = await b.read();
    const result = f(list);
    await b.write(list);
    records = list;
    loadedAt = Date.now();
    lastError = undefined;
    return result;
  });
}
