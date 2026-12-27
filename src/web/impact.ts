import type { Finding, Report } from "../core/index.js";
import { shortText } from "./review.js";

/** More than this cannot be drawn clearly, so the page points to the list instead. */
export const MAX_NOTES = 12;
export const MAX_LINKS = 20;
/** More columns than this do not fit side by side, so the map runs top to bottom. */
export const MAX_COLUMNS = 5;

export interface Link {
  from: string;
  to: string;
}

export type Impact =
  | { kind: "none" }
  | { kind: "too_many"; affected: number }
  | {
      kind: "map";
      /** Notes left to right: changed and missing first, recommendations last. */
      columns: Finding[][];
      links: Link[];
      affected: number;
      /** True when only the paths to recommendations are shown. */
      reduced: boolean;
      /** True when a link was left out because the notes refer to each other in a circle. */
      loop: boolean;
    };

const isStale = (f: Finding) => f.status === "changed" || f.status === "missing";
export const isRecommendation = (f: Finding) => f.status === "at_risk" && f.type === "strategy";

/** Everything reachable from `start`, including `start`. */
function reach(start: string[], links: Link[], direction: "forward" | "back"): Set<string> {
  const next = new Map<string, string[]>();
  for (const l of links) {
    const [a, b] = direction === "forward" ? [l.from, l.to] : [l.to, l.from];
    const list = next.get(a);
    if (list) list.push(b);
    else next.set(a, [b]);
  }
  const seen = new Set(start);
  const queue = [...seen];
  for (let i = 0; i < queue.length; i++) {
    for (const id of next.get(queue[i]!) ?? []) {
      if (!seen.has(id)) {
        seen.add(id);
        queue.push(id);
      }
    }
  }
  return seen;
}

/** Decide what the map shows, and in which column. */
export function buildImpact(report: Report): Impact {
  let notes = report.findings.filter((f) => isStale(f) || f.status === "at_risk");
  const affected = notes.length;
  if (!notes.some((f) => f.status === "at_risk")) return { kind: "none" };

  // A path starts at a changed or missing note, so links into those notes are not followed.
  const atRisk = new Set(notes.filter((f) => f.status === "at_risk").map((f) => f.id));
  const shown = new Set(notes.map((f) => f.id));
  let links = report.links.filter((l) => shown.has(l.from) && atRisk.has(l.to));

  const fits = () => notes.length <= MAX_NOTES && links.length <= MAX_LINKS;
  const reduced = !fits();
  if (reduced) {
    const keep = reach(notes.filter(isRecommendation).map((f) => f.id), links, "back");
    notes = notes.filter((f) => keep.has(f.id));
    links = links.filter((l) => keep.has(l.from) && keep.has(l.to));
    if (notes.length === 0 || !fits()) return { kind: "too_many", affected };
  }

  const all = links.length;
  links = withoutLoops(notes.filter(isStale).map((f) => f.id), links);
  return { kind: "map", columns: toColumns(notes, links), links, affected, reduced, loop: links.length < all };
}

/** Drop the links that close a circle. Every note stays reachable from a starting note. */
function withoutLoops(starts: string[], links: Link[]): Link[] {
  const state = new Map<string, "open" | "done">();
  const closing = new Set<Link>();
  const visit = (id: string) => {
    state.set(id, "open");
    for (const l of links) {
      if (l.from !== id) continue;
      if (state.get(l.to) === "open") closing.add(l);
      else if (!state.has(l.to)) visit(l.to);
    }
    state.set(id, "done");
  };
  for (const id of starts) if (!state.has(id)) visit(id);
  return links.filter((l) => !closing.has(l));
}

function toColumns(notes: Finding[], links: Link[]): Finding[][] {
  // Longest path from a starting note, so every link points to a later column.
  const column = new Map(notes.map((f) => [f.id, 0]));
  for (let moved = true; moved; ) {
    moved = false;
    for (const { from, to } of links) {
      if (column.get(to)! <= column.get(from)!) {
        column.set(to, column.get(from)! + 1);
        moved = true;
      }
    }
  }
  // Recommendations that end a path get the last column to themselves.
  const ends = notes.filter((f) => isRecommendation(f) && !links.some((l) => l.from === f.id));
  const rest = notes.filter((f) => !ends.includes(f));
  const last = Math.max(...rest.map((f) => column.get(f.id)!)) + 1;
  for (const f of ends) column.set(f.id, last);

  const columns: Finding[][] = [];
  for (const f of notes) (columns[column.get(f.id)!] ??= []).push(f);
  return columns;
}

/** The notes and links on every path that runs through one note. */
export function pathThrough(id: string, links: Link[]): { notes: Set<string>; links: Set<Link> } {
  const before = reach([id], links, "back");
  const after = reach([id], links, "forward");
  return {
    notes: new Set([...before, ...after]),
    links: new Set(links.filter((l) => before.has(l.to) || after.has(l.from))),
  };
}

