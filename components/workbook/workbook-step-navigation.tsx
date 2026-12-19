import Link from "next/link";
import { ArrowLeft, ArrowRight, Lock } from "lucide-react";
import type { WorkbookJourneyStep } from "@/lib/workbook";

function dateLabel(value: Date | string | null | undefined) {
  if (!value) return "soon";
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function nextHeading(step: WorkbookJourneyStep) {
  if (step.kind === "phase-introduction") return "Next phase";
  if (step.kind === "phase-closing") return "Finish this phase";
  return "Next module";
}

function previousHeading(step: WorkbookJourneyStep) {
  if (step.kind === "module") return "Previous module";
  return "Previous";
}

/**
 * Previous / next bar for the Workbook. Used on module pages and on phase
 * introduction / closing pages.
 *
 * `canContinue` controls the next button: on a module page it is true only
 * once the module's answers are submitted; on phase pages it is always true.
 */
export function WorkbookStepNavigation({
  previous,
  next,
  canContinue,
}: {
  previous: WorkbookJourneyStep | null;
  next: WorkbookJourneyStep | null;
  canContinue: boolean;
}) {
  if (!previous && !next) return null;

  const showPrevious = Boolean(previous?.isAvailable);
  const showNext = Boolean(next && canContinue);

  return (
    <nav
      aria-label="Workbook navigation"
      className="flex flex-col gap-3 rounded-[28px] border border-white/10 bg-white/[0.03] p-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0 sm:max-w-[48%]">
        {showPrevious && previous ? (
          <Link
            href={previous.href}
            className="group inline-flex w-full items-center gap-3 rounded-2xl border border-white/15 px-4 py-3 text-left hover:bg-white/10"
          >
            <ArrowLeft
              size={16}
              className="shrink-0 text-[#00c9ff] transition group-hover:-translate-x-0.5"
            />
            <span className="min-w-0">
              <span className="block text-[10px] font-extrabold uppercase tracking-[0.18em] text-slate-400">
                {previousHeading(previous)}
              </span>
              <span className="block truncate text-sm font-semibold text-white">
                {previous.eyebrow}: {previous.title}
              </span>
            </span>
          </Link>
        ) : null}
      </div>

      <div className="min-w-0 sm:ml-auto sm:max-w-[48%]">
        {showNext && next ? (
          next.isAvailable ? (
            <Link
              href={next.href}
              className="group inline-flex w-full items-center justify-end gap-3 rounded-2xl bg-gradient-to-r from-[#00c9ff] to-[#00ff9d] px-4 py-3 text-right text-[#080d2e]"
            >
              <span className="min-w-0">
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#080d2e]/70">
                  {nextHeading(next)}
                </span>
                <span className="block truncate text-sm font-bold">
                  {next.eyebrow}: {next.title}
                </span>
              </span>
              <ArrowRight
                size={16}
                className="shrink-0 transition group-hover:translate-x-0.5"
              />
            </Link>
          ) : (
            <div className="inline-flex w-full items-center justify-end gap-3 rounded-2xl border border-white/10 px-4 py-3 text-right text-slate-400">
              <span className="min-w-0">
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.18em]">
                  {nextHeading(next)}
                </span>
                <span className="block text-sm font-semibold">
                  {next.opensAt
                    ? `${next.eyebrow} opens ${dateLabel(next.opensAt)}`
                    : `${next.eyebrow} is not open yet`}
                </span>
              </span>
              <Lock size={16} className="shrink-0" />
            </div>
          )
        ) : next && !canContinue ? (
          <p className="text-sm text-slate-400 sm:text-right">
            Submit your answers to unlock the next{" "}
            {next.kind === "module" ? "module" : "step"}.
          </p>
        ) : null}
      </div>
    </nav>
  );
}
