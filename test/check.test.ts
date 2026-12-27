import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkBlackboard, checkQuote, dependencyLinks, parseBlackboard, type Blackboard, type Entry } from "../src/core/index.js";

const read = (p: string) => readFileSync(new URL(`../sample/${p}`, import.meta.url), "utf8");
const status = (q: string, a: string, b: string) => checkQuote(q, a, b).status;
const entry = (id: string, type: Entry["type"], supports_entries: string[] = [], evidence?: string): Entry => ({
  id, type, content: id, supports_entries, source: evidence ? { document: "a.md", evidence } : null,
});

describe("checkQuote", () => {
  const old = "The fee is $50,000 per year. Payment is due in 30 days.";

  it("is fresh when nothing changed", () => expect(status("The fee is $50,000", old, old)).toBe("fresh"));
  it("ignores line wraps, case and curly quotes", () =>
    expect(status(`the "Client" pays`, `The “Client” pays monthly.`, `The "client"\npays   monthly.`)).toBe("fresh"));
  it("ignores edits elsewhere in the document", () =>
    expect(status("The fee is $50,000", old, old.replace("30 days", "45 days"))).toBe("fresh"));
  it("shows before and after when the value changed", () => {
    const r = checkQuote("The fee is $50,000", old, old.replace("$50,000", "$75,000"));
    expect(r).toMatchObject({ status: "changed", before: "The fee is $50,000 per year.", after: "The fee is $75,000 per year." });
  });
  it("catches a change outside a short quote", () =>
    expect(status("The fee is", old, old.replace("$50,000", "$75,000"))).toBe("changed"));
  it("catches an added 'not'", () =>
    expect(status("may assign", "The Client may assign this Agreement.", "The Client may not assign this Agreement.")).toBe("changed"));
  it("does not accept the same number in another sentence", () =>
    expect(status("$500", "The deposit is $500. The late fine is $500.", "The deposit is $900. The late fine is $500.")).toBe("changed"));
  it("does not match part of a longer number", () =>
    expect(status("fee is $50", "The fee is $50.", "The fee is $50.75.")).toBe("changed"));
  it("is missing when the statement was removed", () =>
    expect(status("The fee is $50,000", old, "Payment is due in 30 days.")).toBe("missing"));
  it("stays fresh when a sentence only moved", () =>
    expect(status("The fee is $50,000", old, "Payment is due in 30 days. The fee is $50,000 per year.")).toBe("fresh"));
  it("is unverified when the quote was never in the original", () =>
    expect(status("The fee is one million", old, old)).toBe("unverified"));
  it("keeps headings out of the sentence", () =>
    expect(checkQuote("The fee is $5", "## 1. Fees\nThe fee is $5.", "## 1. Fees\nThe fee is $9.").before).toBe("The fee is $5."));
  it("still splits after a sentence that ends in a number", () =>
    expect(status("Pay by 2027", "Pay by 2027. Renew by 2028.", "Pay by 2027. Renew by 2029.")).toBe("fresh"));
  it("handles a quote across two sentences", () => {
    const q = "per year. Payment is due";
    expect(status(q, old, old)).toBe("fresh");
    expect(status(q, old, "Something else entirely.")).toBe("missing");
  });
});

describe("dependencies", () => {
  it("reads the link the same way in both directions", () => {
    const want = [{ from: "fact", to: "view" }];
    expect(dependencyLinks([entry("fact", "observation", ["view"]), entry("view", "analysis")])).toEqual(want);
    expect(dependencyLinks([entry("fact", "observation"), entry("view", "analysis", ["fact"])])).toEqual(want);
  });
  it("spreads risk through a chain and survives cycles", () => {
    const bb: Blackboard = {
      documents: [{ name: "a.md", text: "The fee is $5." }],
      entries: [entry("a", "observation", [], "fee is $5"), entry("b", "analysis", ["a", "c"]), entry("c", "analysis", ["b"]), entry("d", "strategy", ["c"])],
    };
    const r = checkBlackboard(bb, [{ name: "a.md", text: "The fee is $9." }]);
    expect(r.findings.map((f) => f.status)).toEqual(["changed", "at_risk", "at_risk", "at_risk"]);
  });
  it("skips superseded entries and unknown ids", () => {
    const bb: Blackboard = { documents: [], entries: [{ ...entry("a", "observation"), status: "superseded" }, entry("b", "analysis", ["a", "zzz"])] };
    const r = checkBlackboard(bb, []);
    expect(r.findings.map((f) => f.id)).toEqual(["b"]);
    expect(r.links).toEqual([]);
  });
  it("does not call an entry fresh when no new document was given", () => {
    const bb: Blackboard = { documents: [{ name: "a.md", text: "The fee is $5." }], entries: [entry("a", "observation", [], "fee is $5")] };
    expect(checkBlackboard(bb, []).findings[0]!.status).toBe("unverified");
  });
});

