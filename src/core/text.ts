/** Make text comparable: ignore case, spacing, and curly vs straight quotes. */
export function normalize(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Split a document into sentences. Lines wrapped inside a paragraph are joined first. */
export function sentences(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/^\s*#{1,6}\s.*$/gm, "\n$&\n\n") // a Markdown heading is its own sentence
    .split(/\n\s*\n|\n(?=\s*(?:#{1,6}\s|[-*•]\s|\d+(?:\.\d+)*[.)]?\s|\|))/)
    .flatMap((block) => block.replace(/\s+/g, " ").split(/(?<=[.;?!])(?<!^\s*#{0,6}\s*\d+(?:\.\d+)*\.)\s+(?=["'(]?[A-Z])/))
    .map((s) => s.trim())
    .filter(Boolean);
}

/** True if `quote` occurs in `text` as whole words, so "$50" does not match "$50.75". */
export function hasQuote(text: string, quote: string): boolean {
  const t = normalize(text);
  const q = normalize(quote);
  if (!q) return false;
  const isWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
  for (let i = t.indexOf(q); i !== -1; i = t.indexOf(q, i + 1)) {
    const end = i + q.length;
    const startOk = !(isWord(t[i - 1]) && isWord(q[0]));
    const endOk = !(isWord(t[end]) && isWord(q[q.length - 1])) && !/^[.,]\d/.test(t.slice(end));
    if (startOk && endOk) return true;
  }
  return false;
}

function words(s: string): string[] {
  return normalize(s).match(/[\p{L}\p{N}$%.,]*[\p{L}\p{N}%]/gu) ?? [];
}

/** Word overlap from 0 to 1 (Dice coefficient on word counts). */
export function similarity(a: string, b: string): number {
  const x = words(a);
  const y = words(b);
  if (!x.length || !y.length) return 0;
  const left = new Map<string, number>();
  for (const w of x) left.set(w, (left.get(w) ?? 0) + 1);
  let shared = 0;
  for (const w of y) {
    const n = left.get(w) ?? 0;
    if (n > 0) {
      shared++;
      left.set(w, n - 1);
    }
  }
  return (2 * shared) / (x.length + y.length);
}

export function closest(target: string, options: string[]): { text: string; score: number } {
  let best = { text: "", score: 0 };
  for (const text of options) {
    const score = similarity(target, text);
    if (score > best.score) best = { text, score };
  }
  return best;
}
