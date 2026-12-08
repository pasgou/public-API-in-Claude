/**
 * Page de connexion locale (Claude Desktop, Claude Code, application Mac) : saisie et test des identifiants dans
 * le navigateur, enregistrement dans le trousseau du système. Même présentation à onglets que la page du
 * connecteur distant. Modèle : credentials/setup_server.py du projet odoo-mcp-server.
 * Sécurité : écoute sur 127.0.0.1 uniquement, port aléatoire, jeton aléatoire dans l'adresse, contrôle Host et
 * Origin, fermeture après enregistrement, annulation ou 5 minutes. Aucun identifiant dans la conversation.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { spawn } from "node:child_process";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import type { Credentials } from "../config.js";
import { credentialsFromKeychain, keychainAvailable, writeField } from "../keychain.js";
import { checkCredentials } from "../remote/check.js";
import { authorizePage, messagePage } from "../remote/pages.js";

export type Issue = "enregistre" | "annule" | "expire";
const DUREE_MS = 5 * 60_000;
const PUBLIC_DIR = fileURLToPath(new URL("../../public", import.meta.url));
const TYPES: Record<string, string> = { ".png": "image/png", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };

function lireCorps(req: IncomingMessage): Promise<URLSearchParams> {
  return new Promise((resolve, reject) => {
    let corps = "";
    req.on("data", (d: Buffer) => {
      corps += d.toString("utf8");
      if (corps.length > 32_768) reject(new Error("corps trop volumineux"));
    });
    req.on("end", () => resolve(new URLSearchParams(corps)));
    req.on("error", reject);
  });
}

const champ = (p: URLSearchParams, n: string) => p.get(n)?.trim() || undefined;

/** Ouvre une adresse dans le navigateur par défaut, sans passer par un shell. */
export function ouvrirNavigateur(url: string) {
  const [cmd, args] =
    process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  try {
    spawn(cmd, args as string[], { stdio: "ignore", detached: true }).unref();
  } catch {
    /* l'adresse est aussi renvoyée à l'appelant */
  }
}

/**
 * Démarre la page locale. Renvoie son adresse et une promesse résolue à la fermeture.
 * onEnregistre reçoit les nouveaux identifiants (mise à jour à chaud du serveur MCP en cours).
 */
