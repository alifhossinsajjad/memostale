import { normalize } from "../core/text.js";

export interface Part {
  text: string;
  changed: boolean;
}

/** Words (including "$4,000" and "99.9%"), spaces, and single punctuation marks. */
const TOKEN = /\s+|[\p{L}\p{N}$€£%]+(?:[.,'’-][\p{L}\p{N}%]+)*|[^\s]/gu;

const isSpace = (s: string) => /^\s+$/.test(s);

/** Mark the words that differ between two versions of a sentence. For display only. */
export function wordDiff(before: string, after: string): { before: Part[]; after: Part[] } {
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

  const keepA = new Set<number>();
  const keepB = new Set<number>();
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (x[i] === y[j]) {
      keepA.add(i++);
      keepB.add(j++);
    } else if (length[i + 1]![j]! >= length[i]![j + 1]!) i++;
    else j++;
  }
  return { before: toParts(a, keepA), after: toParts(b, keepB) };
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
