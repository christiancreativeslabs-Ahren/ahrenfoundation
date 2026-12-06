import { randomBytes } from "node:crypto";
import { db } from "@/db";
import { accounts, emailEvents, programMembers, users } from "@/db/schema";
import { auth } from "@/lib/auth/auth";
import {
  findMemberByEmail,
  isDeletedMember,
  normalizeEmail,
} from "@/lib/auth/access";
import { sendEmail, setPasswordEmail, verifiedAccessEmail } from "@/lib/email";
import { splitFullName } from "@/lib/names";
import { getAppBaseUrl } from "@/lib/workbook/urls";

import { and, asc, desc, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";
import {
  deriveLoginStatus,
  isApprovedMemberStatus,
} from "@/lib/admin/login-status";

export const PASSWORD_SETUP_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const SELF_SERVICE_COOLDOWN_MS = 2 * 60 * 1000;

export type AccessEmailReason =
  | "admin_invite"
  | "mentor_invite"
  | "approval"
  | "reactivation"
  | "self_service";

type MemberRow = typeof programMembers.$inferSelect;
type EmailPayload = ReturnType<typeof setPasswordEmail>;

async function getMemberOrThrow(memberId: string) {
  const [member] = await db
    .select()
    .from(programMembers)
    .where(eq(programMembers.id, memberId))
    .limit(1);
  if (!member) throw new Error("Program member was not found.");
  return member;
}

export async function hasCredentialPassword(userId: string) {
  const [row] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(
      and(
        eq(accounts.userId, userId),
        eq(accounts.providerId, "credential"),
        isNotNull(accounts.password),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** Finds or creates the auth user for a member, lowercases emails and links member → user. */
export async function ensureAuthUserForMember(
  member: Pick<MemberRow, "id" | "fullName" | "email" | "userId">,
) {
  const email = normalizeEmail(member.email);

  const [existing] = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`)
    .orderBy(sql`(${users.email} = ${email}) desc`, asc(users.createdAt))
    .limit(1);

  let userId: string;
  if (!existing) {
    const { firstName, lastName } = splitFullName(member.fullName);
    const [created] = await db
      .insert(users)
      .values({
        email,
        name: member.fullName,
        firstName,
        lastName,
        emailVerified: false,
      })
      .returning({ id: users.id });
    userId = created.id;
  } else {
    userId = existing.id;
    if (existing.email !== email) {
      await db
        .update(users)
        .set({ email, updatedAt: new Date() })
        .where(eq(users.id, existing.id));
    }
  }

  if (member.userId !== userId || member.email !== email) {
    await db
      .update(programMembers)
      .set({ userId, email, updatedAt: new Date() })
      .where(eq(programMembers.id, member.id));
  }

  return userId;
}

/** Same token format Better Auth's resetPassword endpoint consumes. */
async function createPasswordSetupUrl(userId: string) {
  const ctx = await auth.$context;
  const token = randomBytes(32).toString("base64url");
  await ctx.internalAdapter.createVerificationValue({
    identifier: `reset-password:${token}`,
    value: userId,
    expiresAt: new Date(Date.now() + PASSWORD_SETUP_TTL_SECONDS * 1000),
  });
  return `${getAppBaseUrl()}/reset-password?token=${encodeURIComponent(token)}`;
}

async function sendAndLog(
  payload: EmailPayload,
  programMemberId: string | null,
  source: string,
) {
  const recipientEmail = Array.isArray(payload.to)
    ? payload.to.join(",")
    : payload.to;

  let result: Awaited<ReturnType<typeof sendEmail>>;
  try {
    result = await sendEmail(payload);
  } catch (error) {
    await db.insert(emailEvents).values({
      programMemberId,
      recipientEmail,
      templateKey: payload.templateKey,
      status: "failed",
      error: error instanceof Error ? error.message : "Email failed.",
      payload: { subject: payload.subject, source },
    });
    throw error;
  }

  await db.insert(emailEvents).values({
    programMemberId,
    recipientEmail,
    templateKey: payload.templateKey,
    status: result.sent ? "sent" : "skipped",
    providerId: result.providerId,
    error: result.error ?? null,
    sentAt: result.sent ? new Date() : null,
    payload: { subject: payload.subject, source },
  });

  if (!result.sent) {
    throw new Error(
      result.error ?? "Email was not sent: no email provider is configured.",
    );
  }
  return result;
}

/** Sends a set-password link (or a reset link if they already have a password). */
export async function sendPasswordSetupLink(
  memberId: string,
  reason: AccessEmailReason,
) {
  const member = await getMemberOrThrow(memberId);
  if (isDeletedMember(member.payload)) {
    throw new Error("This account is deactivated. Reactivate it first.");
  }

  const userId = await ensureAuthUserForMember(member);
  const mode = (await hasCredentialPassword(userId)) ? "reset" : "setup";
  const url = await createPasswordSetupUrl(userId);
  const email = normalizeEmail(member.email);

  await sendAndLog(
    setPasswordEmail(member.fullName, email, url, { role: member.role, mode }),
    member.id,
    reason,
  );

  const sentAt = new Date();
  await db
    .update(programMembers)
    .set({ loginCredentialsSentAt: sentAt, updatedAt: sentAt })
    .where(eq(programMembers.id, member.id));

  return { email, mode, sentAt };
}

/**
 * Used when access is granted (approval, admin "give access", reactivation):
 * members with a password get the "you're verified" email, others get a set-password link.
 */
export async function sendAccessGrantedEmail(
  memberId: string,
  reason: AccessEmailReason,
) {
  const member = await getMemberOrThrow(memberId);
  const userId = await ensureAuthUserForMember(member);

  if (await hasCredentialPassword(userId)) {
    await sendAndLog(
      verifiedAccessEmail(member.fullName, normalizeEmail(member.email)),
      member.id,
      reason,
    );
    return { kind: "access_email" as const, email: member.email };
  }

  await sendPasswordSetupLink(member.id, reason);
  return { kind: "setup_link" as const, email: member.email };
}

/** Public "Forgot password?" / activate. Silent on unknown emails, rate-limited per email. */
export async function requestPasswordSetupByEmail(rawEmail: string) {
  const email = normalizeEmail(rawEmail);
  const member = await findMemberByEmail(email);
  if (!member || isDeletedMember(member.payload)) return;

  const [recent] = await db
    .select({ id: emailEvents.id })
    .from(emailEvents)
    .where(
      and(
        sql`lower(${emailEvents.recipientEmail}) = ${email}`,
        inArray(emailEvents.templateKey, ["set_password", "password_reset"]),
        gte(
          emailEvents.createdAt,
          new Date(Date.now() - SELF_SERVICE_COOLDOWN_MS),
        ),
      ),
    )
    .limit(1);
  if (recent) return;

  await sendPasswordSetupLink(member.id, "self_service");
}

/** Lets the set-password page know who the link is for, so it can sign them in afterwards. */
export async function getPasswordSetupTokenInfo(token: string) {
  if (!token) return null;
  const ctx = await auth.$context;
  const verification = await ctx.internalAdapter.findVerificationValue(
    `reset-password:${token}`,
  );
  if (!verification || verification.expiresAt < new Date()) return null;

  const [user] = await db
    .select({ id: users.id, email: users.email, name: users.name })
    .from(users)
    .where(eq(users.id, verification.value))
    .limit(1);
  if (!user) return null;

  return {
    email: user.email,
    name: user.name,
    hasPassword: await hasCredentialPassword(user.id),
  };
}

/** Everything the admin needs to know about whether this member can log in. */
export async function getMemberAccountAccess(
  member: Pick<
    MemberRow,
    "email" | "status" | "payload" | "loginCredentialsSentAt"
  >,
) {
  const email = normalizeEmail(member.email);
  const [user] = await db
    .select({ id: users.id, emailVerified: users.emailVerified })
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`)
    .orderBy(desc(users.emailVerified))
    .limit(1);

  const hasPassword = user ? await hasCredentialPassword(user.id) : false;
  const emailVerified = Boolean(user?.emailVerified);
  const isDeleted = isDeletedMember(member.payload);
  const isApproved = isApprovedMemberStatus(member.status);

  return {
    hasPassword,
    emailVerified,
    isDeleted,
    isApproved,
    lastLinkSentAt: member.loginCredentialsSentAt,
    loginStatus: deriveLoginStatus({
      hasMember: true,
      hasPassword,
      emailVerified,
      memberStatus: member.status,
      isDeleted,
    }),
  };
}
