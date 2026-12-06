import { eq } from "drizzle-orm";
import { db } from "@/db";
import { joinApplications, programMembers, users } from "@/db/schema";
import {
  ensureAuthUserForMember,
  sendAccessGrantedEmail,
} from "@/lib/auth/account-setup";
import { isDeletedMember } from "@/lib/auth/access";
import { syncJoinApplicationProjection } from "@/lib/admin/join-applications";
import { enrollMemberInWorkbookProgram } from "@/lib/workbook/service";

type MemberRow = typeof programMembers.$inferSelect;

// Steps a member can be on before approval. Anything later (e.g. mentor
// milestones, assigned mentor) is left alone when re-approving.
const PRE_APPROVAL_STEPS = new Set([
  "welcome_email",
  "pending_email_verification",
  "awaiting_approval",
  "application_review",
  "exit",
]);

export type ApprovalResult = {
  member: MemberRow;
  notice: { kind: "setup_link" | "access_email"; email: string } | null;
  emailError: string | null;
};

/**
 * Approves a member everywhere at once:
 * application → approved, member → verified, email → verified,
 * Workbook enrollment (starting today) for youth/community,
 * then emails them: "You're verified" if they have a password, otherwise a set-password link.
 */
export async function approveProgramMember(
  memberId: string,
  reason: "approval" | "admin_invite" | "reactivation",
): Promise<ApprovalResult> {
  const [member] = await db
    .select()
    .from(programMembers)
    .where(eq(programMembers.id, memberId))
    .limit(1);

  if (!member) throw new Error("Program member was not found.");

  if (!["mentor", "youth", "community"].includes(member.role)) {
    throw new Error(
      "Only mentors, mentees, and community members can be approved.",
    );
  }
  if (reason !== "reactivation" && isDeletedMember(member.payload)) {
    throw new Error("This account is deactivated. Reactivate it first.");
  }

  const now = new Date();
  const status =
    member.role === "mentor" ? "verified_mentor" : "verified_member";
  const currentStep = PRE_APPROVAL_STEPS.has(member.currentStep)
    ? member.role === "mentor"
      ? "executive_meeting"
      : "program_modules"
    : member.currentStep;

  const userId = await ensureAuthUserForMember(member);

  await db
    .update(users)
    .set({ emailVerified: true, updatedAt: now })
    .where(eq(users.id, userId));

  await db
    .update(programMembers)
    .set({
      userId,
      status,
      currentStep,
      verifiedAt: member.verifiedAt ?? now,
      updatedAt: now,
    })
    .where(eq(programMembers.id, member.id));

  await db
    .update(joinApplications)
    .set({ status: "approved", updatedAt: now })
    .where(eq(joinApplications.id, member.joinApplicationId));

  if (member.role === "youth" || member.role === "community") {
    await enrollMemberInWorkbookProgram(member.id, now);
  }

  await syncJoinApplicationProjection(member.joinApplicationId);

  let notice: ApprovalResult["notice"] = null;
  let emailError: string | null = null;
  try {
    notice = await sendAccessGrantedEmail(
      member.id,
      member.role === "mentor" && reason === "admin_invite"
        ? "mentor_invite"
        : reason,
    );
  } catch (error) {
    emailError = error instanceof Error ? error.message : "Email failed.";
  }

  return {
    member: { ...member, userId, status, currentStep },
    notice,
    emailError,
  };
}

export function describeApproval(result: ApprovalResult, prefix = "Approved.") {
  if (result.emailError) {
    return `${prefix} But the email failed: ${result.emailError}`;
  }
  if (!result.notice) return prefix;
  return result.notice.kind === "setup_link"
    ? `${prefix} Set-password link sent to ${result.notice.email}.`
    : `${prefix} "You're verified" email sent to ${result.notice.email} (they already have a password).`;
}
