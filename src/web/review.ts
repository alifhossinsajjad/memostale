import type { Finding, Report, Status } from "../core/index.js";

export const ORDER: Status[] = ["changed", "missing", "at_risk", "unverified", "fresh"];

export const STATUS_TEXT: Record<Status, { label: string; meaning: string }> = {
  changed: { label: "Changed", meaning: "The sentence behind this note now says something else." },
  missing: { label: "Missing", meaning: "The sentence behind this note is no longer in the document." },
  at_risk: { label: "At risk", meaning: "This conclusion is built on information that changed. Check it again." },
  unverified: { label: "Unverified", meaning: "This note could not be checked." },
  fresh: { label: "Unchanged", meaning: "The sentence behind this note is unchanged." },
};

/** A readable name for every note: its label, or its text when the label is absent or shared. */
export function noteNames(findings: Finding[]): Map<string, string> {
  const label = (f: Finding) => (typeof f.label === "string" ? f.label.trim() : "");
  const uses = new Map<string, number>();
  for (const f of findings) uses.set(label(f), (uses.get(label(f)) ?? 0) + 1);
  return new Map(
    findings.map((f) => {
      if (!label(f)) return [f.id, f.content];
      return [f.id, uses.get(label(f))! > 1 ? `${label(f)}: ${f.content}` : label(f)];
    }),
  );
}

/** Longer recommendations are shown by their label where space is short. */
export const SHORT = 100;

/** A note's text when it is short, otherwise its label, otherwise its first words. */
export function shortText(note: Pick<Finding, "label" | "content">): string {
  const content = note.content.trim();
  if (content.length <= SHORT) return content;
  const label = typeof note.label === "string" ? note.label.trim() : "";
  return cutAtWord(label || content);
}

/** At most SHORT characters, ending after a whole word. Only a single huge word is cut inside. */
function cutAtWord(text: string): string {
  if (text.length <= SHORT) return text;
  const start = text.slice(0, SHORT); // one character more than fits beside the "…"
  const space = start.search(/\s\S*$/);
  const kept = space > 0 ? start.slice(0, space) : start.slice(0, -1).replace(/[\uD800-\uDBFF]$/, "");
  return `${kept.replace(/[\s,;:.–—-]+$/, "")}…`;
}

/** The notes this one builds on, those needing attention first. */
export function dependsOn(report: Report, id: string): Finding[] {
  const ids = new Set(report.links.filter((l) => l.to === id).map((l) => l.from));
  return ORDER.flatMap((status) => report.findings.filter((f) => f.status === status && ids.has(f.id)));
}

/** The result in one sentence, plus the at-risk recommendations it puts in doubt. */
export function summarise(report: Report): { headline: string; recheck: string } {
  const { counts, findings } = report;
  const stale = counts.changed + counts.missing;
  const notes = (n: number) => `${n} ${n === 1 ? "note" : "notes"}`;

  let headline: string;
  if (findings.length === 0) headline = "There are no active notes to check.";
  else if (stale > 0) {
    headline = `${notes(stale)} ${stale === 1 ? "is" : "are"} out of date`;
    if (counts.at_risk > 0) {
      const conclusions = counts.at_risk === 1 ? "1 conclusion depends" : `${counts.at_risk} conclusions depend`;
      headline += `, and ${conclusions} on ${stale === 1 ? "it" : "them"}`;
    }
    headline += ".";
  } else if (counts.unverified === findings.length) headline = "None of the notes could be checked.";
  else if (counts.unverified > 0) headline = `No out-of-date notes were found, but ${notes(counts.unverified)} could not be checked.`;
  else headline = "No out-of-date notes were found.";

  const quoted = findings.filter((f) => f.status === "at_risk" && f.type === "strategy").map((f) => `“${shortText(f)}”`);
  const list = quoted.length > 1 ? `${quoted.slice(0, -1).join(", ")} and ${quoted.at(-1)}` : quoted.join("");
  return { headline, recheck: list && `Check again before relying on: ${list}` };
}

/** The changed, missing and at-risk notes as plain text, for an email or a document. */
export function reviewList(report: Report): string {
  const names = noteNames(report.findings);
  const lines = ["MemoStale review list"];
  if (report.task) lines.push(`Task: ${report.task}`);

  for (const status of ["changed", "missing", "at_risk"] as const) {
    const notes = report.findings.filter((f) => f.status === status);
    if (notes.length === 0) continue;
    lines.push("", `${STATUS_TEXT[status].label.toUpperCase()} (${notes.length})`);
    notes.forEach((f, i) => {
      const name = names.get(f.id)!;
      lines.push("", `${i + 1}. ${name}`);
      if (name !== f.content) lines.push(`   Note: ${f.content}`);
      if (f.document) lines.push(`   Document: ${f.document}`);
      if (f.before) lines.push(`   Old wording: ${f.before}`);
      if (status === "changed") lines.push(`   New wording: ${f.after}`);
      if (status === "missing") lines.push("   New wording: not found in the new document");
      if (status === "at_risk") {
        const on = dependsOn(report, f.id).map((d) => `${names.get(d.id)} (${STATUS_TEXT[d.status].label})`);
        lines.push(`   Depends on: ${on.join("; ")}`);
      }
    });
  }
  return lines.join("\n") + "\n";
}
