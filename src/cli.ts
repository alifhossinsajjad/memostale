import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { checkBlackboard, parseBlackboard, type Status } from "./core/index.js";

const args = process.argv.slice(2);
const json = args.includes("--json");
const [statePath, ...docPaths] = args.filter((a) => a !== "--json");

if (!statePath || docPaths.length === 0) {
  console.error("Usage: npm run check -- <state.json> <new-document> [more documents] [--json]");
  process.exit(2);
}

const ICON: Record<Status, string> = { changed: "🔴", missing: "🔴", at_risk: "🟠", unverified: "⚪", fresh: "🟢" };
const ORDER: Status[] = ["changed", "missing", "at_risk", "unverified", "fresh"];

try {
  const board = parseBlackboard(readFileSync(statePath, "utf8"));
  const docs = docPaths.map((p) => ({ name: basename(p), text: readFileSync(p, "utf8") }));
  const report = checkBlackboard(board, docs);
  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const status of ORDER) {
      for (const f of report.findings.filter((x) => x.status === status)) {
        console.log(`${ICON[status]} ${status.toUpperCase().padEnd(10)} ${f.id}  ${f.content}`);
        if (status !== "fresh") console.log(`     ${f.reason}${status === "at_risk" ? ` (${f.because!.join(", ")})` : ""}`);
        if (f.before) console.log(`     was: ${f.before}`);
        if (f.after) console.log(`     now: ${f.after}`);
      }
    }
    console.log("\n" + ORDER.map((s) => `${s}: ${report.counts[s]}`).join("  "));
  }
  // Exit code 1 lets CI fail when memory is stale.
  process.exitCode = report.counts.changed + report.counts.missing > 0 ? 1 : 0;
} catch (err) {
  console.error(`Error: ${(err as Error).message}`);
  process.exitCode = 2;
}
