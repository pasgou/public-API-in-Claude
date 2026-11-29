/** Test de l'inscription Claude Desktop : autres serveurs conservés, sauvegarde .bak, retrait. npx tsx scripts/test-register.ts */
import { strict as assert } from "node:assert";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { desktopConfigPath, serverLaunchCommand, SERVER_KEY, updateDesktopConfig } from "../src/register-claude.js";

const dir = mkdtempSync(join(tmpdir(), "apf-"));
const path = join(dir, "Claude", "claude_desktop_config.json");
assert.equal(updateDesktopConfig(path), "créée");
writeFileSync(path, JSON.stringify({ mcpServers: { "odoo-mcp-server": { command: "x" } }, autreReglage: true }));
assert.equal(updateDesktopConfig(path), "créée");
const cfg = JSON.parse(readFileSync(path, "utf8"));
assert.ok(cfg.mcpServers["odoo-mcp-server"] && cfg.autreReglage === true, "autres serveurs et réglages conservés");
assert.deepEqual(cfg.mcpServers[SERVER_KEY], serverLaunchCommand());
assert.ok(!("env" in cfg.mcpServers[SERVER_KEY]), "aucune clé dans la configuration");
assert.ok(existsSync(`${path}.bak`), "sauvegarde .bak");
assert.equal(updateDesktopConfig(path), "mise à jour");
assert.equal(updateDesktopConfig(path, true), "retirée");
assert.ok(JSON.parse(readFileSync(path, "utf8")).mcpServers["odoo-mcp-server"]);
assert.equal(desktopConfigPath("linux", { XDG_CONFIG_HOME: "" }, "/h"), "/h/.config/Claude/claude_desktop_config.json");
assert.equal(desktopConfigPath("darwin", {}, "/Users/u"), "/Users/u/Library/Application Support/Claude/claude_desktop_config.json");
console.error("Inscription Claude Desktop : OK");