export interface Box {
  note: Finding;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Drawing {
  boxes: Box[];
  lines: { link: Link; d: string }[];
  height: number;
}

const TITLE_LINE = 20;
/** Titles up to this length fit on one line beside the status. */
const ONE_LINE_TITLE = 17;
/** Recommendations up to this length are set in the largest type. */
const LARGE_TEXT = 36;

/** What a recommendation box says: a small title and the large text, never the same words twice. */
export function recommendationText(note: Finding): { title: string; text: string } {
  const text = shortText(note);
  const label = typeof note.label === "string" ? note.label.trim() : "";
  const title = label && text === note.content.trim() ? label : "Recommendation";
  return { title: title === text ? "" : title, text };
}

/** How many lines the large text may use, and whether it needs the smaller size. */
export function recommendationLines(text: string, across: boolean, narrow = false): { lines: number; small: boolean } {
  if (text.length <= LARGE_TEXT) return { lines: across ? 3 : 2, small: false };
  return { lines: Math.ceil(text.length / (narrow ? 10 : across ? 14 : 20)) + (across ? 0 : 1), small: true };
}

/** In a full-width map the boxes are too narrow for the status beside the title, so it goes above. */
export const statusAbove = (columns: number) => columns >= MAX_COLUMNS;

/** Box height in pixels, from the text it has to hold. `name` is the title of an ordinary note. */
export function boxHeight(note: Finding, name: string, across: boolean, columns = 1): number {
  const narrow = across && statusAbove(columns);
  const above = narrow ? TITLE_LINE : 0;
  const second = (title: string) => (title.length > ONE_LINE_TITLE ? TITLE_LINE : 0);
  if (isRecommendation(note)) {
    const { title, text } = recommendationText(note);
    const { lines, small } = recommendationLines(text, across, narrow);
    return (small ? 48 + 24 * lines : across ? 148 : 104) + second(title) + above;
  }
  const titleOnly = note.status === "at_risk" && name === note.content;
  return 78 + (titleOnly ? 0 : second(name)) + above;
}

const GAP = 18;
const COLUMN_GAP = 5;
const round = (n: number) => Math.round(n * 100) / 100;
const mean = (ns: number[]) => ns.reduce((a, b) => a + b, 0) / ns.length;

/** A note, or a free passage that keeps a long line from running behind a note. */
interface Cell {
  key: string;
  h: number;
  y: number;
  before: Cell[];
  after: Cell[];
}

type Names = Map<string, string>;
const nameOf = (names: Names, note: Finding) => names.get(note.id) ?? note.label;

/** Left-to-right drawing. x and w are percentages of the width, y and h are pixels. */
export function drawAcross(columns: Finding[][], links: Link[], names: Names = new Map()): Drawing {
  const columnOf = new Map(columns.flatMap((notes, c) => notes.map((f) => [f.id, c] as const)));
  let grid: Cell[][] = columns.map((notes) =>
    notes.map((f) => ({ key: f.id, h: boxHeight(f, nameOf(names, f), true, columns.length), y: 0, before: [], after: [] })),
  );
  const cells = new Map(grid.flat().map((c) => [c.key, c]));

  // Break each link into steps between neighbouring columns.
  const routes = links.map((link) => {
    const route = [cells.get(link.from)!];
    const step = (to: Cell) => {
      const from = route.at(-1)!;
      if (!from.after.includes(to)) {
        from.after.push(to);
        to.before.push(from);
      }
      route.push(to);
    };
    for (let c = columnOf.get(link.from)! + 1; c < columnOf.get(link.to)!; c++) {
      const key = JSON.stringify([link.from, c]); // one source shares one passage per column
      let passage = cells.get(key);
      if (!passage) {
        passage = { key, h: 4, y: 0, before: [], after: [] };
        cells.set(key, passage);
        grid[c]!.push(passage);
      }
      step(passage);
    }
    step(cells.get(link.to)!);
    return { link, route };
  });

  grid = untangle(grid);
  const stack = (column: Cell[]) => column.reduce((sum, c) => sum + c.h, 0) + GAP * (column.length - 1);
  const height = Math.max(...grid.map(stack));
  for (const column of grid) {
    // Aim for the middle of the notes it builds on, then push apart where notes would overlap.
    let top = 0;
    let free = (height - stack(column)) / 2;
    for (const c of column) {
      const aim = c.before.length ? mean(c.before.map((b) => b.y + b.h / 2)) - c.h / 2 : free;
      c.y = Math.max(aim, top);
      top = c.y + c.h + GAP;
      free += c.h + GAP;
    }
    let bottom = height;
    for (const c of column.toReversed()) {
      c.y = round(Math.min(c.y, bottom - c.h));
      bottom = c.y - GAP;
    }
  }

  const w = round((100 - COLUMN_GAP * (columns.length - 1)) / columns.length);
  const x = (c: number) => round(c * (w + COLUMN_GAP));
  const middle = (c: Cell) => round(c.y + c.h / 2);
  return {
    height,
    boxes: columns.flatMap((notes, c) => notes.map((note) => ({ note, x: x(c), w, y: cells.get(note.id)!.y, h: cells.get(note.id)!.h }))),
    lines: routes.map(({ link, route }) => {
      let c = columnOf.get(link.from)!;
      let d = `M${round(x(c) + w)} ${middle(route[0]!)}`;
      for (let i = 1; i < route.length; i++) {
        const [y1, y2] = [middle(route[i - 1]!), middle(route[i]!)];
        const [x1, x2] = [round(x(c) + w), x(++c)];
        const bend = round((x1 + x2) / 2);
        d += `C${bend} ${y1} ${bend} ${y2} ${x2} ${y2}`;
        if (i < route.length - 1) d += `H${round(x2 + w)}`;
      }
      return { link, d };
    }),
  };
}

/** Reorder each column to lower the number of crossing lines. Keeps the best order found. */
function untangle(grid: Cell[][]): Cell[][] {
  let best = grid;
  let fewest = crossings(grid);
  let current = grid;
  for (let round = 0; round < 6 && fewest > 0; round++) {
    const side = round % 2 === 0 ? "before" : "after";
    const place = new Map(current.flatMap((column) => column.map((c, i) => [c, i] as const)));
    const next = current.map((column) => [...column]);
    for (const column of side === "before" ? next : next.toReversed()) {
      const weight = new Map(column.map((c, i) => [c, c[side].length ? mean(c[side].map((o) => place.get(o)!)) : i]));
      column.sort((a, b) => weight.get(a)! - weight.get(b)!);
      column.forEach((c, i) => place.set(c, i));
    }
    current = next;
    const count = crossings(current);
    if (count < fewest) [best, fewest] = [current, count];
  }
  return best;
}

function crossings(grid: Cell[][]): number {
  let count = 0;
  grid.slice(0, -1).forEach((column, c) => {
    const place = new Map(grid[c + 1]!.map((cell, i) => [cell, i]));
    const steps = column.flatMap((cell, i) => cell.after.map((to) => [i, place.get(to)!] as const));
    for (const [a, b] of steps) for (const [p, q] of steps) if (a < p && b > q) count++;
  });
  return count;
}

const ROW_GAP = 16;
const LANE = 9;
const CORNER = 5;

/** Top-to-bottom drawing: one note per row, lines in a gutter on the left. All pixels. */
export function drawDown(columns: Finding[][], links: Link[], names: Names = new Map()): Drawing & { gutter: number } {
  let y = 0;
  const rows = columns.flat().map((note) => {
    const h = boxHeight(note, nameOf(names, note), false);
    const row = { note, y, h };
    y += h + ROW_GAP;
    return row;
  });
  const row = new Map(rows.map((r) => [r.note.id, r]));
  // Lines leave from the lower part of a note and arrive at the upper part, so they never meet there.
  const leave = (id: string) => round(row.get(id)!.y + row.get(id)!.h * 0.68);
  const arrive = (id: string) => round(row.get(id)!.y + row.get(id)!.h * 0.32);

  // All lines into one note share a lane. Lanes that overlap in height sit side by side.
  const spans = rows
    .map((r) => ({ to: r.note.id, sources: links.filter((l) => l.to === r.note.id).map((l) => leave(l.from)) }))
    .filter((s) => s.sources.length > 0)
    .map((s) => ({ to: s.to, top: Math.min(...s.sources), bottom: arrive(s.to) }))
    .sort((a, b) => a.bottom - a.top - (b.bottom - b.top));
  const lanes: (typeof spans)[] = [];
  const laneOf = new Map<string, number>();
  for (const s of spans) {
    let i = lanes.findIndex((lane) => lane.every((o) => s.bottom < o.top || s.top > o.bottom));
    if (i === -1) i = lanes.push([]) - 1;
    lanes[i]!.push(s);
    laneOf.set(s.to, i);
  }

  const gutter = lanes.length * LANE + 8;
  return {
    gutter,
    height: y - ROW_GAP,
    boxes: rows.map((r) => ({ ...r, x: gutter, w: 0 })),
    lines: links.map((link) => {
      const lane = gutter - 10 - laneOf.get(link.to)! * LANE;
      const [y1, y2] = [leave(link.from), arrive(link.to)];
      return {
        link,
        d: `M${gutter} ${y1}H${lane + CORNER}Q${lane} ${y1} ${lane} ${y1 + CORNER}V${y2 - CORNER}Q${lane} ${y2} ${lane + CORNER} ${y2}H${gutter}`,
      };
    }),
  };
}
