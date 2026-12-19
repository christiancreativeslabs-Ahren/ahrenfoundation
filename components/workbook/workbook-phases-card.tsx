import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock3, Layers } from "lucide-react";
import type { WorkbookPhaseSummary } from "@/lib/workbook";

const STATUS_LABEL: Record<WorkbookPhaseSummary["status"], string> = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed",
};

const STATUS_STYLE: Record<WorkbookPhaseSummary["status"], string> = {
  not_started: "bg-white/5 text-slate-300",
  in_progress: "bg-[#00c9ff]/10 text-[#00c9ff]",
  completed: "bg-[#00ff9d]/10 text-[#00ff9d]",
};

/**
 * Shows every Workbook phase side by side, with progress and a start /
 * continue button for each, so members can pick up any phase.
 *
 * Usage (server component):
 *   const phases = summarizeWorkbookPhases(workbook);
 *   <WorkbookPhasesCard phases={phases} />
 */
export function WorkbookPhasesCard({
  phases,
  heading = "Your Workbook phases",
}: {
  phases: WorkbookPhaseSummary[];
  heading?: string;
}) {
  if (!phases.length) return null;

  return (
    <section className="rounded-[28px] border border-white/10 bg-white/[0.03] p-6">
      <div className="flex items-center gap-3">
        <Layers size={18} className="text-[#00ff9d]" />
        <h2 className="text-xl font-bold text-white">{heading}</h2>
      </div>
      <p className="mt-2 text-sm text-slate-300">
        Work through any phase you like. You can start a new phase without
        finishing the one before it.
      </p>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {phases.map((phase) => {
          const percent = phase.totalModules
            ? Math.round((phase.completedModules / phase.totalModules) * 100)
            : 0;

          return (
            <div
              key={phase.phaseNumber}
              className="flex min-w-0 flex-col rounded-2xl border border-white/10 bg-[#0d1538] p-5"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#00c9ff]">
                  Phase {phase.phaseNumber}
                </span>
                <span
                  className={`rounded-full px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.18em] ${STATUS_STYLE[phase.status]}`}
                >
                  {STATUS_LABEL[phase.status]}
                </span>
              </div>

              <h3 className="mt-3 text-lg font-bold leading-snug text-white">
                {phase.title}
              </h3>
              {phase.subtitle ? (
                <p className="mt-1 text-sm text-[#7dd3fc]">{phase.subtitle}</p>
              ) : null}

              <div className="mt-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>
                    {phase.completedModules} of {phase.totalModules} modules
                    completed
                  </span>
                  <span>{percent}%</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#00c9ff] to-[#00ff9d]"
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>

              <div className="mt-5 flex flex-1 flex-wrap items-end gap-2">
                {phase.primaryAction ? (
                  <Link
                    href={phase.primaryAction.href}
                    className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#00c9ff] to-[#00ff9d] px-4 py-2 text-sm font-bold text-[#080d2e]"
                  >
                    {phase.status === "completed" ? (
                      <CheckCircle2 size={14} />
                    ) : null}
                    {phase.primaryAction.label}
                    <ArrowRight size={14} />
                  </Link>
                ) : null}

                {phase.waitingMessage ? (
                  <p className="inline-flex items-center gap-2 text-sm text-slate-400">
                    <Clock3 size={14} />
                    {phase.waitingMessage}
                  </p>
                ) : null}

                {phase.introductionHref && phase.status !== "not_started" ? (
                  <Link
                    href={phase.introductionHref}
                    className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10"
                  >
                    Introduction
                  </Link>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
