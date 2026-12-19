import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { ArrowLeft, Sparkles } from "lucide-react";
import { auth } from "@/lib/auth/auth";
import { db } from "@/db";
import { programMembers } from "@/db/schema";
import { getWorkbookPhase } from "@/lib/workbook/content";
import {
  getActiveWorkbookProgram,
  getWorkbookStepNavigation,
  phaseStepKey,
  renderWorkbookPhasePageHtml,
} from "@/lib/workbook";
import { syncMemberWorkbookDeliveries } from "@/lib/workbook/service";
import { WorkbookStepNavigation } from "@/components/workbook/workbook-step-navigation";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

/**
 * A phase's introduction (shown before its first module) or closing
 * (shown after its last module is submitted).
 * URL: /dashboard/workbook/phase/2/introduction or /dashboard/workbook/phase/2/closing
 */
export default async function WorkbookPhasePage({
  params,
}: {
  params: Promise<{ phaseNumber: string; part: string }>;
}) {
  const { phaseNumber: rawPhaseNumber, part } = await params;
  const phaseNumber = Number(rawPhaseNumber);

  if (
    !Number.isInteger(phaseNumber) ||
    (part !== "introduction" && part !== "closing")
  ) {
    notFound();
  }

  const phase = getWorkbookPhase(phaseNumber);
  const page = part === "introduction" ? phase?.introduction : phase?.closing;

  if (!phase || !page) {
    notFound();
  }

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.email) {
    redirect("/hub/login");
  }

  const [member] = await db
    .select()
    .from(programMembers)
    .where(eq(programMembers.email, session.user.email))
    .limit(1);

  if (!member) {
    redirect("/dashboard");
  }

  const program = await getActiveWorkbookProgram();
  if (!program) {
    notFound();
  }

  await syncMemberWorkbookDeliveries(member.id);

  const navigation = await getWorkbookStepNavigation(
    program.id,
    phaseStepKey(phaseNumber, part),
    member.id,
  );

  // Introduction: open once the phase's first module can be opened.
  // Closing: open once the phase's last module is submitted.
  if (!navigation.current?.isAvailable) {
    notFound();
  }

  return (
    <main className="min-h-screen bg-[#080d2e] px-6 py-10 text-white">
      <div className="mx-auto max-w-4xl space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/dashboard/workbook"
            className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10"
          >
            <ArrowLeft size={14} />
            Back to Workbook
          </Link>
          <span className="rounded-full border border-[#00c9ff]/20 bg-[#00c9ff]/10 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#00c9ff]">
            Phase {phaseNumber}
          </span>
        </div>

        <section className="rounded-[32px] border border-[#00c9ff]/20 bg-gradient-to-br from-[#00c9ff]/[0.08] to-[#00ff9d]/[0.04] p-7">
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-[#00c9ff]">
            <Sparkles size={14} />
            {page.eyebrow ??
              `Phase ${phaseNumber} ${part === "introduction" ? "introduction" : "closing"}`}
          </p>
          <h1 className="mt-4 text-3xl font-black tracking-tight sm:text-4xl">
            {page.title}
          </h1>
          {page.subtitle ? (
            <p className="mt-3 max-w-3xl text-lg leading-8 text-[#7dd3fc]">
              {page.subtitle}
            </p>
          ) : null}
          <p className="mt-4 text-sm text-slate-300">{phase.title}</p>
        </section>

        <WorkbookStepNavigation
          previous={navigation.previous}
          next={navigation.next}
          canContinue
        />

        <Card className="border-white/10 bg-white/[0.03] text-white">
          <CardContent className="pt-6">
            <div
              className="prose prose-invert max-w-none min-w-0 break-words prose-p:leading-8 prose-p:text-slate-200 prose-headings:text-white prose-strong:text-white prose-li:text-slate-200"
              dangerouslySetInnerHTML={{
                __html: renderWorkbookPhasePageHtml(page),
              }}
            />
          </CardContent>
        </Card>

        <WorkbookStepNavigation
          previous={navigation.previous}
          next={navigation.next}
          canContinue
        />

        {!navigation.next ? (
          <div className="flex justify-center">
            <Link
              href="/dashboard/workbook"
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#00c9ff] to-[#00ff9d] px-5 py-3 text-sm font-bold text-[#080d2e]"
            >
              Back to your Workbook
            </Link>
          </div>
        ) : null}
      </div>
    </main>
  );
}
