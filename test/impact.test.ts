import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkBlackboard, parseBlackboard, type Entry, type Finding, type Report } from "../src/core/index.js";
import { keyDifference } from "../src/web/diff.js";
import { boxHeight, buildImpact, drawAcross, drawDown, MAX_NOTES, pathThrough, recommendationText, type Impact, type Link } from "../src/web/impact.js";

const read = (p: string) => readFileSync(new URL(`../sample/${p}`, import.meta.url), "utf8");
const sample = checkBlackboard(parseBlackboard(read("state.json")), [
  { name: "service-agreement.md", text: read("v2/service-agreement.md") },
]);

/** Notes named f* are facts that changed, r* are recommendations, all others are conclusions. */
function report(links: string[], extra: string[] = []): Report {
  const pairs = links.map((l) => l.split(">") as [string, string]);
  const ids = [...new Set([...pairs.flat(), ...extra])];
  const entries = ids.map((id): Entry => {
    const fact = id.startsWith("f");
    return {
      id,
      type: fact ? "observation" : id.startsWith("r") ? "strategy" : "analysis",
      label: id,
      content: id,
      source: fact ? { document: "a.md", evidence: "The fee is $5." } : null,
    };
  });
  const checked = checkBlackboard({ entries, documents: [{ name: "a.md", text: "The fee is $5." }] }, [{ name: "a.md", text: "The fee is $9." }]);
  // The links are set directly, so cycles and any direction can be tested.
  const linked = pairs.map(([from, to]) => ({ from, to }));
  const reached = new Set(ids.filter((id) => id.startsWith("f")));
  for (const _ of ids) for (const l of linked) if (reached.has(l.from)) reached.add(l.to);
  const findings = checked.findings.map((f): Finding => (reached.has(f.id) && f.status !== "changed" ? { ...f, status: "at_risk" } : f));
  return { ...checked, findings, links: linked };
}

function map(r: Report): Extract<Impact, { kind: "map" }> {
  const impact = buildImpact(r);
  if (impact.kind !== "map") throw new Error(`expected a map, got ${impact.kind}`);
  return impact;
}
const ids = (columns: Finding[][]) => columns.map((c) => c.map((f) => f.id));
const text = (links: Iterable<Link>) => [...links].map((l) => `${l.from}>${l.to}`).sort();

describe("what the map shows", () => {
  it("puts the sample in four columns, ending with the recommendation", () => {
    const m = map(sample);
    expect(m.columns.map((c) => c.map((f) => f.label))).toEqual([
      ["Monthly fee", "Notice period", "Outage credit"],
      ["Total cost", "Exit cost", "Outage protection"],
      ["Budget fit"],
      ["Recommendation"],
    ]);
    expect([m.reduced, m.loop]).toEqual([false, false]);
  });
  it("leaves out unchanged notes and their links", () => {
    const m = map(sample);
    expect(text(m.links)).toEqual(["e1>e7", "e1>e8", "e4>e8", "e10>e11", "e6>e10", "e7>e9", "e9>e11"].sort());
  });
  it("shows no map when no conclusion is affected", () => {
    expect(buildImpact(report([], ["f1", "f2"]))).toEqual({ kind: "none" });
    expect(buildImpact(report(["a>b"]))).toEqual({ kind: "none" });
  });
  it("works without a recommendation", () => expect(ids(map(report(["f1>a", "a>b"])).columns)).toEqual([["f1"], ["a"], ["b"]]));
  it("keeps the last column for recommendations", () =>
    expect(ids(map(report(["f1>a", "a>b", "b>c", "f1>r1"])).columns)).toEqual([["f1"], ["a"], ["b"], ["c"], ["r1"]]));
  it("starts paths at stale notes, even when one builds on another", () => {
    const m = map(report(["f1>f2", "f2>a"]));
    expect(ids(m.columns)).toEqual([["f1", "f2"], ["a"]]);
    expect(text(m.links)).toEqual(["f2>a"]);
  });
  it("breaks circles, says so, and keeps every note", () => {
    const m = map(report(["f1>a", "a>b", "b>c", "c>a", "c>r1"]));
    expect(m.loop).toBe(true);
    expect(text(m.links)).toEqual(["a>b", "b>c", "c>r1", "f1>a"]);
    expect(ids(m.columns)).toEqual([["f1"], ["a"], ["b"], ["c"], ["r1"]]);
  });
});

