/** Input: the parts of a Blackboard MCP `state.json` that MemoStale reads. */
export type EntryType = "observation" | "calculation" | "analysis" | "strategy" | "gap";

export interface Entry {
  id: string;
  type: EntryType;
  label?: string;
  content: string;
  source?: { document: string; section?: string; evidence: string } | null;
  status?: string;
  supports_entries?: string[];
}

export interface Blackboard {
  id?: string;
  task?: string;
  entries: Entry[];
  documents: { id?: string; name: string; text: string }[];
}

/** New version of a source document. `name` must match the name on the blackboard. */
export interface NewDocument {
  name: string;
  text: string;
}

export type Status =
  | "fresh" // the quote and the sentence around it are unchanged
  | "changed" // the quoted sentence now says something else
  | "missing" // nothing similar is left in the new document
  | "at_risk" // the entry builds on a changed or missing entry
  | "unverified"; // cannot be checked, see `reason`

export interface Finding {
  id: string;
  type: EntryType;
  label: string;
  content: string;
  status: Status;
  reason: string;
  document?: string;
  before?: string;
  after?: string;
  /** Entries this one directly builds on that are stale or at risk. */
  because?: string[];
}

export interface Report {
  task: string;
  counts: Record<Status, number>;
  findings: Finding[];
  /** Dependency links: `to` builds on `from`. */
  links: { from: string; to: string }[];
}
