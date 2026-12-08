/**
 * Trousseau du système d'exploitation (Keychain macOS, gestionnaire d'identifiants Windows, Secret Service Linux),
 * sur le modèle des projets MCP Odoo et Google Workspace : les clés ne sont jamais écrites en clair dans une
 * configuration (Claude Code, fichier .env).
 * Service : « api-publiques-fr » ; une entrée par identifiant.
 * La bibliothèque native est chargée à la demande : absente (bundle .mcpb, conteneur), le serveur se rabat sur
 * les variables d'environnement.
 */
import type { Credentials } from "./config.js";

export const SERVICE = "api-publiques-fr";
export const ACCOUNTS = {
  inseeApiKey: "insee_api_key",
  pisteClientId: "piste_client_id",
  pisteClientSecret: "piste_client_secret",
  pisteSandbox: "piste_sandbox",
  inpiUsername: "inpi_username",
  inpiPassword: "inpi_password",
} as const;
export type Field = keyof typeof ACCOUNTS;

type EntryCtor = new (service: string, account: string, options?: { linux?: { store?: string } }) => {
  getPassword(): string | null | undefined;
  setPassword(v: string): void;
  deletePassword(): boolean | void;
};

let ctor: EntryCtor | null | undefined;
/** Tests : injecte un trousseau simulé (même interface que @napi-rs/keyring). */
export function __setKeyringForTests(c: EntryCtor | null) {
  ctor = c;
}
async function entryCtor(): Promise<EntryCtor | null> {
  if (ctor !== undefined) return ctor;
  try {
    const mod = (await import("@napi-rs/keyring")) as unknown as { Entry: EntryCtor };
    ctor = mod.Entry;
  } catch {
    ctor = null;
  }
  return ctor;
}

// Linux : exiger Secret Service (le repli « keyutils » est en mémoire et ne survit pas au redémarrage).
// APF_KEYRING_STORE=keyutils sert aux tests sur une machine sans Secret Service.
const options = process.platform === "linux" ? { linux: { store: process.env.APF_KEYRING_STORE ?? "secret-service" } } : undefined;

export async function keychainAvailable(): Promise<boolean> {
  const E = await entryCtor();
  if (!E) return false;
  try {
    new E(SERVICE, "probe", options).getPassword();
    return true;
  } catch (e) {
    // « Aucune entrée » signifie que le trousseau répond.
    return /no ?entry|not found|no matching/i.test(String(e));
  }
}

export async function readField(f: Field): Promise<string | undefined> {
  const E = await entryCtor();
  if (!E) return undefined;
  try {
    return new E(SERVICE, ACCOUNTS[f], options).getPassword() ?? undefined;
  } catch {
    return undefined;
  }
}

export async function writeField(f: Field, value: string | undefined): Promise<void> {
  const E = await entryCtor();
  if (!E) throw new Error("Trousseau indisponible sur ce système (bibliothèque native absente).");
  const entry = new E(SERVICE, ACCOUNTS[f], options);
  if (value) entry.setPassword(value);
  else {
    try {
      entry.deletePassword();
    } catch {
      /* déjà absente */
    }
  }
}

export async function credentialsFromKeychain(): Promise<Credentials> {
  const [inseeApiKey, pisteClientId, pisteClientSecret, sandbox, inpiUsername, inpiPassword] = await Promise.all([
    readField("inseeApiKey"),
    readField("pisteClientId"),
    readField("pisteClientSecret"),
    readField("pisteSandbox"),
    readField("inpiUsername"),
    readField("inpiPassword"),
  ]);
  return { inseeApiKey, pisteClientId, pisteClientSecret, pisteSandbox: sandbox === "true", inpiUsername, inpiPassword };
}

/**
 * Identifiants du serveur local : une variable d'environnement renseignée l'emporte (bundle .mcpb, serveurs),
 * sinon la valeur du trousseau.
 */
export async function localCredentials(env: Credentials): Promise<Credentials & { source: Record<string, string> }> {
  const kc = await credentialsFromKeychain();
  const source: Record<string, string> = {};
  const pick = <K extends "inseeApiKey" | "pisteClientId" | "pisteClientSecret" | "inpiUsername" | "inpiPassword">(k: K) => {
    if (env[k]) return (source[k] = "environnement"), env[k];
    if (kc[k]) return (source[k] = "trousseau"), kc[k];
    return undefined;
  };
  return {
    inseeApiKey: pick("inseeApiKey"),
    pisteClientId: pick("pisteClientId"),
    pisteClientSecret: pick("pisteClientSecret"),
    pisteSandbox: env.pisteSandbox || kc.pisteSandbox,
    inpiUsername: pick("inpiUsername"),
    inpiPassword: pick("inpiPassword"),
    source,
  };
}
