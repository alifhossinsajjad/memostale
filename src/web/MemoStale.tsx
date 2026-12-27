"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { checkBlackboard, parseBlackboard, type Report } from "../core/index.js";
import type { Pair } from "./documents.js";
import { Results } from "./Results.js";
import { Upload } from "./Upload.js";

export interface Checked {
  report: Report;
  pairs: Pair[];
  notProvided: string[];
}

const REPO = "https://github.com/alifhossinsajjad/memostale";
const SAMPLE_NAME = "service-agreement.md";

export function MemoStale({ sampleState, sampleDocument }: { sampleState: string; sampleDocument: string }) {
  const sample = useMemo(
    () => checkBlackboard(parseBlackboard(sampleState), [{ name: SAMPLE_NAME, text: sampleDocument }]),
    [sampleState, sampleDocument],
  );
  const [own, setOwn] = useState<Checked | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(own);

  // Bring the reader to the new result, but leave the first page load alone.
  useEffect(() => {
    if (shown.current === own) return;
    shown.current = own;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView();
  }, [own]);

  return (
    <>
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6">
          <p className="font-serif text-lg font-bold tracking-tight sm:text-xl">MemoStale</p>
          <div className="flex items-center gap-3 text-sm sm:gap-5">
            <a href={REPO} className="py-2 font-medium text-action underline underline-offset-2 hover:text-ink">
              {/* On phones only "GitHub" is visible; screen readers still get the full name. */}
              <span className="max-sm:sr-only">View code on </span>GitHub
            </a>
            <a href="#own-files" className="rounded-md bg-action px-3.5 py-2 font-semibold text-white hover:bg-ink">
              Check your own files
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <div className="pt-6 pb-5 sm:pt-7">
          <h1 className="font-serif text-[2rem] leading-[1.1] font-bold tracking-tight text-balance sm:text-[2.625rem]">
            The contract changed, but the AI’s notes did not.
          </h1>
          <p className="mt-2.5 max-w-4xl text-soft">
            MemoStale compares the notes an AI assistant saved about a contract with the new version, and shows which
            notes, and which conclusions built on them, need another look.
          </p>
        </div>

        <Results
          key={own ? "own" : "sample"}
          headingRef={heading}
          report={own?.report ?? sample}
          own={own}
          onBackToSample={() => setOwn(null)}
        />
        <Upload sampleState={sampleState} sampleDocument={sampleDocument} onChecked={setOwn} />

        <section aria-labelledby="limits" className="mt-12 max-w-3xl">
          <h2 id="limits" className="font-serif text-2xl font-bold tracking-tight">
            What it does not do
          </h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-soft">
            <li>It compares wording, not meaning. A sentence reworded with the same meaning is still marked Changed.</li>
            <li>It does not notice when a new clause elsewhere affects an old note.</li>
            <li>At risk means “check this again”, not “this is wrong”.</li>
            <li>It reads English text in .md and .txt files, not Word or PDF.</li>
          </ul>
        </section>
      </main>

      <footer className="border-t border-line bg-white text-sm text-soft">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-x-6 gap-y-1 px-4 py-4 sm:px-6">
          <p>Built by MD Alif Mia</p>
          <a href={`${REPO}/blob/main/LICENSE`} className="text-action underline underline-offset-2 hover:text-ink">
            MIT licence
          </a>
        </div>
      </footer>
    </>
  );
}
