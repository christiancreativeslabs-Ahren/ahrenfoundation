import { betterAuth } from "better-auth";
import type { BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { parseSetCookieHeader } from "better-auth/cookies";
import { createAuthMiddleware } from "better-auth/api";
import { APIError } from "@better-auth/core/error";
import { db } from "@/db";
import {
  accounts,
  emailEvents,
  sessions,
  users,
  verifications,
} from "@/db/schema";
import {
  emailVerificationEmail,
  passwordResetEmail,
  sendEmail,
} from "@/lib/email";
import {
  findMemberByEmail,
  getLoginEligibility,
  markMemberEmailConfirmed,
  markVerifiedAfterPasswordSet,
  type LoginEligibility,
} from "@/lib/auth/access";

const SEVEN_DAYS_SECONDS = 60 * 60 * 24 * 7;

function loginBlockedError(eligibility: LoginEligibility) {
  switch (eligibility.reason) {
    case "email_not_verified":
      return APIError.from("FORBIDDEN", {
        code: "EMAIL_NOT_VERIFIED",
        message:
          "Please verify your email before logging in. Check your inbox for the verification link, or use “Forgot password?” to get a new link.",
      });
    case "deactivated":
      return APIError.from("FORBIDDEN", {
        code: "ACCOUNT_DEACTIVATED",
        message:
          "This account has been deactivated. Please contact the Ahren Foundation team.",
      });
    case "no_membership":
      return APIError.from("UNAUTHORIZED", {
        code: "INVALID_EMAIL_OR_PASSWORD",
        message: "Invalid email or password.",
      });
    default:
      return APIError.from("FORBIDDEN", {
        code: "ACCOUNT_NOT_VERIFIED",
        message:
          "Your account is not yet verified for login. Please wait for admin approval.",
      });
  }
}

async function sendAndLogAuthEmail(
  payload: ReturnType<typeof passwordResetEmail>,
  source: string,
) {
  const recipientEmail = Array.isArray(payload.to)
    ? payload.to.join(",")
    : payload.to;
  const member = await findMemberByEmail(recipientEmail).catch(() => null);

  try {
    const result = await sendEmail(payload);
    await db.insert(emailEvents).values({
      programMemberId: member?.id ?? null,
      recipientEmail,
      templateKey: payload.templateKey,
      status: result.sent ? "sent" : "skipped",
      providerId: result.providerId,
      sentAt: result.sent ? new Date() : null,
      payload: { subject: payload.subject, source },
    });
  } catch (error) {
    await db.insert(emailEvents).values({
      programMemberId: member?.id ?? null,
      recipientEmail,
      templateKey: payload.templateKey,
      status: "failed",
      error: error instanceof Error ? error.message : "Auth email failed.",
      payload: { subject: payload.subject, source },
    });
    throw error;
  }
}

function createVerifiedAccessPlugin(): BetterAuthPlugin {
  return {
    id: "ahren-verified-access-gate",
    hooks: {
      before: [
        {
          matcher(context: { path?: string }) {
            return context.path === "/sign-in/email";
          },
          handler: createAuthMiddleware(async (ctx) => {
            const email =
              typeof ctx.body?.email === "string" ? ctx.body.email : "";
            if (!email) return;
            const eligibility = await getLoginEligibility(email);
            if (!eligibility.allowed) throw loginBlockedError(eligibility);
          }),
        },
        {
          // Google stays wired but the button is disabled in the UI for now.
          matcher(context: { path?: string }) {
            return context.path === "/sign-in/social";
          },
          handler: createAuthMiddleware(async (ctx) => {
            const email = ctx.body?.idToken?.user?.email;
            if (!email) return;
            const eligibility = await getLoginEligibility(email);
            if (!eligibility.allowed) throw loginBlockedError(eligibility);
          }),
        },
      ],
      after: [
        {
          matcher(context: { path?: string }) {
            return context.path === "/callback/:id";
          },
          handler: createAuthMiddleware(async (ctx) => {
            const setCookieHeader =
              ctx.context.responseHeaders?.get("set-cookie");
            if (!setCookieHeader) return;

            const cookieName = ctx.context.authCookies.sessionToken.name;
            const parsed = parseSetCookieHeader(setCookieHeader);
            const sessionToken = parsed.get(cookieName)?.value?.split(".")[0];
            if (!sessionToken) return;

            const sessionRecord =
              await ctx.context.internalAdapter.findSession(sessionToken);
            const email = sessionRecord?.user.email;
            if (!email) return;

            const eligibility = await getLoginEligibility(email);
            if (eligibility.allowed) return;

            await ctx.context.internalAdapter.deleteSession(sessionToken);
            if (
              eligibility.reason === "no_membership" &&
              sessionRecord?.user.id
            ) {
              await ctx.context.internalAdapter.deleteUser(
                sessionRecord.user.id,
              );
            }
            throw loginBlockedError(eligibility);
          }),
        },
      ],
    },
  };
}

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: users,
      session: sessions,
      account: accounts,
      verification: verifications,
    },
  }),
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  secret: process.env.BETTER_AUTH_SECRET ?? process.env.AUTH_SECRET ?? "",
  user: {
    additionalFields: {
      firstName: { type: "string", required: false },
      lastName: { type: "string", required: false },
    },
  },
  account: {
    accountLinking: {
      enabled: true,
      disableImplicitLinking: false,
      requireLocalEmailVerified: false,
      trustedProviders: ["google"],
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    resetPasswordTokenExpiresIn: SEVEN_DAYS_SECONDS,
    revokeSessionsOnPasswordReset: true,
    // Our own links are sent from lib/auth/account-setup.ts.
    // This only fires if Better Auth's requestPasswordReset endpoint is called directly.
    sendResetPassword: async ({ user, url }) => {
      await sendAndLogAuthEmail(
        passwordResetEmail(user.email, url),
        "better_auth_reset",
      );
    },
    // Using an emailed link proves inbox ownership → verified, and unlocks login.
    onPasswordReset: async ({ user }) => {
      await markVerifiedAfterPasswordSet(user.email);
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendAndLogAuthEmail(
        emailVerificationEmail(user.name || "Friend", user.email, url),
        "email_verification",
      );
    },
    afterEmailVerification: async (user) => {
      if (user.email) await markMemberEmailConfirmed(user.email);
    },
  },
  plugins: [createVerifiedAccessPlugin()],
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    },
  },
});
