import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkBlackboard, parseBlackboard, type Finding, type Status } from "../src/core/index.js";
import { wordDiff } from "../src/web/diff.js";
import { matchDocuments, originalNames, readTextFile, SKIP } from "../src/web/documents.js";
import { noteNames, reviewList, SHORT, shortText, STATUS_TEXT, summarise } from "../src/web/review.js";

const read = (p: string) => readFileSync(new URL(`../sample/${p}`, import.meta.url), "utf8");
const board = parseBlackboard(read("state.json"));
const v2 = read("v2/service-agreement.md");

describe("matching new files to original documents", () => {
  const file = (name: string) => ({ name, text: `text of ${name}` });
  const originals = ["contract.md", "schedule.md"];

  it("lists each original once", () =>
    expect(originalNames({ entries: [], documents: [file("a.md"), file("A.md"), file("b.md")] })).toEqual(["a.md", "b.md"]));
  it("pairs files with the same name, ignoring case", () => {
    const m = matchDocuments([file("Contract.md")], originals, {});
    expect(m.documents).toEqual([{ name: "contract.md", text: "text of Contract.md" }]);
    expect(m.undecided).toEqual([]);
    expect(m.notProvided).toEqual(["schedule.md"]);
  });
  it("asks instead of guessing, even when there is only one original", () => {
    const m = matchDocuments([file("contract-v2.md")], ["contract.md"], {});
    expect(m.undecided).toEqual(["contract-v2.md"]);
    expect(m.documents).toEqual([]);
  });
  it("uses the original the user chose", () => {
    const m = matchDocuments([file("contract-v2.md")], originals, { "contract-v2.md": "contract.md" });
    expect(m.undecided).toEqual([]);
    expect(m.pairs).toEqual([{ file: "contract-v2.md", original: "contract.md" }]);
    expect(m.documents).toEqual([{ name: "contract.md", text: "text of contract-v2.md" }]);
  });
  it("leaves out a file the user skipped", () => {
    const m = matchDocuments([file("notes.txt")], originals, { "notes.txt": SKIP });
    expect([m.undecided, m.documents]).toEqual([[], []]);
  });
  it("asks again when the chosen original is not in this state file", () =>
    expect(matchDocuments([file("x.md")], originals, { "x.md": "gone.md" }).undecided).toEqual(["x.md"]));
  it("reports two files for one original", () => {
    const m = matchDocuments([file("contract.md"), file("contract-v2.md")], originals, { "contract-v2.md": "contract.md" });
    expect(m.conflicts).toEqual([{ original: "contract.md", files: ["contract.md", "contract-v2.md"] }]);
  });
  it("gives the same result for a renamed file as for the original name", () => {
    const m = matchDocuments([{ name: "agreement-v2.md", text: v2 }], originalNames(board), { "agreement-v2.md": "service-agreement.md" });
    expect(checkBlackboard(board, m.documents)).toEqual(checkBlackboard(board, [{ name: "service-agreement.md", text: v2 }]));
  });
});

describe("reading an uploaded file", () => {
  const load = (name: string, body: BlobPart) => readTextFile(new File([body], name), [".md", ".txt"]);
  it("reads text", async () => expect(await load("a.TXT", "“Fee”")).toBe("“Fee”"));
  it("rejects a wrong type, an empty file and unreadable text", async () => {
    await expect(load("a.pdf", "x")).rejects.toThrow('"a.pdf" is not a .md or .txt file.');
    await expect(load("a.md", " \n")).rejects.toThrow("is empty");
    await expect(load("a.md", new Uint8Array([0x93, 0x46]))).rejects.toThrow("UTF-8");
  });
});

describe("review list", () => {
  const report = checkBlackboard(board, [{ name: "service-agreement.md", text: v2 }]);
  const text = reviewList(report);

  it("gives old and new wording for a changed note", () =>
    expect(text).toContain(
      [
        "1. Monthly fee",
        "   Note: The monthly fee is $4,000.",
        "   Document: service-agreement.md",
        "   Old wording: The Client shall pay a monthly service fee of $4,000.",
        "   New wording: The Client shall pay a monthly service fee of $5,500.",
      ].join("\n"),
    ));
  it("says when the wording is gone", () => {
    expect(text).toContain("Old wording: If uptime falls below this level");
    expect(text).toContain("New wording: not found in the new document");
  });
  it("names what each at-risk note depends on", () => {
    expect(text).toContain("Depends on: Monthly fee (Changed); Initial term (Unchanged)");
    expect(text).toContain("Depends on: Budget fit (At risk); Outage protection (At risk)");
    expect(text).not.toMatch(/\be\d+\b/);
    expect(text).not.toContain("Fresh");
    expect(STATUS_TEXT.fresh.label).toBe("Unchanged");
  });
  it("has only changed, missing and at-risk notes, in that order", () => {
    expect(text.match(/^[A-Z ]+ \(\d+\)$/gm)).toEqual(["CHANGED (2)", "MISSING (1)", "AT RISK (5)"]);
    expect(text).not.toContain("Payment terms\n");
  });
  it("tells apart notes with no label or the same label", () => {
    const f = (id: string, label: string, content: string) => ({ id, label, content }) as Finding;
    expect([...noteNames([f("1", "", "A"), f("2", "Fee", "B"), f("3", "Fee", "C"), f("4", "Term", "D")]).values()]).toEqual(["A", "Fee: B", "Fee: C", "Term"]);
  });
});

