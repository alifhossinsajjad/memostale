import { useMemo, useState, type Ref } from "react";
import type { Finding, Report, Status } from "../core/index.js";
import { wordDiff, type Part } from "./diff.js";
import { ImpactMap } from "./ImpactMap.js";
import type { Checked } from "./MemoStale.js";
import { dependsOn, noteNames, ORDER, reviewList, STATUS_TEXT, summarise } from "./review.js";

const COLOUR: Record<Status, { text: string; chip: string }> = {
  changed: { text: "text-stale", chip: "bg-stale-tint text-stale" },
  missing: { text: "text-stale", chip: "bg-stale-tint text-stale" },
  at_risk: { text: "text-risk", chip: "bg-risk-tint text-risk" },
  unverified: { text: "text-unknown", chip: "bg-unknown-tint text-unknown" },
  fresh: { text: "text-ok", chip: "bg-ok-tint text-ok" },
};

interface Props {
  report: Report;
  own: Checked | null;
  headingRef: Ref<HTMLHeadingElement>;
  onBackToSample: () => void;
}

export function Results({ report, own, headingRef, onBackToSample }: Props) {
  const names = useMemo(() => noteNames(report.findings), [report]);
  const anchors = new Map(report.findings.map((f, i) => [f.id, `note-${i + 1}`]));
  const summary = summarise(report);
  const groups = ORDER.map((status) => ({ status, notes: report.findings.filter((f) => f.status === status) }));

  return (
    <section aria-labelledby="result" className="rounded-lg border border-line bg-white">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-4 pt-4 sm:px-6">
        <div className="min-w-0">
          <h2 id="result" ref={headingRef} tabIndex={-1} className="scroll-mt-4 text-sm font-semibold text-soft outline-none">
            {own ? "Your result" : "Sample result: a fictional service agreement, version 1 notes checked against version 2"}
          </h2>
          <p className="mt-1 font-serif text-2xl leading-tight font-bold tracking-tight text-balance sm:text-[1.75rem]">
            {summary.headline}
          </p>
          {summary.recheck && <p className="mt-1 font-medium text-risk [overflow-wrap:anywhere]">{summary.recheck}</p>}
          {own && <OwnSummary own={own} />}
        </div>
        <div className="flex flex-wrap gap-2">
          {own && (
            <button type="button" onClick={onBackToSample} className={SECONDARY}>
              Back to sample
            </button>
          )}
          <CopyReviewList report={report} />
        </div>
      </div>

      <ImpactMap report={report} names={names} anchors={anchors} />

      <ul aria-label="Number of notes by status" className="mt-5 grid grid-cols-[auto_auto_auto] gap-y-2 max-[359px]:grid-cols-2 whitespace-nowrap border-y border-line bg-page px-2 py-3 sm:grid-cols-5 sm:px-4">
        {groups.map(({ status, notes }) => {
          const body = (
            <>
              <span className={`font-serif text-3xl font-bold tabular-nums ${COLOUR[status].text}`}>{notes.length}</span>{" "}
              <span className="text-sm font-medium">{STATUS_TEXT[status].label}</span>
            </>
          );
          return (
            <li key={status}>
              {notes.length > 0 ? (
                <a href={`#group-${status}`} className="block rounded px-2 py-0.5 hover:bg-white">
                  {body}
                </a>
              ) : (
                <span className="block px-2 py-0.5">{body}</span>
              )}
            </li>
          );
        })}
      </ul>

      {groups
        .filter((g) => g.notes.length > 0)
        .map(({ status, notes }) => (
          <section key={status} aria-labelledby={`group-${status}`} className="border-line not-first:border-t">
            <div className="px-4 pt-7 pb-1 sm:px-6">
              <h3 id={`group-${status}`} className="scroll-mt-4">
                <span className={`font-serif text-2xl font-bold ${COLOUR[status].text}`}>{STATUS_TEXT[status].label}</span>
                <span className="ml-3 text-sm text-soft">{STATUS_TEXT[status].meaning}</span>
              </h3>
            </div>
            <ul className="divide-y divide-line">
              {notes.map((f) => (
                <Note key={f.id} note={f} name={names.get(f.id)!} anchor={anchors.get(f.id)!}>
                  {status === "at_risk" && (
                    <DependsOn notes={dependsOn(report, f.id)} names={names} anchors={anchors} />
                  )}
                </Note>
              ))}
            </ul>
          </section>
        ))}
    </section>
  );
}

const SECONDARY =
  "rounded-md border border-line bg-white px-3.5 py-2 text-sm font-semibold text-action hover:border-action disabled:text-soft disabled:hover:border-line";