export async function demarrerPageLocale(
  onEnregistre?: (c: Credentials) => void,
  opts: { ouvrir?: boolean } = { ouvrir: true },
): Promise<{ url: string; fermee: Promise<Issue> }> {
  if (!(await keychainAvailable())) {
    throw new Error(
      "Trousseau du système indisponible sur cet ordinateur : la page locale ne peut pas enregistrer les identifiants. Linux : installer gnome-keyring ou KWallet. Extension .mcpb : utiliser le formulaire de l'extension dans Claude Desktop.",
    );
  }
  const jeton = randomBytes(16).toString("hex");
  const chemin = `/identifiants/${jeton}`;
  let finir: (i: Issue) => void = () => {};
  const fermee = new Promise<Issue>((r) => (finir = r));

  const serveur = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const envoyer = (code: number, html: string) => {
      res.writeHead(code, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY" });
      res.end(html);
    };
    try {
      const adresse = serveur.address();
      const port = typeof adresse === "object" && adresse ? adresse.port : 0;
      const hotes = [`127.0.0.1:${port}`, `localhost:${port}`];
      if (!hotes.includes(req.headers.host ?? "")) return envoyer(403, messagePage("Accès refusé", "Hôte non autorisé."));
      const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);

      if (req.method === "GET" && url.pathname.startsWith("/static/")) {
        const fichier = normalize(join(PUBLIC_DIR, url.pathname.slice("/static/".length)));
        if (!fichier.startsWith(PUBLIC_DIR)) return envoyer(404, "");
        try {
          const contenu = await readFile(fichier);
          res.writeHead(200, { "Content-Type": TYPES[extname(fichier)] ?? "application/octet-stream" });
          return res.end(contenu);
        } catch {
          return envoyer(404, "");
        }
      }

      const jetonOk =
        url.pathname.length === chemin.length && timingSafeEqual(Buffer.from(url.pathname), Buffer.from(chemin));
      if (!jetonOk) return envoyer(404, messagePage("Page introuvable", "Adresse invalide ou expirée. Relancer la saisie des identifiants depuis Claude ou le Terminal."));

      if (req.method === "GET") {
        const actuels = await credentialsFromKeychain();
        const prefilled = Boolean(actuels.inseeApiKey || actuels.pisteClientId);
        return envoyer(200, authorizePage({ form: jeton, client: "", values: actuels, prefilled, mode: "local", action: chemin }));
      }
      if (req.method !== "POST") return envoyer(405, "");
      const origine = req.headers.origin;
      if (origine && !hotes.some((h) => origine === `http://${h}`)) return envoyer(403, messagePage("Accès refusé", "Origine non autorisée."));

      const p = await lireCorps(req);
      if (p.get("form") !== jeton) return envoyer(403, messagePage("Accès refusé", "Jeton invalide."));
      if (p.get("action") === "refuser") {
        envoyer(200, messagePage("Aucune modification", "Les identifiants du trousseau sont inchangés. Vous pouvez fermer cette page."));
        return finir("annule");
      }
      const creds: Credentials = {
        inseeApiKey: champ(p, "insee_api_key"),
        pisteClientId: champ(p, "piste_client_id"),
        pisteClientSecret: champ(p, "piste_client_secret"),
        pisteSandbox: p.get("piste_sandbox") === "on",
        inpiUsername: champ(p, "inpi_username"),
        inpiPassword: champ(p, "inpi_password"),
      };
      const page = (extra: Parameters<typeof authorizePage>[0]) => authorizePage({ ...extra, mode: "local", action: chemin });
      if (Boolean(creds.pisteClientId) !== Boolean(creds.pisteClientSecret)) {
        return envoyer(200, page({ form: jeton, client: "", values: creds, error: "PISTE : renseigner le Client ID et le Client Secret, ou aucun des deux." }));
      }
      if (Boolean(creds.inpiUsername) !== Boolean(creds.inpiPassword)) {
        return envoyer(200, page({ form: jeton, client: "", values: creds, error: "INPI : renseigner l'adresse électronique et le mot de passe, ou aucun des deux." }));
      }
      const checks = await checkCredentials(creds);
      const echec = checks.some((c) => c.level === "error");
      if (p.get("action") === "tester" || echec) {
        return envoyer(
          200,
          page({
            form: jeton, client: "", values: creds, checks,
            error: echec && p.get("action") !== "tester" ? "Identifiants refusés : corriger ou vider les champs en échec, puis enregistrer." : undefined,
          }),
        );
      }
      await writeField("inseeApiKey", creds.inseeApiKey);
      await writeField("pisteClientId", creds.pisteClientId);
      await writeField("pisteClientSecret", creds.pisteClientSecret);
      await writeField("pisteSandbox", creds.pisteSandbox ? "true" : undefined);
      await writeField("inpiUsername", creds.inpiUsername);
      await writeField("inpiPassword", creds.inpiPassword);
      onEnregistre?.(creds);
      envoyer(200, messagePage("Identifiants enregistrés", "Les identifiants sont enregistrés dans le trousseau et pris en compte immédiatement par Claude. Vous pouvez fermer cette page."));
      finir("enregistre");
    } catch (e) {
      envoyer(500, messagePage("Erreur", e instanceof Error ? e.message : String(e)));
    }
  });

  await new Promise<void>((r) => serveur.listen(0, "127.0.0.1", () => r()));
  const adresse = serveur.address();
  const url = `http://127.0.0.1:${typeof adresse === "object" && adresse ? adresse.port : 0}${chemin}`;
  const minuterie = setTimeout(() => finir("expire"), DUREE_MS);
  void fermee.then(() => {
    clearTimeout(minuterie);
    // Laisser partir la dernière réponse avant de fermer.
    setTimeout(() => serveur.close(), 500).unref();
  });
  if (opts.ouvrir !== false) ouvrirNavigateur(url);
  return { url, fermee };
}
