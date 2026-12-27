import type { Blackboard } from "./types.js";

/** Parse a Blackboard MCP `state.json`. Throws an Error with a readable message. */
export function parseBlackboard(json: string): Blackboard {
  let data: any;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("This is not valid JSON.");
  }
  if (!data || !Array.isArray(data.entries) || !Array.isArray(data.documents)) {
    throw new Error("This is not a Blackboard MCP state file: it needs `entries` and `documents`.");
  }
  const ids = new Set<string>();
  for (const e of data.entries) {
    if (!e || typeof e.id !== "string" || typeof e.content !== "string" || typeof e.type !== "string") {
      throw new Error("An entry is missing its `id`, `type` or `content`.");
    }
    if (ids.has(e.id)) throw new Error(`Entry id "${e.id}" is used twice.`);
    ids.add(e.id);
    if (e.source && (typeof e.source.document !== "string" || typeof e.source.evidence !== "string")) {
      throw new Error(`Entry "${e.id}" has a source without \`document\` or \`evidence\`.`);
    }
    if (e.supports_entries !== undefined && !Array.isArray(e.supports_entries)) {
      throw new Error(`Entry "${e.id}" has an invalid \`supports_entries\`.`);
    }
  }
  for (const d of data.documents) {
    if (!d || typeof d.name !== "string" || typeof d.text !== "string") {
      throw new Error("A document is missing its `name` or `text`.");
    }
  }
  return data as Blackboard;
}
