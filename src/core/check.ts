import type { Blackboard, Entry, Finding, NewDocument, Report, Status } from "./types.js";
import { closest, hasQuote, normalize, sentences } from "./text.js";

/** Below this word overlap, two sentences are treated as unrelated. */
const SAME_SENTENCE = 0.5;

/** Facts come first, conclusions later. */
const TIER: Record<string, number> = { observation: 0, calculation: 1, analysis: 2, gap: 2, strategy: 3 };

type Check = Pick<Finding, "status" | "reason" | "before" | "after">;

/** Compare one quoted entry with the new version of its document. */
export function checkQuote(quote: string, oldText: string, newText: string): Check {
  const oldSentences = sentences(oldText);
  // Where the quote was: the sentence(s) holding it. A quote may also span several sentences.
  const homes = oldSentences.filter((s) => hasQuote(s, quote));

  if (homes.length === 0 && !hasQuote(oldSentences.join(" "), quote)) {
    return { status: "unverified", reason: "The quote is not in the original document, so it cannot be compared." };
  }

  const newSentences = sentences(newText);
  const newJoined = newSentences.join(" ");
  if (homes.length === 0) {
    if (hasQuote(newJoined, quote)) return { status: "fresh", reason: "The quote is still in the document." };
    homes.push(quote);
  }

  const kept = new Set(newSentences.map(normalize));
  const lost = homes.filter((h) => !kept.has(normalize(h)));
  if (lost.length === 0) return { status: "fresh", reason: "The quote and its sentence are unchanged." };

  const before = lost[0]!;
  // Sentences that already existed elsewhere in the old version are not the new wording.
  const known = new Set(oldSentences.map(normalize));
  const match = closest(before, newSentences.filter((s) => !known.has(normalize(s))));
  if (match.score >= SAME_SENTENCE) {
    return {
      status: "changed",
      reason: hasQuote(match.text, quote)
        ? "The quote is still there, but the sentence around it changed."
        : "The quoted sentence now says something else.",
      before,
      after: match.text,
    };
  }
  return { status: "missing", reason: "This statement is no longer in the document.", before };
}

/**
 * Work out which entry builds on which.
 * Agents write `supports_entries` in both directions (fact -> conclusion and
 * conclusion -> fact), so the arrow alone is not reliable. The conclusion is the
 * entry with the higher tier or, for equal tiers, the one written later.
 */
export function dependencyLinks(entries: Entry[]): { from: string; to: string }[] {
  const position = new Map(entries.map((e, i) => [e.id, i]));
  const seen = new Set<string>();
  const links: { from: string; to: string }[] = [];
  for (const a of entries) {
    for (const otherId of a.supports_entries ?? []) {
      const at = position.get(otherId);
      if (at === undefined || otherId === a.id) continue;
      const b = entries[at]!;
      const byTier = (TIER[a.type] ?? 2) - (TIER[b.type] ?? 2);
      const aIsConclusion = byTier !== 0 ? byTier > 0 : position.get(a.id)! > at;
      const [from, to] = aIsConclusion ? [b.id, a.id] : [a.id, b.id];
      const key = JSON.stringify([from, to]);
      if (!seen.has(key)) {
        seen.add(key);
        links.push({ from, to });
      }
    }
  }
  return links;
}

/** Check every live entry on a blackboard against new versions of its documents. */
export function checkBlackboard(bb: Blackboard, newDocs: NewDocument[]): Report {
  const live = bb.entries.filter((e) => e.status !== "superseded" && e.status !== "retracted");
  const newByName = new Map(newDocs.map((d) => [normalize(d.name), d.text]));

  const findings = live.map((e): Finding => {
    const base = { id: e.id, type: e.type, label: e.label ?? "", content: e.content };
    const quote = e.source?.evidence?.trim();
    if (!e.source || !quote) return { ...base, status: "unverified", reason: "No source quote to check." };

    const document = e.source.document;
    const versions = bb.documents.filter((d) => normalize(d.name) === normalize(document));
    const newText = newByName.get(normalize(document));
    if (versions.length === 0) {
      return { ...base, document, status: "unverified", reason: "The original document is not on the blackboard." };
    }
    if (newText === undefined) {
      return { ...base, document, status: "unverified", reason: "No new version of this document was given." };
    }
    // The same document may be registered twice; use the latest version that holds the quote.
    const original = versions.findLast((d) => hasQuote(d.text, quote)) ?? versions.at(-1)!;
    return { ...base, document, ...checkQuote(quote, original.text, newText) };
  });

  const byId = new Map(findings.map((f) => [f.id, f]));
  const links = dependencyLinks(live);
  const stale = new Set(findings.filter((f) => f.status === "changed" || f.status === "missing").map((f) => f.id));
  const queue = [...stale];
  while (queue.length) {
    const from = queue.shift()!;
    for (const link of links) {
      if (link.from !== from) continue;
      const f = byId.get(link.to)!;
      (f.because ??= []).push(from);
      if (stale.has(f.id)) continue;
      stale.add(f.id);
      f.status = "at_risk";
      f.reason = "Built on information that changed.";
      queue.push(f.id);
    }
  }

  const counts: Record<Status, number> = { fresh: 0, changed: 0, missing: 0, at_risk: 0, unverified: 0 };
  for (const f of findings) counts[f.status]++;
  return { task: bb.task ?? "", counts, findings, links };
}
