// Builds the sample blackboard with the real Blackboard MCP server.
// Usage: copy into packages/blackboard-mcp of dl1683/irys-stateful-swarms (after npm install && npm run build), then:
//   node make-sample.mjs dist/index.js <memostale folder> <empty output folder>
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { readFileSync } from "fs";
const [server, root, out] = process.argv.slice(2);
const c = new Client({ name: "gen", version: "1" });
await c.connect(new StdioClientTransport({ command: "node", args: [server], env: { ...process.env, CLAUDE_PROJECT_DIR: out } }));
const call = async (name, a) => { const r = await c.callTool({ name, arguments: a }); if (r.isError) throw Error(JSON.stringify(r)); return r; };
const r = await call("bb_create", { task: "Review the Bluepeak service agreement for Northwind Retail" });
const { readdirSync } = await import("fs");
const id = readdirSync(out + "/.blackboard")[0];
await call("bb_add_document", { blackboard_id: id, name: "service-agreement.md", text: readFileSync(root + "/sample/v1/service-agreement.md", "utf8") });
const o = (label, content, section, evidence) => ({ type: "observation", label, content, confidence: 0.95, source: { document: "service-agreement.md", section, evidence } });
const add = async (entries) => call("bb_add_entries", { blackboard_id: id, entries });
await add([
  o("Monthly fee", "The monthly fee is $4,000.", "1. Fees", "monthly service fee of $4,000"),
  o("Payment terms", "Invoices are due in 30 days.", "1. Fees", "Invoices are due within 30 days of receipt."),
  o("Initial term", "The contract runs for 24 months.", "2. Term", "The initial term of this Agreement is 24 months from 1 January 2027."),
  o("Notice period", "Either side can leave with 60 days notice.", "3. Termination", "terminate this Agreement with 60 days written notice"),
  o("Uptime promise", "The provider promises 99.9% uptime.", "4. Service Levels", "The Provider guarantees 99.9% monthly uptime."),
  o("Outage credit", "The client gets 10% back when uptime is missed.", "4. Service Levels", "the Client receives a credit of 10% of the monthly fee"),
]);
await add([
  { type: "calculation", label: "Total cost", content: "Total cost over 24 months is $96,000.", confidence: 0.9, supports_entries: ["e1", "e3"] },
  { type: "calculation", label: "Exit cost", content: "Leaving early costs about $8,000 (two months of fees).", confidence: 0.8, supports_entries: ["e1", "e4"] },
]);
await add([
  { type: "analysis", label: "Budget fit", content: "The contract fits the $100,000 budget.", confidence: 0.85, supports_entries: ["e7"] },
  { type: "analysis", label: "Outage protection", content: "The client is protected if the service goes down.", confidence: 0.8, supports_entries: ["e5", "e6"] },
]);
await add([{ type: "strategy", label: "Recommendation", content: "Recommend signing the agreement.", confidence: 0.8, supports_entries: ["e9", "e10"] }]);
await c.close();