describe("large results", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => `f1>a${i}`);
  it("draws everything up to the limit", () => {
    const m = map(report(many(MAX_NOTES - 1)));
    expect([m.columns.flat().length, m.reduced]).toEqual([MAX_NOTES, false]);
  });
  it("shows only the paths to recommendations above the limit", () => {
    const m = map(report([...many(40), "a3>r1", "f2>r1"]));
    expect(ids(m.columns)).toEqual([["f1", "f2"], ["a3"], ["r1"]]);
    expect([m.reduced, m.affected]).toEqual([true, 43]);
  });
  it("points to the list when there is no recommendation, or its paths are too many", () => {
    expect(buildImpact(report(many(40)))).toEqual({ kind: "too_many", affected: 41 });
    expect(buildImpact(report([...many(40), ...many(40).map((l) => `${l.slice(3)}>r1`)]))).toEqual({ kind: "too_many", affected: 42 });
  });
  it("does not draw few notes with a tangle of links", () => {
    const dense = [1, 2, 3, 4, 5].flatMap((f) => [1, 2, 3, 4, 5].map((a) => `f${f}>a${a}`));
    expect(buildImpact(report(dense)).kind).toBe("too_many");
  });
  it("handles thousands of notes in a chain", () => {
    const chain = Array.from({ length: 5000 }, (_, i) => ({ from: `n${i}`, to: `n${i + 1}` }));
    const findings = Array.from({ length: 5001 }, (_, i) => ({ id: `n${i}`, type: "analysis", status: i ? "at_risk" : "changed" }) as Finding);
    findings.at(-1)!.type = "strategy";
    expect(buildImpact({ ...sample, findings, links: chain }).kind).toBe("too_many");
  });
});

describe("following a path", () => {
  const links = map(sample).links;
  it("covers everything before and after a note", () => {
    const p = pathThrough("e7", links);
    expect([...p.notes].sort()).toEqual(["e1", "e11", "e7", "e9"]);
    expect(text(p.links)).toEqual(["e1>e7", "e7>e9", "e9>e11"].sort());
  });
  it("does not include a side branch", () => expect(pathThrough("e8", links).notes).toEqual(new Set(["e8", "e1", "e4"])));
});

const longText = (r: Report): Report => ({
  ...r,
  findings: r.findings.map((f, i) => ({ ...f, label: i % 3 ? `A long title for note ${f.id} that needs two lines` : f.label, content: "A long conclusion. ".repeat(20) })),
});
const SHAPES: [string, Report][] = [
  ["long titles and texts", longText(report(["f1>a", "f2>a", "f2>b", "a>c", "b>r1", "c>r1", "f3>r2"]))],
  ["long texts in five columns", longText(report(["f1>a", "a>b", "b>c", "c>r1", "f2>r1"]))],
  ["the sample", sample],
  ["a link that skips columns", report(["f1>a", "a>b", "b>r1", "f1>r1", "f2>b", "f3>r1"])],
  ["crossing links", report(["f1>c", "f2>b", "f3>a", "a>r1", "b>r1", "c>r2"])],
  ["a circle", report(["f1>a", "a>b", "b>a", "b>r1"])],
  ["one fact with many conclusions", report(["f1>a", "f1>b", "f1>c", "f1>d", "f1>e", "e>r1"])],
];

