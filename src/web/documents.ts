import type { Blackboard, NewDocument } from "../core/index.js";
import { normalize } from "../core/text.js";

/** The user's choice for a file whose name matches no original: an original name, or SKIP. */
export const SKIP = "";
export type Choices = Record<string, string>;

export interface Pair {
  file: string;
  original: string;
}

export interface Matching {
  /** Ready for `checkBlackboard`: each file under the name of the original it replaces. */
  documents: NewDocument[];
  pairs: Pair[];
  /** Files that match no original and still need the user's choice. */
  undecided: string[];
  /** Originals that more than one file would replace. */
  conflicts: { original: string; files: string[] }[];
  /** Originals without a new version. */
  notProvided: string[];
}

/** Names of the original documents saved with the notes, each once. */
export function originalNames(board: Blackboard): string[] {
  const names = new Map<string, string>();
  for (const d of board.documents) if (!names.has(normalize(d.name))) names.set(normalize(d.name), d.name);
  return [...names.values()];
}

/** The original with the same name as this file, if there is one. */
export function sameName(file: string, originals: string[]): string | undefined {
  return originals.find((o) => normalize(o) === normalize(file));
}

/** Pair new files with originals by name, or by the user's choice. Never guesses. */
export function matchDocuments(files: NewDocument[], originals: string[], choices: Choices): Matching {
  const documents: NewDocument[] = [];
  const pairs: Pair[] = [];
  const undecided: string[] = [];
  for (const file of files) {
    const original = sameName(file.name, originals) ?? choices[file.name];
    if (original === SKIP) continue;
    if (original === undefined || !originals.includes(original)) {
      undecided.push(file.name);
      continue;
    }
    documents.push({ name: original, text: file.text });
    pairs.push({ file: file.name, original });
  }
  const filesFor = (original: string) => pairs.filter((p) => p.original === original).map((p) => p.file);
  return {
    documents,
    pairs,
    undecided,
    conflicts: originals.map((original) => ({ original, files: filesFor(original) })).filter((c) => c.files.length > 1),
    notProvided: originals.filter((o) => filesFor(o).length === 0),
  };
}

/** Read an uploaded file as text. Throws an Error with a readable message. */
export async function readTextFile(file: File, extensions: string[]): Promise<string> {
  if (!extensions.some((x) => file.name.toLowerCase().endsWith(x))) {
    throw new Error(`"${file.name}" is not a ${extensions.join(" or ")} file.`);
  }
  let text: string;
  try {
    // Strict decoding: a wrongly decoded quote mark would look like a changed sentence.
    text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    throw new Error(`"${file.name}" could not be read as plain text. Save it again with UTF-8 encoding and retry.`);
  }
  if (!text.trim()) throw new Error(`"${file.name}" is empty.`);
  return text;
}
