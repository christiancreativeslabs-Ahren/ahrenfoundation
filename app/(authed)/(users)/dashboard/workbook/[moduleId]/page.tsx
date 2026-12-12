import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import {
  BookOpen,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Lock,
} from "lucide-react";
import type { ReactNode } from "react";
import { auth } from "@/lib/auth/auth";
import { db } from "@/db";
import { programMembers } from "@/db/schema";
import { submitWorkbookModuleAnswers } from "@/actions/workbook";
import { AHREN_WORKBOOK_PROGRAM } from "@/lib/workbook/content";
import {
  getWorkbookModuleNavigation,
  getWorkbookModulePageData,
  renderWorkbookModuleHtml,
  type WorkbookModuleNavItem,
} from "@/lib/workbook";
import { recordEngagementEvent } from "@/lib/workbook/service";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { HiddenInput, Textarea } from "@/components/ui/input-fields";

export const dynamic = "force-dynamic";

const initialActionState = { ok: false, message: "" };

function Alert({
  type,
  children,
}: {
  type: "success" | "error";
  children: ReactNode;
}) {
  const styles =
    type === "success"
      ? "border-[#00ff9d]/20 bg-[#00ff9d]/10 text-[#d9fff0]"
      : "border-rose-300/20 bg-rose-500/10 text-rose-100";

  return (
    <div className={`rounded-2xl border px-4 py-3 text-sm ${styles}`}>
      {children}
    </div>
  );
}

