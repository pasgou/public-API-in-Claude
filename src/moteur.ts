#!/usr/bin/env node
/**
 * Moteur de l'application Mac (et de tout client graphique) : interface JSON `api <commande>`.
 * Chaque commande écrit UN objet JSON sur la sortie standard : { ok: true, ... } ou { ok: false, error: <code stable> }.
 * Aucun secret n'est jamais renvoyé. Journaux sur la sortie d'erreur uniquement.
 * Modèle : app_api.py des projets odoo-mcp-server et mcp-google-workspace (skill app-mac-simple).
 *
 *   api etat           version, trousseau, modules actifs, branchement Claude Desktop / Claude Code
 *   api identifiants   ouvre la page de connexion locale et attend sa fermeture (annulable : SIGTERM)
 *   api tester         test réel des identifiants enregistrés
 *   api brancher       déclare le serveur dans Claude Desktop (sauvegarde .bak) et Claude Code s'il est installé
 *   api retirer        retire ces déclarations
 *   api self-check     vérifie que le moteur embarqué est complet (bibliothèque du trousseau, page, serveur)
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { credentialsFromEnv } from "./config.js";
import { keychainAvailable, localCredentials } from "./keychain.js";
import { demarrerPageLocale } from "./local/page-locale.js";
import { checkCredentials } from "./remote/check.js";
import { desktopConfigPath, SERVER_KEY, serverLaunchCommand, updateDesktopConfig } from "./register-claude.js";
import { VERSION } from "./server.js";
import { modules } from "./tools/statut.js";

const ICI = dirname(fileURLToPath(import.meta.url));

/** Claude Code : la commande « claude » dans le PATH ou à ses emplacements usuels (une application n'hérite pas du PATH du Terminal). */
function claudeCli(): string | undefined {
  const candidats = [
    ...(process.env.PATH ?? "").split(":").map((d) => join(d, "claude")),
    join(homedir(), ".local", "bin", "claude"),
    join(homedir(), ".claude", "local", "claude"),
    "/opt/homebrew/bin/claude",
    "/usr/local/bin/claude",
  ];
  return candidats.find((c) => c && existsSync(c));
}

function claudeCodeBranche(cli: string): boolean {
  try {
    const sortie = execFileSync(cli, ["mcp", "get", SERVER_KEY], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 15_000 });
    return sortie.includes(serverLaunchCommand().command);
  } catch {
    return false;
  }
}

function claudeDesktopBranche(): boolean {
  try {
    const cfg = JSON.parse(readFileSync(desktopConfigPath(), "utf8")) as { mcpServers?: Record<string, { command?: string }> };
    return cfg.mcpServers?.[SERVER_KEY]?.command === serverLaunchCommand().command;
  } catch {
    return false;
  }
}

type Reponse = Record<string, unknown> & { ok: boolean };

async function executer(cmd: string): Promise<Reponse> {
  switch (cmd) {
    case "etat": {
      const { source, ...creds } = await localCredentials(credentialsFromEnv());
      const cli = claudeCli();
      return {
        ok: true,
        version: VERSION,
        trousseau: await keychainAvailable(),
        modules: modules(creds).map((m) => ({ module: m.module, actif: m.actif, acces: m.acces })),
        sources: [...new Set(Object.values(source))],
        claude_desktop: claudeDesktopBranche(),
        claude_code: cli ? claudeCodeBranche(cli) : null,
      };
    }
    case "identifiants": {
      if (!(await keychainAvailable())) return { ok: false, error: "keychain_unavailable" };
      const { url, fermee } = await demarrerPageLocale();
      console.error(`Page de connexion : ${url}`);
      return { ok: true, issue: await fermee };
    }
    case "tester": {
      const { source: _s, ...creds } = await localCredentials(credentialsFromEnv());
      const tests = await checkCredentials(creds);
      return { ok: true, tests: tests.map((t) => ({ module: t.module, niveau: t.level, message: t.message })) };
    }
    case "brancher": {
      const desktop = updateDesktopConfig(desktopConfigPath());
      const cli = claudeCli();
      let code: "branche" | "absent" | "echec" = "absent";
      if (cli) {
        try {
          execFileSync(cli, ["mcp", "remove", "--scope", "user", SERVER_KEY], { stdio: "ignore", timeout: 15_000 });
        } catch {
          /* pas encore déclaré */
        }
        try {
          execFileSync(cli, ["mcp", "add-json", "--scope", "user", SERVER_KEY, JSON.stringify({ type: "stdio", ...serverLaunchCommand() })], {
            stdio: "ignore",
            timeout: 15_000,
          });
          code = "branche";
        } catch {
          code = "echec";
        }
      }
      return { ok: true, claude_desktop: desktop, claude_code: code };
    }
    case "retirer": {
      const desktop = updateDesktopConfig(desktopConfigPath(), true);
      const cli = claudeCli();
      if (cli) {
        try {
          execFileSync(cli, ["mcp", "remove", "--scope", "user", SERVER_KEY], { stdio: "ignore", timeout: 15_000 });
        } catch {
          /* déjà absent */
        }
      }
      return { ok: true, claude_desktop: desktop };
    }
    case "self-check": {
      const manquants: string[] = [];
      for (const f of ["index.js", "cli-config.js"]) if (!existsSync(join(ICI, f))) manquants.push(f);
      for (const f of ["logo-khetys.png", "fonts/lato-latin-400-normal.woff2"]) if (!existsSync(join(ICI, "..", "public", f))) manquants.push(f);
      let trousseau = "ok";
      try {
        await import("@napi-rs/keyring");
      } catch (e) {
        trousseau = `bibliothèque absente : ${e instanceof Error ? e.message : String(e)}`;
      }
      const ok = manquants.length === 0 && trousseau === "ok";
      return ok ? { ok, version: VERSION } : { ok, error: "incomplete_engine", manquants, trousseau };
    }
    default:
      return { ok: false, error: "unknown_command" };
  }
}

const [mode, cmd] = process.argv.slice(2);
if (mode !== "api" || !cmd) {
  process.stdout.write(`${JSON.stringify({ ok: false, error: "usage", usage: "moteur api <etat|identifiants|tester|brancher|retirer|self-check>" })}\n`);
  process.exit(2);
}
// Une bibliothèque qui écrirait sur la sortie standard casserait le JSON : tout journal part sur stderr.
console.log = console.error;
let reponse: Reponse;
try {
  reponse = await executer(cmd);
} catch (e) {
  console.error(e);
  reponse = { ok: false, error: "internal" };
}
process.stdout.write(`${JSON.stringify(reponse)}\n`);
process.exit(reponse.ok ? 0 : 1);
