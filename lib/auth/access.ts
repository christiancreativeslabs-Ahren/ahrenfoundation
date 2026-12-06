import { desc, sql } from "drizzle-orm";
import { db } from "@/db";
import { programMembers, users } from "@/db/schema";
import { getAdminEmails } from "@/lib/validations/join";

export const VERIFIED_ACCESS_STATUSES = new Set([
  "verified_member",
  "verified_mentor",
]);

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function isAdminEmail(email: string | null | undefined) {
  if (!email) return false;
  const normalized = normalizeEmail(email);
  return getAdminEmails().some((item) => normalizeEmail(item) === normalized);
}

export function isDeletedMember(payload: unknown) {
  return Boolean(
    payload &&
    typeof payload === "object" &&
    (payload as Record<string, unknown>).isDeleted === true,
  );
}

export async function findMemberByEmail(email: string) {
  const [member] = await db
    .select()
    .from(programMembers)
    .where(sql`lower(${programMembers.email}) = ${normalizeEmail(email)}`)
    .orderBy(desc(programMembers.createdAt))
    .limit(1);
  return member ?? null;
}

export type LoginBlockReason =
  | "email_not_verified"
  | "awaiting_verification"
  | "no_membership"
  | "deactivated";

export type LoginEligibility = {
  allowed: boolean;
  isAdmin: boolean;
  role?: string;
  reason?: LoginBlockReason;
};

/**
 * Same rules as before:
 * - admins always
 * - community / youth: once their email is verified (dashboard still shows
 *   the "pending approval" screen until an admin approves them)
 * - mentors and others: email verified AND verified status
 */
export async function getLoginEligibility(
  email: string,
): Promise<LoginEligibility> {
  if (isAdminEmail(email)) return { allowed: true, isAdmin: true };

  const normalized = normalizeEmail(email);
  const [user] = await db
    .select({ emailVerified: users.emailVerified })
    .from(users)
    .where(sql`lower(${users.email}) = ${normalized}`)
    .limit(1);

  const member = await findMemberByEmail(normalized);
  if (!member) {
    return { allowed: false, isAdmin: false, reason: "no_membership" };
  }

  const base = { isAdmin: false, role: member.role };

  if (isDeletedMember(member.payload)) {
    return { ...base, allowed: false, reason: "deactivated" };
  }
  if (!user?.emailVerified) {
    return { ...base, allowed: false, reason: "email_not_verified" };
  }
  if (member.role === "community" || member.role === "youth") {
    return { ...base, allowed: true };
  }
  if (!VERIFIED_ACCESS_STATUSES.has(member.status)) {
    return { ...base, allowed: false, reason: "awaiting_verification" };
  }
  return { ...base, allowed: true };
}

/** After the verification link is clicked. Only moves members still waiting on email verification. */
export async function markMemberEmailConfirmed(email: string) {
  const normalized = normalizeEmail(email);
  await db
    .update(programMembers)
    .set({ currentStep: "awaiting_approval", updatedAt: new Date() })
    .where(
      sql`lower(${programMembers.email}) = ${normalized}
        AND ${programMembers.role} IN ('community', 'youth')
        AND ${programMembers.currentStep} = 'pending_email_verification'`,
    );
}

/** After a set-password / reset link is used: owning the inbox proves the email. */
export async function markVerifiedAfterPasswordSet(email: string) {
  const normalized = normalizeEmail(email);
  const member = await findMemberByEmail(normalized);
  if (member && isDeletedMember(member.payload)) return;

  await db
    .update(users)
    .set({ emailVerified: true, updatedAt: new Date() })
    .where(sql`lower(${users.email}) = ${normalized}`);

  await markMemberEmailConfirmed(normalized);
}