describe("source documents cited by id", () => {
  const cite = (document: string): Entry => ({ id: "e1", type: "observation", content: "x", source: { document, evidence: "The fee is $5" } });
  const doc = (id: string | undefined, name: string, text = "The fee is $5.") => ({ ...(id && { id }), name, text });
  const check = (document: string, documents: Blackboard["documents"], name = "a.md") =>
    checkBlackboard({ entries: [cite(document)], documents }, [{ name, text: "The fee is $9." }]).findings[0]!;

  it("finds the document by id and shows its name", () => {
    expect(check("doc_1", [doc("doc_1", "a.md")])).toMatchObject({ status: "changed", document: "a.md" });
    expect(check(" doc_1 ", [doc("doc_1", "a.md")])).toMatchObject({ status: "changed", document: "a.md" });
  });
  it("still finds it by name", () => {
    expect(check("A.md", [doc("doc_1", "a.md")]).status).toBe("changed");
    expect(check("a.md", [doc(undefined, "a.md")]).status).toBe("changed");
  });
  it("uses exactly the cited document when a name is registered twice", () => {
    const twice = [doc("doc_1", "a.md", "Nothing here."), doc("doc_2", "a.md")];
    expect(check("doc_1", twice).status).toBe("unverified");
    expect(check("doc_2", twice).status).toBe("changed");
    expect(check("a.md", twice).status).toBe("changed");
  });
  it("prefers an id over another document's name", () =>
    expect(check("doc_1", [doc("doc_2", "doc_1"), doc("doc_1", "a.md")]).document).toBe("a.md"));
  it("is unverified for an unknown id or a missing new version", () => {
    expect(check("doc_9", [doc("doc_1", "a.md")]).reason).toBe("The original document is not on the blackboard.");
    expect(check("doc_1", [doc("doc_1", "a.md")], "b.md").reason).toBe("No new version of this document was given.");
  });
  it("gives the sample the same result when it cites ids", () => {
    const board = parseBlackboard(read("state.json"));
    const byId = { ...board, entries: board.entries.map((e) => (e.source ? { ...e, source: { ...e.source, document: "doc_1" } } : e)) };
    const v2 = [{ name: "service-agreement.md", text: read("v2/service-agreement.md") }];
    expect(checkBlackboard(byId, v2)).toEqual(checkBlackboard(board, v2));
  });
});

describe("sample made by the real Blackboard MCP server", () => {
  const board = parseBlackboard(read("state.json"));
  const run = (v: string) => checkBlackboard(board, [{ name: "service-agreement.md", text: read(`${v}/service-agreement.md`) }]);

  it("reports nothing for the same version", () => {
    const { counts } = run("v1");
    expect([counts.changed, counts.missing, counts.at_risk, counts.fresh]).toEqual([0, 0, 0, 6]);
  });
  it("finds the edits and every conclusion built on them", () => {
    const got = Object.fromEntries(run("v2").findings.map((f) => [f.label, f.status]));
    expect(got).toEqual({
      "Monthly fee": "changed", "Payment terms": "fresh", "Initial term": "fresh", "Notice period": "changed",
      "Uptime promise": "fresh", "Outage credit": "missing", "Total cost": "at_risk", "Exit cost": "at_risk",
      "Budget fit": "at_risk", "Outage protection": "at_risk", Recommendation: "at_risk",
    });
  });
});

describe("parseBlackboard", () => {
  it("rejects bad input with a readable message", () => {
    expect(() => parseBlackboard("nope")).toThrow("not valid JSON");
    expect(() => parseBlackboard("{}")).toThrow("not a Blackboard MCP state file");
    expect(() => parseBlackboard('{"documents":[],"entries":[{"id":"a","type":"gap","content":"x"},{"id":"a","type":"gap","content":"y"}]}')).toThrow("used twice");
  });
});
