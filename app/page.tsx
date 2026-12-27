import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MemoStale } from "../src/web/MemoStale.js";

export const dynamic = "force-static";

/** The sample files are read once, at build time, and shipped inside the page. */
const sample = (path: string) => readFileSync(join(process.cwd(), "sample", path), "utf8");

export default function Page() {
  return <MemoStale sampleState={sample("state.json")} sampleDocument={sample("v2/service-agreement.md")} />;
}