describe("summary sentence", () => {
  const make = (statuses: Status[], strategies: string[] = []) => {
    const counts: Record<Status, number> = { changed: 0, missing: 0, at_risk: 0, unverified: 0, fresh: 0 };
    const findings = [
      ...statuses.map((status) => ({ status, type: "analysis", content: "x" })),
      ...strategies.map((content) => ({ status: "at_risk", type: "strategy", content })),
    ] as Finding[];
    for (const f of findings) counts[f.status]++;
    return summarise({ task: "", counts, findings, links: [] });
  };

  it("summarises the sample", () =>
    expect(summarise(checkBlackboard(board, [{ name: "service-agreement.md", text: v2 }]))).toEqual({
      headline: "3 notes are out of date, and 5 conclusions depend on them.",
      recheck: "Check again before relying on: “Recommend signing the agreement.”",
    }));
  it("handles one and many", () => {
    expect(make(["changed", "at_risk"]).headline).toBe("1 note is out of date, and 1 conclusion depends on it.");
    expect(make(["missing", "at_risk", "at_risk"]).headline).toBe("1 note is out of date, and 2 conclusions depend on it.");
    expect(make(["changed", "missing", "at_risk"]).headline).toBe("2 notes are out of date, and 1 conclusion depends on them.");
  });
  it("handles stale notes that nothing depends on", () => {
    expect(make(["changed", "fresh"])).toEqual({ headline: "1 note is out of date.", recheck: "" });
    expect(make(["changed", "missing"]).headline).toBe("2 notes are out of date.");
  });
  it("does not call notes fine when they could not be checked", () => {
    expect(make(["fresh"]).headline).toBe("No out-of-date notes were found.");
    expect(make(["fresh", "unverified"]).headline).toBe("No out-of-date notes were found, but 1 note could not be checked.");
    expect(make(["fresh", "unverified", "unverified"]).headline).toBe("No out-of-date notes were found, but 2 notes could not be checked.");
    expect(make(["unverified"]).headline).toBe("None of the notes could be checked.");
    expect(make([]).headline).toBe("There are no active notes to check.");
  });
  it("quotes every at-risk recommendation, and only those", () => {
    expect(make(["changed"], ["A.", "B."]).recheck).toBe("Check again before relying on: “A.” and “B.”");
    expect(make(["changed"], ["A.", "B.", "C."]).recheck).toBe("Check again before relying on: “A.”, “B.” and “C.”");
    expect(make(["changed", "at_risk"]).recheck).toBe("");
  });
});

describe("short version of a long note", () => {
  const long = "Do not sign this agreement as drafted, because the total cost is over budget and several important terms are missing.";
  const recommend = (label: string, content: string) => {
    const f = { id: "r", status: "at_risk", type: "strategy", label, content } as Finding;
    return { task: "", counts: { changed: 1, missing: 0, at_risk: 1, unverified: 0, fresh: 0 }, findings: [f], links: [] };
  };

  it("keeps text of up to 100 characters", () => {
    const exact = "a".repeat(48) + " b " + "c".repeat(49);
    expect([exact.length, SHORT]).toEqual([100, 100]);
    expect(shortText({ label: "Label", content: exact })).toBe(exact);
    expect(shortText({ label: "Label", content: `${exact}d` })).toBe("Label");
  });
  it("cuts text without a label after a whole word", () => {
    const text = shortText({ label: " ", content: long });
    expect(text).toBe("Do not sign this agreement as drafted, because the total cost is over budget and several important…");
    expect(text.length).toBeLessThanOrEqual(100);
  });
  it("drops punctuation before the cut", () =>
    expect(shortText({ label: "", content: `${"a".repeat(60)}, ${"b".repeat(60)}` })).toBe(`${"a".repeat(60)}…`));
  it("cuts inside a word only when there is just one", () => expect(shortText({ label: "", content: "x".repeat(300) })).toBe(`${"x".repeat(99)}…`));
  it("is used in the summary, while the copied list keeps the full text", () => {
    expect(summarise(recommend("Do not sign", long)).recheck).toBe("Check again before relying on: “Do not sign”");
    expect(summarise(recommend("", long)).recheck).toContain("several important…”");
    expect(reviewList(recommend("Do not sign", long))).toContain(`Note: ${long}`);
    expect(reviewList(recommend("", long))).toContain(long);
  });
});

describe("wordDiff", () => {
  const marked = (parts: { text: string; changed: boolean }[]) => parts.filter((p) => p.changed).map((p) => p.text);
  it("marks only the differing words and keeps the full text", () => {
    const d = wordDiff("The fee is $4,000.", "The fee is $5,500.");
    expect([marked(d.before), marked(d.after)]).toEqual([["$4,000"], ["$5,500"]]);
    expect(d.after.map((p) => p.text).join("")).toBe("The fee is $5,500.");
  });
  it("marks an added word on the new side only", () => {
    const d = wordDiff("The Client may assign.", "The Client may not assign.");
    expect([marked(d.before), marked(d.after)]).toEqual([[], ["not"]]);
  });
  it("ignores curly and straight quotes", () => expect(marked(wordDiff("“Client”", '"Client"').after)).toEqual([]));
});
