import { useMemo, useState, type CSSProperties } from "react";
import type { Finding, Report } from "../core/index.js";
import { keyDifference } from "./diff.js";
import { buildImpact, drawAcross, drawDown, isRecommendation, MAX_COLUMNS, pathThrough, recommendationLines, recommendationText, statusAbove, type Drawing } from "./impact.js";
import { STATUS_TEXT } from "./review.js";

interface Props {
  report: Report;
  names: Map<string, string>;
  anchors: Map<string, string>;
}

/** Shows how changed and missing notes lead to conclusions. The list below holds the same facts in full. */
export function ImpactMap({ report, names, anchors }: Props) {
  const impact = useMemo(() => buildImpact(report), [report]);
  const drawings = useMemo(
    () => impact.kind === "map" && { across: drawAcross(impact.columns, impact.links, names), down: drawDown(impact.columns, impact.links, names) },
    [impact, names],
  );
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  if (impact.kind === "none") return null;
  if (impact.kind === "too_many" || !drawings) {
    const first = report.counts.changed > 0 ? "changed" : "missing";
    return (
      <p className="mx-4 mt-4 rounded-md bg-page px-4 py-3 sm:mx-6">
        {impact.affected} notes are affected, too many to draw clearly as a map.{" "}
        <a href={`#group-${first}`} className="font-medium text-action underline underline-offset-2 hover:text-ink">
          See all of them in the list
        </a>
        .
      </p>
    );
  }

  const { columns, links } = impact;
  const shown = columns.flat();
  const active = [hovered, focused, selected].find((id) => id !== null && shown.some((f) => f.id === id)) ?? null;
  const path = active === null ? null : pathThrough(active, links);
  const wide = columns.length <= MAX_COLUMNS;
  const endsWithRecommendation = columns.at(-1)!.every(isRecommendation);

  const lines = (drawing: Drawing) =>
    // Highlighted lines are drawn last, on top of the others.
    [...drawing.lines]
      .sort((a, b) => Number(path?.links.has(a.link)) - Number(path?.links.has(b.link)))
      .map(({ link, d }) => {
        const on = path?.links.has(link);
        return (
          <path
            key={JSON.stringify([link.from, link.to])}
            d={d}
            vectorEffect="non-scaling-stroke"
            className={on ? "stroke-ink" : path ? "stroke-line" : "stroke-[#8d98a8]"}
            strokeWidth={on ? 2.5 : 1.5}
          />
        );
      });

  const item = (note: Finding, across: boolean) => (
    <>
      <MapNote
        note={note}
        name={names.get(note.id)!}
        across={across}
        above={across && statusAbove(columns.length)}
        selected={selected === note.id}
        dimmed={path !== null && !path.notes.has(note.id)}
        onHover={(on) => setHovered(on ? note.id : null)}
        onFocus={(on) => setFocused(on ? note.id : null)}
        onSelect={() => setSelected(selected === note.id ? null : note.id)}
      />
      {selected === note.id && (
        <a
          href={`#${anchors.get(note.id)}`}
          onClick={() => document.getElementById(anchors.get(note.id)!)?.focus({ preventScroll: true })}
          className="absolute right-2 -bottom-3 z-10 rounded bg-action px-2.5 py-1 text-xs leading-4 font-semibold text-white hover:bg-ink"
        >
          Go to details<span className="sr-only"> of {names.get(note.id)}</span>
        </a>
      )}
    </>
  );

  return (
    <section
      aria-labelledby="impact-map"
      className="mt-3 px-4 sm:px-6"
      onKeyDown={(e) => {
        if (e.key === "Escape") setSelected(null);
      }}
    >
      <h3 id="impact-map" className="sr-only">
        Impact map
      </h3>

      {wide && (
        <div className="hidden lg:block">
          <div aria-hidden className="relative h-6 text-sm font-medium whitespace-nowrap text-soft">
            <span className="absolute left-0">What changed</span>
            <span className="absolute" style={{ left: `${drawings.across.boxes.find((b) => columns[1]!.includes(b.note))!.x}%` }}>
              {endsWithRecommendation && columns.length === 2 ? "Recommendation at risk" : "Conclusions built on it"}
            </span>
            {endsWithRecommendation && columns.length > 2 && (
              <span className="absolute" style={{ left: `${drawings.across.boxes.at(-1)!.x}%` }}>
                Recommendation at risk
              </span>
            )}
          </div>
          <div className="relative" style={{ height: drawings.across.height }}>
            <svg
              aria-hidden
              viewBox={`0 0 100 ${drawings.across.height}`}
              preserveAspectRatio="none"
              className="absolute inset-0 size-full fill-none"
            >
              {lines(drawings.across)}
            </svg>
            <ul>
              {drawings.across.boxes.map((b) => (
                <li key={b.note.id} className="absolute" style={{ left: `${b.x}%`, width: `${b.w}%`, top: b.y, height: b.h }}>
                  {item(b.note, true)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className={`relative max-w-2xl ${wide ? "lg:hidden" : ""}`} style={{ height: drawings.down.height }}>
        <svg aria-hidden width={drawings.down.gutter} height={drawings.down.height} className="absolute top-0 left-0 fill-none">
          {lines(drawings.down)}
        </svg>
        <ul>
          {drawings.down.boxes.map((b) => (
            <li key={b.note.id} className="absolute right-0" style={{ left: b.x, top: b.y, height: b.h }}>
              {item(b.note, false)}
            </li>
          ))}
        </ul>
      </div>

      <p className="mt-4 text-sm text-soft">
        Select a note to follow its path and go to its details.
        {impact.reduced &&
          ` Showing only the paths that lead to a recommendation: ${shown.length} of ${impact.affected} affected notes. The rest are in the list below.`}
        {impact.loop && " Some notes refer to each other in a circle. The list below shows every link."}
      </p>
    </section>
  );
}

function MapNote(props: {
  note: Finding;
  name: string;
  /** Left-to-right map, or top-to-bottom. */
  across: boolean;
  /** Status on its own line above the title. */
  above: boolean;
  selected: boolean;
  dimmed: boolean;
  onHover: (on: boolean) => void;
  onFocus: (on: boolean) => void;
  onSelect: () => void;
}) {
  const { note, name } = props;
  const recommendation = isRecommendation(note);
  const big = recommendation ? recommendationText(note) : null;
  const look = recommendation
    ? "bg-risk text-white"
    : note.status === "at_risk"
      ? "border border-risk/50 bg-white hover:border-risk"
      : "bg-stale-tint";
  return (
    <button
      type="button"
      aria-pressed={props.selected}
      onClick={props.onSelect}
      onPointerEnter={(e) => e.pointerType === "mouse" && props.onHover(true)}
      onPointerLeave={() => props.onHover(false)}
      onFocus={() => props.onFocus(true)}
      onBlur={() => props.onFocus(false)}
      className={`flex size-full cursor-pointer flex-col overflow-hidden rounded-md px-3 py-2 text-left ${look} ${
        props.selected ? "ring-2 ring-ink" : ""
      } ${props.dimmed ? "opacity-35" : ""}`}
    >
      <span className={`flex w-full shrink-0 text-sm ${props.above ? "flex-col-reverse" : "items-baseline justify-between gap-2"}`}>
        <span className="line-clamp-2 font-semibold [overflow-wrap:anywhere]">{big ? big.title : name}</span>
        <span
          className={`shrink-0 text-xs font-semibold ${props.above ? "leading-5" : ""} ${recommendation ? "text-white" : note.status === "at_risk" ? "text-risk" : "text-stale"}`}
        >
          {STATUS_TEXT[note.status].label}
        </span>
      </span>
      {big ? (
        <LargeText text={big.text} across={props.across} narrow={props.above} />
      ) : note.status === "changed" ? (
        <Difference note={note} narrow={props.above} />
      ) : note.status === "missing" ? (
        <span className="mt-1 font-serif text-xl font-bold text-stale">Removed</span>
      ) : (
        name !== note.content && (
          <span className="mt-0.5 line-clamp-2 text-sm leading-snug text-soft [overflow-wrap:anywhere]">{note.content}</span>
        )
      )}
    </button>
  );
}

/** The recommendation itself. The type shrinks when needed so that its longest word fits on one line. */
function LargeText({ text, across, narrow }: { text: string; across: boolean; narrow: boolean }) {
  const { lines, small } = recommendationLines(text, across, narrow);
  const longest = Math.max(...text.split(/\s+/).map((word) => word.length));
  const size = small ? 1.125 : across ? 1.5 : 1.25;
  const style: CSSProperties = {
    fontSize: `clamp(0.875rem, ${Math.round(16000 / longest) / 100}cqw, ${size}rem)`,
    WebkitLineClamp: lines,
  };
  return (
    <span className={`block w-full [container-type:inline-size] ${across ? "mt-2" : "mt-1"}`}>
      <span
        style={style}
        className={`line-clamp-[1] font-serif font-bold [overflow-wrap:anywhere] ${small ? "leading-[1.3]" : across ? "leading-tight" : "leading-snug"}`}
      >
        {text}
      </span>
    </span>
  );
}

function Difference({ note, narrow }: { note: Finding; narrow: boolean }) {
  const d = keyDifference(note.before ?? "", note.after ?? "");
  const long = d.old.length + d.new.length > 18;
  return (
    <span className={`mt-1 line-clamp-2 font-serif font-bold [overflow-wrap:anywhere] ${long ? "text-sm leading-snug" : narrow ? "text-base leading-[1.15]" : "text-xl"}`}>
      {d.old && d.new ? (
        <>
          <span className="sr-only">from </span>
          <span className="text-stale line-through decoration-1">{d.old}</span>
          <span aria-hidden> → </span>
          <span className="sr-only"> to </span>
          {d.new}
        </>
      ) : d.new ? (
        `Added “${d.new}”`
      ) : d.old ? (
        `Deleted “${d.old}”`
      ) : (
        "Wording changed"
      )}
      {d.more > 0 && <span className="font-sans text-xs font-medium text-soft"> and {d.more} more</span>}
    </span>
  );
}