describe.each(SHAPES)("drawing %s", (_, r) => {
  const { columns, links } = map(r);
  const overlap = (a: { y: number; h: number }, b: { y: number; h: number }) => a.y < b.y + b.h && b.y < a.y + a.h;

  it("keeps notes apart and inside the drawing, left to right", () => {
    const { boxes, height } = drawAcross(columns, links);
    for (const a of boxes) {
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.y + a.h).toBeLessThanOrEqual(height + 0.1);
      expect(a.x + a.w).toBeLessThanOrEqual(100.1);
      for (const b of boxes) if (a !== b && a.x === b.x) expect(overlap(a, b)).toBe(false);
    }
  });
  it("never runs a line behind a note it does not belong to", () => {
    const { boxes, lines } = drawAcross(columns, links);
    for (const { d } of lines) {
      // Lines cross a column only on a level stretch: "x y H x2".
      for (const m of d.matchAll(/([\d.]+) ([\d.]+)H/g)) {
        const [x, y] = [Number(m[1]), Number(m[2])];
        for (const b of boxes) if (Math.abs(b.x - x) < 0.1) expect(y < b.y || y > b.y + b.h).toBe(true);
      }
    }
  });
  it("stacks notes top to bottom, with every line going down", () => {
    const { boxes, lines, gutter } = drawDown(columns, links);
    boxes.slice(1).forEach((b, i) => expect(b.y).toBeGreaterThan(boxes[i]!.y + boxes[i]!.h));
    const y = new Map(boxes.map((b) => [b.note.id, b.y]));
    for (const { link } of lines) expect(y.get(link.to)!).toBeGreaterThan(y.get(link.from)!);
    expect(gutter).toBeLessThan(120);
  });
});

describe("text in the boxes", () => {
  const note = (label: string, content: string, type = "strategy") => ({ id: "n", status: "at_risk", type, label, content }) as Finding;
  const long = "Do not sign as drafted because of cost. ".repeat(5);

  it("shows a short recommendation in full under its label", () =>
    expect(recommendationText(note("Advice", "Sign it."))).toEqual({ title: "Advice", text: "Sign it." }));
  it("shows the label once when it replaces a long text", () => {
    expect(recommendationText(note("Do not sign", long))).toEqual({ title: "Recommendation", text: "Do not sign" });
    expect(recommendationText(note("Recommendation", long))).toEqual({ title: "", text: "Recommendation" });
  });
  it("shows the first words when there is no label", () => expect(recommendationText(note("", long)).text).toMatch(/^Do not sign.*…$/));
  it("keeps the heights of the sample", () => {
    const heights = (across: boolean) => sample.findings.filter((f) => f.status !== "fresh").map((f) => boxHeight(f, f.label, across, 4));
    expect(heights(true)).toEqual([78, 78, 78, 78, 78, 78, 78, 148]);
    expect(heights(false)).toEqual([78, 78, 78, 78, 78, 78, 78, 104]);
  });
  it("makes room for a second title line and for longer recommendations", () => {
    const analysis = note("Termination right cuts both ways", long, "analysis");
    expect(boxHeight(analysis, analysis.label, true, 4)).toBe(98);
    expect(boxHeight(note("", long), "", true, 4)).toBeGreaterThan(148);
    expect(boxHeight(note("", long), "", false)).toBeGreaterThan(104);
  });
});

it("straightens lines that can be straightened", () => {
  const m = map(report(["f1>b", "f2>a", "a>r1", "b>r2"], ["f1", "f2"]));
  const { boxes } = drawAcross(m.columns, m.links);
  const y = (id: string) => boxes.find((b) => b.note.id === id)!.y;
  expect(y("f1") < y("f2")).toBe(y("b") < y("a"));
});

describe("key difference", () => {
  const key = (a: string, b: string) => keyDifference(a, b);
  it("finds the value that changed", () => {
    expect(key("The fee is $4,000.", "The fee is $5,500.")).toEqual({ old: "$4,000", new: "$5,500", more: 0 });
    expect(key("Leave with 60 days notice.", "Leave with 90 days notice.")).toEqual({ old: "60 days", new: "90 days", more: 0 });
  });
  it("prefers a number and counts the other differences", () =>
    expect(key("The Client pays $5 now.", "The Buyer pays $9 now.")).toEqual({ old: "$5", new: "$9", more: 1 }));
  it("keeps neighbouring words together", () =>
    expect(key("Pay in thirty days.", "Pay in forty five days.")).toEqual({ old: "thirty", new: "forty five", more: 0 }));
  it("handles added and removed words", () => {
    expect(key("It may assign.", "It may not assign.")).toEqual({ old: "", new: "not", more: 0 });
    expect(key("It may not assign.", "It may assign.")).toEqual({ old: "not", new: "", more: 0 });
  });
  it("shortens long text", () => expect(key("The fee is five.", `The fee is ${"very ".repeat(20)}high.`).new.length).toBeLessThanOrEqual(32));
});
