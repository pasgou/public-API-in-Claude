#!/usr/bin/env node
/**
 * Entrée locale (stdio) : Claude Desktop via bundle .mcpb, Claude Code via `claude mcp add`.
 * Identifiants : variables d'environnement, sinon trousseau du système (commande api-publiques-fr-config).
 * Version distante : src/remote/main.ts.
 */
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { credentialsFromEnv } from "./config.js";
import { localCredentials } from "./keychain.js";
import { createServer, VERSION } from "./server.js";
import { modules } from "./tools/statut.js";

const { source, ...creds } = await localCredentials(credentialsFromEnv());
serveStdio(() => createServer(creds));
console.error(
  `api-publiques-fr ${VERSION} (stdio) — modules actifs : ${modules(creds).filter((m) => m.actif).map((m) => m.module).join(", ")}` +
    (Object.keys(source).length ? ` — identifiants : ${[...new Set(Object.values(source))].join(" + ")}` : ""),
);
