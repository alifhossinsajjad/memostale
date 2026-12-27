import { useState, type ChangeEvent, type ReactNode } from "react";
import { checkBlackboard, parseBlackboard, type Blackboard, type NewDocument } from "../core/index.js";
import { matchDocuments, originalNames, readTextFile, sameName, SKIP, type Choices } from "./documents.js";
import type { Checked } from "./MemoStale.js";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface Props {
  sampleState: string;
  sampleDocument: string;
  onChecked: (result: Checked) => void;
}

export function Upload({ sampleState, sampleDocument, onChecked }: Props) {
  const [state, setState] = useState<{ name: string; board: Blackboard } | null>(null);
  const [files, setFiles] = useState<NewDocument[]>([]);
  const [choices, setChoices] = useState<Choices>({});
  const [stateError, setStateError] = useState("");
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [checkErrors, setCheckErrors] = useState<string[]>([]);

  const originals = state ? originalNames(state.board) : [];

  async function addState(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // lets the same file be chosen again after a fix
    if (!file) return;
    setCheckErrors([]);
    setChoices({});
    try {
      const text = await readTextFile(file, [".json"]);
      let board: Blackboard;
      try {
        board = parseBlackboard(text);
      } catch (err) {
        throw new Error(`"${file.name}" could not be used. ${message(err).replaceAll("`", "")}`);
      }
      if (board.entries.length === 0) throw new Error(`"${file.name}" has no notes in it.`);
      if (board.documents.length === 0) {
        throw new Error(`"${file.name}" does not include the original document, so there is nothing to compare with.`);
      }
      setState({ name: file.name, board });
      setStateError("");
    } catch (err) {
      setState(null);
      setStateError(message(err));
    }
  }

  async function addDocuments(e: ChangeEvent<HTMLInputElement>) {
    const picked = [...(e.target.files ?? [])];
    e.target.value = "";
    if (picked.length === 0) return;
    setCheckErrors([]);
    const added: NewDocument[] = [];
    const errors: string[] = [];
    for (const file of picked) {
      if ([...files, ...added].some((f) => f.name === file.name)) {
        errors.push(`"${file.name}" is already in the list. Remove it first to use another copy.`);
        continue;
      }
      try {
        added.push({ name: file.name, text: await readTextFile(file, [".md", ".txt"]) });
      } catch (err) {
        errors.push(message(err));
      }
    }
    setFiles([...files, ...added]);
    setFileErrors(errors);
  }

  function removeDocument(name: string) {
    setFiles(files.filter((f) => f.name !== name));
    setChoices(({ [name]: _, ...rest }) => rest);
    setCheckErrors([]);
    setFileErrors([]);
  }

  function check() {
    const errors: string[] = [];
    if (!state) errors.push("Add the state.json file with the AI’s notes.");
    if (files.length === 0) errors.push("Add at least one new document.");
    if (state && files.length > 0) {
      const m = matchDocuments(files, originals, choices);
      for (const f of m.undecided) errors.push(`Choose which original document "${f}" replaces.`);
      for (const c of m.conflicts) {
        errors.push(`${c.files.map((f) => `"${f}"`).join(" and ")} both replace "${c.original}". Keep only one of them.`);
      }
      if (errors.length === 0 && m.documents.length === 0) errors.push("Every new document is set to “Do not use this file”.");
      if (errors.length === 0) {
        try {
          onChecked({ report: checkBlackboard(state.board, m.documents), pairs: m.pairs, notProvided: m.notProvided });
        } catch (err) {
          errors.push(`These files could not be checked. ${message(err)}`);
        }
      }
    }
    setCheckErrors(errors);
  }

  return (
    <section aria-labelledby="own-files" className="mt-12">
      <h2 id="own-files" className="scroll-mt-6 font-serif text-3xl font-bold tracking-tight">
        Check your own files
      </h2>
      <p className="mt-1 text-soft">
        <strong className="font-semibold text-ink">Your files never leave this browser.</strong> The check runs on this
        page. Nothing is uploaded to a server or sent to an AI.
      </p>

      <div className="mt-4">
        <h3 className="font-semibold">No files? Download the sample files</h3>
        <p className="mt-1 text-sm text-soft">
          Add state.json in step 1 and contract-v2.md in step 2. When asked, choose service-agreement.md as the document
          it replaces, then press “Check my notes”.
        </p>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <Download name="state.json" text={sampleState} type="application/json" />
          {/* Named differently from the original on purpose, so visitors can try the matching step. */}
          <Download name="contract-v2.md" text={sampleDocument} type="text/markdown" />
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-line bg-white p-4 sm:p-5">
          <h3 className="font-semibold">1. The AI’s notes</h3>
          <p className="mt-1 text-sm text-soft">One state.json file saved by Blackboard MCP.</p>
          <Picker id="state-file" accept=".json,application/json" onChange={addState}>
            {state ? "Choose another state.json" : "Choose state.json"}
          </Picker>
          {state && (
            <p className="mt-3 text-sm [overflow-wrap:anywhere]">
              <span className="font-medium">{state.name}</span> has {state.board.entries.length}{" "}
              {state.board.entries.length === 1 ? "note" : "notes"} about {originals.join(", ")}.
            </p>
          )}
          <Errors items={stateError ? [stateError] : []} />
          <h4 className="mt-4 text-sm font-semibold">Where do I find this file?</h4>
          <p className="mt-1 text-sm text-soft">
            Blackboard MCP saves it in the project folder at{" "}
            <code className="rounded bg-page px-1 py-0.5 text-ink [overflow-wrap:anywhere]">.blackboard/&lt;id&gt;/state.json</code>. The
            .blackboard folder may be hidden. On a Mac, press Command + Shift + . (full stop) to show it. On Windows, turn
            on View &gt; Hidden items. If you did not set up the AI assistant yourself, ask the person who did.
          </p>
        </div>

        <div className="rounded-lg border border-line bg-white p-4 sm:p-5">
          <h3 className="font-semibold">2. The new documents</h3>
          <p className="mt-1 text-sm text-soft">
            One or more .md or .txt files. Files are matched by name. If a name is different, you choose which document it
            replaces.
          </p>
          <Picker id="document-files" accept=".md,.txt,text/markdown,text/plain" multiple onChange={addDocuments}>
            {files.length > 0 ? "Add more documents" : "Choose documents"}
          </Picker>
          <Errors items={fileErrors} />
          {files.length > 0 && (
            <ul className="mt-3 divide-y divide-line border-t border-line">
              {files.map((f, i) => {
                const match = sameName(f.name, originals);
                return (
                  <li key={f.name} className="py-3 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0 py-1 font-medium [overflow-wrap:anywhere]">{f.name}</p>
                      <button
                        type="button"
                        aria-label={`Remove ${f.name}`}
                        onClick={() => removeDocument(f.name)}
                        className="rounded px-2 py-1 font-medium text-action underline underline-offset-2 hover:text-ink"
                      >
                        Remove
                      </button>
                    </div>
                    {match && <p className="text-soft">Same name as the original, so it replaces {match}.</p>}
                    {state && !match && (
                      <div className="mt-1 rounded-md bg-risk-tint p-3">
                        <label htmlFor={`replaces-${i}`} className="[overflow-wrap:anywhere]">
                          No original document is called “{f.name}”. Which one does it replace?
                        </label>
                        <select
                          id={`replaces-${i}`}
                          value={choices[f.name] === undefined ? "ask" : choices[f.name] === SKIP ? "skip" : `use:${choices[f.name]}`}
                          onChange={(e) => {
                            const v = e.target.value;
                            setCheckErrors([]);
                            setChoices(({ [f.name]: _, ...rest }) =>
                              v === "ask" ? rest : { ...rest, [f.name]: v === "skip" ? SKIP : v.slice(4) },
                            );
                          }}
                          className="mt-2 block w-full rounded-md border border-soft bg-white px-2 py-2 text-base"
                        >
                          <option value="ask">Choose a document</option>
                          {originals.map((o) => (
                            <option key={o} value={`use:${o}`}>
                              {o}
                            </option>
                          ))}
                          <option value="skip">Do not use this file</option>
                        </select>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <Errors items={checkErrors} />
      <button type="button" onClick={check} className="mt-4 rounded-md bg-action px-5 py-2.5 font-semibold text-white hover:bg-ink">
        Check my notes
      </button>
    </section>
  );
}

/** Saves text already in the page as a file, without a request to a server. */
function Download({ name, text, type }: { name: string; text: string; type: string }) {
  function save() {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000); // some browsers read it after the click
  }
  return (
    <button type="button" onClick={save} className="rounded py-1 font-medium text-action underline underline-offset-2 hover:text-ink">
      Download {name}
    </button>
  );
}

function Picker(props: {
  id: string;
  accept: string;
  multiple?: boolean;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  children: ReactNode;
}) {
  return (
    <div className="relative mt-3">
      <input id={props.id} type="file" accept={props.accept} multiple={props.multiple} onChange={props.onChange} className="peer sr-only" />
      <label
        htmlFor={props.id}
        className="inline-block cursor-pointer rounded-md border border-action bg-white px-3.5 py-2 text-sm font-semibold text-action peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-action hover:bg-page"
      >
        {props.children}
      </label>
    </div>
  );
}

function Errors({ items }: { items: string[] }) {
  return (
    <div role="alert">
      {items.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-md bg-stale-tint px-3.5 py-2.5 text-sm font-medium text-stale [overflow-wrap:anywhere]">
          {items.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