function dateLabel(value: Date | string | null | undefined) {
  if (!value) return "Not scheduled";
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function ModuleNavigation({
  previous,
  next,
  isCompleted,
}: {
  previous: WorkbookModuleNavItem | null;
  next: WorkbookModuleNavItem | null;
  isCompleted: boolean;
}) {
  if (!previous && !next) return null;

  const showPrevious = Boolean(previous?.isAvailable);
  // The next button only appears once this module's questions are submitted.
  const showNext = Boolean(next && isCompleted);

  return (
    <nav
      aria-label="Module navigation"
      className="flex flex-col gap-3 rounded-[28px] border border-white/10 bg-white/[0.03] p-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="sm:max-w-[48%]">
        {showPrevious && previous ? (
          <Link
            href={`/dashboard/workbook/${previous.id}`}
            className="group inline-flex w-full items-center gap-3 rounded-2xl border border-white/15 px-4 py-3 text-left hover:bg-white/10"
          >
            <ArrowLeft
              size={16}
              className="shrink-0 text-[#00c9ff] transition group-hover:-translate-x-0.5"
            />
            <span className="min-w-0">
              <span className="block text-[10px] font-extrabold uppercase tracking-[0.18em] text-slate-400">
                Previous module
              </span>
              <span className="block truncate text-sm font-semibold text-white">
                Module {previous.moduleNumber}: {previous.title}
              </span>
            </span>
          </Link>
        ) : null}
      </div>

      <div className="sm:ml-auto sm:max-w-[48%]">
        {showNext && next ? (
          next.isAvailable ? (
            <Link
              href={`/dashboard/workbook/${next.id}`}
              className="group inline-flex w-full items-center justify-end gap-3 rounded-2xl bg-gradient-to-r from-[#00c9ff] to-[#00ff9d] px-4 py-3 text-right text-[#080d2e]"
            >
              <span className="min-w-0">
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#080d2e]/70">
                  Next module
                </span>
                <span className="block truncate text-sm font-bold">
                  Module {next.moduleNumber}: {next.title}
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
                  Next module
                </span>
                <span className="block text-sm font-semibold">
                  Module {next.moduleNumber} opens{" "}
                  {next.opensAt ? dateLabel(next.opensAt) : "soon"}
                </span>
              </span>
              <Lock size={16} className="shrink-0" />
            </div>
          )
        ) : next && !isCompleted ? (
          <p className="text-sm text-slate-400 sm:text-right">
            Submit your answers to unlock the next module.
          </p>
        ) : null}
      </div>
    </nav>
  );
}

async function submitWorkbookAction(formData: FormData) {
  "use server";
  await submitWorkbookModuleAnswers(initialActionState, formData);
}

export default async function WorkbookModulePage({
  params,
  searchParams,
}: {
  params: Promise<{ moduleId: string }>;
  searchParams: Promise<{ submitted?: string; error?: string }>;
}) {
  const { moduleId } = await params;
  const query = await searchParams;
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

  const data = await getWorkbookModulePageData(moduleId, member.id);

  if (!data) {
    notFound();
  }

  await recordEngagementEvent({
    eventType: "workbook_viewed",
    programMemberId: member.id,
    enrollmentId: data.delivery?.enrollmentId,
    moduleId: data.module.id,
    deliveryId: data.delivery?.id,
    metadata: {
      workbookModuleId: data.module.id,
      workbookModuleNumber: data.module.moduleNumber,
      source: "dashboard_workbook",
    },
  });

  const navigation = await getWorkbookModuleNavigation(
    data.program.id,
    data.module.id,
    member.id,
  );

  const answersByQuestionId = new Map(
    data.answers.map((answer) => [answer.questionId, answer.answer]),
  );
  const questionsById = new Map(
    data.questions.map((question) => [question.id, question]),
  );

  const loadedModule = (module: typeof data.module) => {
    switch (module.moduleKey) {
      case "module-1":
        return AHREN_WORKBOOK_PROGRAM.modules[0];
      case "module-2":
        return AHREN_WORKBOOK_PROGRAM.modules[1];
      case "module-3":
        return AHREN_WORKBOOK_PROGRAM.modules[2];

      case "module-4":
        return AHREN_WORKBOOK_PROGRAM.modules[3];

      case "module-5":
        return AHREN_WORKBOOK_PROGRAM.modules[4];
      case "module-6":
        return AHREN_WORKBOOK_PROGRAM.modules[5];
      case "module-7":
        return AHREN_WORKBOOK_PROGRAM.modules[6];
      case "module-8":
        return AHREN_WORKBOOK_PROGRAM.modules[7];
      case "module-9":
        return AHREN_WORKBOOK_PROGRAM.modules[8];
      case "module-10":
        return AHREN_WORKBOOK_PROGRAM.modules[9];
      case "module-11":
        return AHREN_WORKBOOK_PROGRAM.modules[10];
      case "module-12":
        return AHREN_WORKBOOK_PROGRAM.modules[11];
      default:
        return module;
    }
  };

  return (
    <main className="min-h-screen bg-[#080d2e] px-6 py-10 text-white">
      <div className="mx-auto max-w-6xl space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/dashboard/workbook"
            className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10"
          >
            <ArrowLeft size={14} />
            Back to Workbook
          </Link>
          <span className="rounded-full border border-[#00c9ff]/20 bg-[#00c9ff]/10 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#00c9ff]">
            Module {data.module.moduleNumber}
          </span>
        </div>

        <section className="rounded-[32px] border border-white/10 bg-white/[0.04] p-7">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#00c9ff]">
            Workbook module
          </p>
          <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-4xl font-black tracking-tight">
                {data.module.title}
              </h1>
              {data.module.subtitle ? (
                <p className="mt-3 max-w-3xl text-lg leading-8 text-[#7dd3fc]">
                  {data.module.subtitle}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-white/5 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.18em] text-slate-300">
                {data.program.name}
              </span>
              <span className="rounded-full bg-[#00ff9d]/10 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#00ff9d]">
                {data.submission ? "Submitted" : "In progress"}
              </span>
            </div>
          </div>
        </section>

        {query.submitted === "1" ? (
          <Alert type="success">
            Your Workbook answers have been submitted successfully.
          </Alert>
        ) : null}

        {query.error ? <Alert type="error">{query.error}</Alert> : null}

        <ModuleNavigation
          previous={navigation.previous}
          next={navigation.next}
          isCompleted={Boolean(data.submission)}
        />

        {/* <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]"> */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          {/* <article className="space-y-6"> */}
          <article className="min-w-0 space-y-6">
            <Card className="border-white/10 bg-white/[0.03] text-white">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <BookOpen size={18} className="text-[#00ff9d]" />
                  Workbook content
                </CardTitle>
                <CardDescription className="text-slate-300">
                  Read the Workbook module carefully before answering the
                  assessment questions below.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div
                  className="prose prose-invert max-w-none prose-p:leading-8 prose-p:text-slate-200 prose-headings:text-white prose-strong:text-white min-w-0 break-words [&_table]:w-full [&_table]:table-fixed [&_table]:text-sm [&_td]:break-words [&_td]:align-top [&_th]:break-words [&_th]:align-top"
                  dangerouslySetInnerHTML={{
                    __html: renderWorkbookModuleHtml(loadedModule(data.module)),
                  }}
                />
              </CardContent>
            </Card>

            <Card className="border-white/10 bg-white/[0.03] text-white">
              <CardHeader>
                <CardTitle className="text-lg">Assessment questions</CardTitle>
                <CardDescription className="text-slate-300">
                  Answer each question carefully. Your response will be saved to
                  your Workbook record.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form action={submitWorkbookAction} className="space-y-5">
                  <HiddenInput name="module_id" value={data.module.id} />
                  <HiddenInput
                    name="return_to"
                    value={`/dashboard/workbook/${data.module.id}`}
                  />

                  <div className="space-y-4">
                    {data.questions.map((question) => (
                      <label key={question.id} className="block space-y-2">
                        <span className="text-sm font-semibold text-slate-100">
                          {question.questionNumber}. {question.prompt}
                        </span>
                        <Textarea
                          name={`answer_${question.id}`}
                          defaultValue={
                            answersByQuestionId.get(question.id) ?? ""
                          }
                          className="min-h-32 border-white/10 bg-white/[0.04] text-white placeholder:text-slate-500"
                          placeholder="Write your answer here"
                        />
                      </label>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      type="submit"
                      className="gap-2 bg-gradient-to-r from-[#00c9ff] to-[#00ff9d] text-[#080d2e]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Submit Workbook
                    </Button>
                    <p className="text-sm text-slate-400">
                      You can review this page after submission if you need to
                      revisit your answers.
                    </p>
                  </div>
                </form>
              </CardContent>
            </Card>

            <ModuleNavigation
              previous={navigation.previous}
              next={navigation.next}
              isCompleted={Boolean(data.submission)}
            />
          </article>

          {/* <aside className="space-y-6"> */}
          <aside className="min-w-0 space-y-6">
            <Card className="border-white/10 bg-white/[0.03] text-white">
              <CardHeader>
                <CardTitle className="text-lg">Your status</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-slate-300">
                <p>Module: {data.module.moduleNumber}</p>
                <p>Status: {data.submission ? "Submitted" : "Not submitted"}</p>
                <p>Opened: {dateLabel(data.delivery?.scheduledFor)}</p>
                <p>Delivery: {data.delivery?.status ?? "Not synced"}</p>
                <p>Questions: {data.questions.length}</p>
              </CardContent>
            </Card>

            <Card className="border-white/10 bg-white/[0.03] text-white">
              <CardHeader>
                <CardTitle className="text-lg">Latest submission</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-slate-300">
                {data.submission ? (
                  <>
                    <p>
                      Submitted on:{" "}
                      {new Intl.DateTimeFormat("en-NG", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(data.submission.submittedAt)}
                    </p>
                    <div className="space-y-3">
                      {data.answers.map((answer) => {
                        const question = questionsById.get(answer.questionId);
                        if (!question) {
                          return null;
                        }

                        return (
                          <div
                            key={answer.id}
                            className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"
                          >
                            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#00c9ff]">
                              Question {question.questionNumber}
                            </p>
                            <p className="mt-2 text-sm font-semibold text-slate-100">
                              {question.prompt}
                            </p>
                            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-white">
                              {answer.answer}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <p>No submission has been saved for this module yet.</p>
                )}
              </CardContent>
            </Card>
          </aside>
        </div>
      </div>
    </main>
  );
}
