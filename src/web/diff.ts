import { normalize } from "../core/text.js";

export interface Part {
  text: string;
  changed: boolean;
}

/** Words (including "$4,000" and "99.9%"), spaces, and single punctuation marks. */
const TOKEN = /\s+|[\p{L}\p{N}$€£%]+(?:[.,'’-][\p{L}\p{N}%]+)*|[^\s]/gu;

const isSpace = (s: string) => /^\s+$/.test(s);

/** Line up two sentences: their tokens, and the index pairs of the tokens they share. */
function align(before: string, after: string): { a: string[]; b: string[]; shared: [number, number][] } {
  const a = before.match(TOKEN) ?? [];
  const b = after.match(TOKEN) ?? [];
  const x = a.map((t) => normalize(t));
  const y = b.map((t) => normalize(t));

  // Longest common subsequence: length[i][j] covers a[i..] and b[j..].
  const length = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      length[i]![j] = x[i] === y[j] ? length[i + 1]![j + 1]! + 1 : Math.max(length[i + 1]![j]!, length[i]![j + 1]!);
    }
  }

  const shared: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (x[i] === y[j]) {
      shared.push([i++, j++]);
    } else if (length[i + 1]![j]! >= length[i]![j + 1]!) i++;
    else j++;
  }
  return { a, b, shared };
}

/** Mark the words that differ between two versions of a sentence. For display only. */
export function wordDiff(before: string, after: string): { before: Part[]; after: Part[] } {
  const { a, b, shared } = align(before, after);
  return { before: toParts(a, new Set(shared.map(([i]) => i))), after: toParts(b, new Set(shared.map(([, j]) => j))) };
}

const UNIT = /^(?:minute|hour|day|week|month|year|percent)s?$/i;

const shorten = (s: string) => (s.length > 32 ? `${s.slice(0, 31).trimEnd()}…` : s);

/** The most telling difference, such as $4,000 and $5,500. An empty side means words were only added or removed. */
export function keyDifference(before: string, after: string): { old: string; new: string; more: number } {
  const { a, b, shared } = align(before, after);
  const found: { old: string; new: string }[] = [];
  let [i, j] = [0, 0];
  // Differences separated only by a space belong together, so shared spaces do not end one.
  for (const [p, q] of [...shared.filter(([p]) => !isSpace(a[p]!)), [a.length, b.length] as const]) {
    const difference = { old: a.slice(i, p).join("").trim(), new: b.slice(j, q).join("").trim() };
    // "60 days" says more than "60".
    const unit = /\d$/.test(difference.old) && /\d$/.test(difference.new) && UNIT.test(a[p] ?? "") ? ` ${a[p]}` : "";
    difference.old += unit;
    difference.new += unit;
    if (difference.old || difference.new) found.push(difference);
    [i, j] = [p + 1, q + 1];
  }
  const hasNumber = (s: string) => /\d/.test(s);
  const key = found.find((d) => hasNumber(d.old) && hasNumber(d.new)) ?? found[0] ?? { old: "", new: "" };
  return { old: shorten(key.old), new: shorten(key.new), more: Math.max(found.length - 1, 0) };
}

function toParts(tokens: string[], kept: Set<number>): Part[] {
  const parts: Part[] = [];
  tokens.forEach((text, i) => {
    // A space is highlighted only when it sits between two highlighted words.
    const changed = isSpace(text)
      ? i > 0 && i < tokens.length - 1 && !kept.has(i - 1) && !kept.has(i + 1)
      : !kept.has(i);
    const last = parts.at(-1);
    if (last && last.changed === changed) last.text += text;
    else parts.push({ text, changed });
  });
  return parts;
}
