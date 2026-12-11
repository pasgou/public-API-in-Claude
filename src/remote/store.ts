/**
 * Stockage des codes d'accès gérés depuis la page /admin. Seules les empreintes sont stockées, jamais les codes.
 * - Scaleway Secret Manager (production) : CODES_SCW_SECRET_KEY (clé d'API limitée à Secret Manager),
 *   CODES_SCW_PROJECT_ID, CODES_SCW_REGION (défaut fr-par), CODES_SECRET_NAME (défaut api-publiques-fr-codes).
 *   Un seul secret, une version par modification ; la version précédente est supprimée (coût et lisibilité).
 * - Fichier JSON (développement, auto-hébergement) : CODES_FILE.
 * - Aucun : seuls les codes administrateurs de ADMIN_CODES existent ; la page /admin l'indique.
 */
import { readFile, rename, writeFile } from "node:fs/promises";
import { env } from "../config.js";

export type CodeRecord = {
  /** Identifiant : prenom.nom ou org.nom. */
  id: string;
  /** Empreinte SHA-256 (hexadécimal) du code normalisé. */
  h: string;
  role: "user" | "admin";
  type: "personne" | "organisation";
  note?: string;
  /** Dates ISO : création, dernier remplacement du code, révocation ; expiration au format AAAA-MM-JJ (incluse). */
  cree: string;
  remplace?: string;
  expire?: string;
  revoque?: string;
};

export interface Backend {
  readonly label: string;
  read(): Promise<CodeRecord[]>;
  write(list: CodeRecord[]): Promise<void>;
}

const parse = (text: string): CodeRecord[] => {
  const v = JSON.parse(text) as { codes?: CodeRecord[] };
  if (!Array.isArray(v.codes)) throw new Error("contenu inattendu (tableau codes absent)");
  return v.codes;
};
const serialize = (list: CodeRecord[]) => JSON.stringify({ version: 1, maj: new Date().toISOString(), codes: list });

export class FileBackend implements Backend {
  readonly label: string;
  constructor(private path: string) {
    this.label = `fichier ${path}`;
  }
  async read() {
    try {
      return parse(await readFile(this.path, "utf8"));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw e;
    }
  }
  async write(list: CodeRecord[]) {
    const tmp = `${this.path}.tmp`;
    await writeFile(tmp, serialize(list), { mode: 0o600 });
    await rename(tmp, this.path);
  }
}

/** API Secret Manager v1beta1 (en-tête X-Auth-Token). Chemins et champs vérifiés sur le SDK Go officiel
 * (github.com/scaleway/scaleway-sdk-go, api/secret/v1beta1/secret_sdk.go). */
export class ScalewayBackend implements Backend {
  readonly label: string;
  private base: string;
  private secretId?: string;
  constructor(private key: string, private projectId: string, region: string, private name: string, api = "https://api.scaleway.com") {
    this.base = `${api}/secret-manager/v1beta1/regions/${region}`;
    this.label = `Scaleway Secret Manager (${region}, secret « ${name} »)`;
  }
  private async call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; data: T }> {
    const res = await fetch(`${this.base}${path}`, {
      method,
      headers: { "X-Auth-Token": this.key, "Content-Type": "application/json", Accept: "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const text = await res.text();
    if (!res.ok && res.status !== 404) {
      // Message de l'API sans en-têtes ni clé.
      throw new Error(`Secret Manager : HTTP ${res.status} ${text.replace(/\s+/g, " ").slice(0, 200)}`);
    }
    return { status: res.status, data: (text ? JSON.parse(text) : {}) as T };
  }
  private async findSecret(): Promise<string | undefined> {
    if (this.secretId) return this.secretId;
    const q = new URLSearchParams({ project_id: this.projectId, name: this.name, page_size: "10" });
    const r = await this.call<{ secrets?: { id: string; name: string }[] }>("GET", `/secrets?${q}`);
    this.secretId = r.data.secrets?.find((s) => s.name === this.name)?.id;
    return this.secretId;
  }
  async read() {
    const id = await this.findSecret();
    if (!id) return [];
    const r = await this.call<{ data?: string }>("GET", `/secrets/${id}/versions/latest_enabled/access`);
    if (r.status === 404 || !r.data.data) return [];
    return parse(Buffer.from(r.data.data, "base64").toString("utf8"));
  }
  async write(list: CodeRecord[]) {
    let id = await this.findSecret();
    if (!id) {
      const r = await this.call<{ id: string }>("POST", "/secrets", {
        project_id: this.projectId, name: this.name, type: "opaque", tags: ["api-publiques-fr"], protected: false,
        description: "Empreintes des codes d'accès du serveur API publiques françaises (page /admin)",
      });
      id = this.secretId = r.data.id;
    }
    const v = await this.call<{ revision: number }>("POST", `/secrets/${id}/versions`, { data: Buffer.from(serialize(list)).toString("base64"), disable_previous: true });
    // Suppression des versions antérieures (au mieux) : chaque version stockée est facturée.
    if (v.data.revision > 1) await this.call("DELETE", `/secrets/${id}/versions/${v.data.revision - 1}`).catch((e) => console.error(`[codes] ancienne version non supprimée : ${(e as Error).message}`));
  }
}

export function backendFromEnv(): Backend | undefined {
  const key = env("CODES_SCW_SECRET_KEY");
  if (key) {
    const project = env("CODES_SCW_PROJECT_ID");
    if (!project) throw new Error("CODES_SCW_PROJECT_ID est requis avec CODES_SCW_SECRET_KEY.");
    return new ScalewayBackend(key, project, env("CODES_SCW_REGION") ?? "fr-par", env("CODES_SECRET_NAME") ?? "api-publiques-fr-codes");
  }
  const file = env("CODES_FILE");
  return file ? new FileBackend(file) : undefined;
}
