export const LOGIN_STATUS_VALUES = [
  "no_password",
  "email_unverified",
  "awaiting_approval",
  "can_log_in",
  "no_member",
] as const;

export type LoginStatusFilter = (typeof LOGIN_STATUS_VALUES)[number];
export type LoginStatus = LoginStatusFilter | "deactivated";

export const APPROVED_MEMBER_STATUSES = [
  "verified_member",
  "verified_mentor",
  "completed",
] as const;

export function isApprovedMemberStatus(status: string | null | undefined) {
  return (APPROVED_MEMBER_STATUSES as readonly string[]).includes(status ?? "");
}

export const LOGIN_STATUS_LABELS: Record<LoginStatus, string> = {
  can_log_in: "Can log in",
  no_password: "No password",
  email_unverified: "Email unverified",
  awaiting_approval: "Awaiting approval",
  no_member: "No member record",
  deactivated: "Deactivated",
};

export const LOGIN_STATUS_HINTS: Record<LoginStatus, string> = {
  can_log_in: "Can sign in with email and password and use their dashboard.",
  no_password: "Hasn't set a password yet. Send them a set-password link.",
  email_unverified:
    "Hasn't verified their email. A set-password link also verifies it.",
  awaiting_approval:
    "Not approved yet. No dashboard or Workbook access until approved.",
  no_member: "No member record exists for this application.",
  deactivated: "This account is deactivated.",
};

/** Same order of checks as the SQL in lib/admin/join-applications.ts. */
export function deriveLoginStatus(input: {
  hasMember: boolean;
  hasPassword: boolean;
  emailVerified: boolean;
  memberStatus: string | null | undefined;
  isDeleted?: boolean;
}): LoginStatus {
  if (input.isDeleted) return "deactivated";
  if (!input.hasMember) return "no_member";
  if (!input.hasPassword) return "no_password";
  if (!input.emailVerified) return "email_unverified";
  if (!isApprovedMemberStatus(input.memberStatus)) return "awaiting_approval";
  return "can_log_in";
}