function OwnSummary({ own }: { own: Checked }) {
  return (
    <div className="text-sm text-soft [overflow-wrap:anywhere]">
      {own.report.task && <p>{String(own.report.task)}</p>}
      {own.pairs.map((p) => (
        <p key={p.original}>
          {p.file === p.original ? `Checked against the new ${p.file}.` : `Checked ${p.file} as the new version of ${p.original}.`}
        </p>
      ))}
      {own.notProvided.length > 0 && (
        <p>No new version was given for {own.notProvided.join(", ")}, so notes quoting it are Unverified.</p>
      )}
    </div>
  );
}

function Chip({ status }: { status: Status }) {
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${COLOUR[status].chip}`}>
      {STATUS_TEXT[status].label}
    </span>
  );
}

function Note({ note, name, anchor, children }: { note: Finding; name: string; anchor: string; children?: React.ReactNode }) {
  return (
    <li id={anchor} tabIndex={-1} className="scroll-mt-4 px-4 py-4 -outline-offset-2 target:bg-[#eef4fc] sm:px-6">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 [overflow-wrap:anywhere]">
        <h4 className="font-semibold">{name}</h4>
        {name !== note.content && <p className="text-soft">AI’s note: {note.content}</p>}
      </div>
      {note.status === "unverified" && <p className="mt-1 text-sm text-soft">{note.reason}</p>}
      {note.before && <Wording note={note} />}
      {children}
    </li>
  );
}

function Wording({ note }: { note: Finding }) {
  const diff = note.after ? wordDiff(note.before!, note.after) : null;
  return (
    <dl className="mt-2.5 grid gap-2.5 md:grid-cols-2">
      <div className="rounded-md bg-page px-3.5 py-2.5">
        <dt className="text-sm font-medium text-soft">Old wording</dt>
        <dd className="mt-0.5 font-serif text-[1.0625rem] leading-relaxed [overflow-wrap:anywhere]">
          {diff ? <Marked parts={diff.before} className="bg-stale-tint text-stale line-through" /> : note.before}
        </dd>
      </div>
      <div className="rounded-md bg-page px-3.5 py-2.5">
        <dt className="text-sm font-medium text-soft">New wording</dt>
        {diff ? (
          <dd className="mt-0.5 font-serif text-[1.0625rem] leading-relaxed [overflow-wrap:anywhere]">
            <Marked parts={diff.after} className="bg-ok-tint font-semibold text-ok underline underline-offset-3" />
          </dd>
        ) : (
          <dd className="mt-0.5 text-soft">Not found in the new document.</dd>
        )}
      </div>
    </dl>
  );
}

function Marked({ parts, className }: { parts: Part[]; className: string }) {
  return parts.map((p, i) =>
    p.changed ? (
      <mark key={i} className={`rounded-sm px-0.5 ${className}`}>
        {p.text}
      </mark>
    ) : (
      <span key={i}>{p.text}</span>
    ),
  );
}

function DependsOn({ notes, names, anchors }: { notes: Finding[]; names: Map<string, string>; anchors: Map<string, string> }) {
  return (
    <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1.5 text-sm">
      <p className="text-soft">Depends on:</p>
      <ul className="contents">
        {notes.map((d) => (
          <li key={d.id} className="flex items-baseline gap-1.5">
            <a
              href={`#${anchors.get(d.id)}`}
              // The browser scrolls; moving focus too lets keyboard users continue from the note.
              onClick={() => document.getElementById(anchors.get(d.id)!)?.focus({ preventScroll: true })}
              className="py-0.5 font-medium text-action underline underline-offset-2 [overflow-wrap:anywhere] hover:text-ink"
            >
              {names.get(d.id)}
            </a>
            <Chip status={d.status} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function CopyReviewList({ report }: { report: Report }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const { changed, missing, at_risk } = report.counts;
  const empty = changed + missing + at_risk === 0;

  async function copy() {
    try {
      await navigator.clipboard.writeText(reviewList(report));
      setState("copied");
      setTimeout(() => setState((s) => (s === "copied" ? "idle" : s)), 3000);
    } catch {
      setState("failed");
    }
  }

  return (
    <div>
      <button type="button" onClick={copy} disabled={empty} className={SECONDARY}>
        {empty ? "Nothing to review" : state === "copied" ? "Copied" : "Copy review list"}
      </button>
      <span role="status" className="sr-only">
        {state === "copied" ? "Review list copied." : ""}
      </span>
      {state === "failed" && (
        <label className="mt-2 block text-sm">
          Your browser blocked copying. Select this text and copy it:
          <textarea
            readOnly
            autoFocus
            onFocus={(e) => e.target.select()}
            value={reviewList(report)}
            rows={6}
            className="mt-1 block w-full rounded border border-line p-2"
          />
        </label>
      )}
    </div>
  );
}
