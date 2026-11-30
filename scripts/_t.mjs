import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/client/stdio";
const c = new Client({ name: "t", version: "1" });
await c.connect(new StdioClientTransport({ command: "node", args: ["dist/index.js"], stderr: "ignore", env: { ...getDefaultEnvironment(), HTTPS_PROXY: process.env.HTTPS_PROXY, NODE_USE_ENV_PROXY: "1", NODE_EXTRA_CA_CERTS: "/root/.ccr/ca-bundle.crt", APF_KEYRING_STORE: "/tmp/none.json" } }));
console.log((await c.listTools()).tools.length);
const calls = JSON.parse(process.argv[2]);
for (const [n, a] of calls) { const r = await c.callTool({ name: n, arguments: a }); const s = r.content.map((x) => x.text).join(""); console.log(`\n## ${n} ${JSON.stringify(a)} err=${!!r.isError} len=${s.length}\n${s.slice(0, 1100)}`); }
await c.close();
