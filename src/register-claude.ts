#!/usr/bin/env node
/**
 * Inscription du serveur local dans Claude Desktop (claude_desktop_config.json), sans aucune clé :
 * le serveur lit ses identifiants dans le trousseau (api-publiques-fr-config). Claude Desktop et Claude Code
 * lancent la même commande, donc lisent la même entrée du trousseau.
 *   api-publiques-fr-register-claude           écrit l'entrée « api-publiques-fr » (sauvegarde .bak, autres serveurs conservés)
 *   api-publiques-fr-register-claude --print   affiche l'entrée en JSON (pour `claude mcp add-json`)
 *   api-publiques-fr-register-claude --remove  retire l'entrée
 * Modèle : odoo-mcp-server (odoo-mcp-register-claude).
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const SERVER_KEY = "api-publiques-fr";

/** Commande de lancement : le Node qui exécute cette commande (copie privée installée) + le serveur voisin. */
export function serverLaunchCommand(): { command: string; args: string[] } {
  return { command: process.execPath, args: [join(dirname(fileURLToPath(import.meta.url)), "index.js")] };
}

export function desktopConfigPath(platform = process.platform, env = process.env, home = homedir()): string {
  if (env.APF_CLAUDE_CONFIG) return env.APF_CLAUDE_CONFIG;
  if (platform === "darwin") return join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json");
  if (platform === "win32") return join(env.APPDATA || join(home, "AppData", "Roaming"), "Claude", "claude_desktop_config.json");
  return join(env.XDG_CONFIG_HOME || join(home, ".config"), "Claude", "claude_desktop_config.json");
}

export function updateDesktopConfig(path: string, remove = false): "créée" | "mise à jour" | "retirée" | "absente" {
  let cfg: { mcpServers?: Record<string, unknown>; [k: string]: unknown } = {};
  if (existsSync(path)) {
    const raw = readFileSync(path, "utf8");
    try {
      cfg = raw.trim() ? JSON.parse(raw) : {};
    } catch {
      throw new Error(`Configuration Claude Desktop illisible (${path}) : corriger le JSON ou supprimer le fichier, puis relancer.`);
    }
    copyFileSync(path, `${path}.bak`);
  }
  cfg.mcpServers ??= {};
  const existed = SERVER_KEY in cfg.mcpServers;
  if (remove) {
    if (!existed) return "absente";
    delete cfg.mcpServers[SERVER_KEY];
  } else {
    // Aucune variable d'environnement : identifiants lus dans le trousseau.
    cfg.mcpServers[SERVER_KEY] = { ...serverLaunchCommand() };
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(cfg, null, 2)}\n`);
  return remove ? "retirée" : existed ? "mise à jour" : "créée";
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const arg = process.argv[2];
  if (arg === "--print") {
    process.stdout.write(`${JSON.stringify({ type: "stdio", ...serverLaunchCommand() })}\n`);
  } else {
    const path = desktopConfigPath();
    const r = updateDesktopConfig(path, arg === "--remove");
    console.log(`Claude Desktop : entrée « ${SERVER_KEY} » ${r} (${path}${existsSync(`${path}.bak`) ? ", sauvegarde .bak" : ""}).`);
  }
}
