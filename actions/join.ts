"use server";

import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { joinApplications, programMembers, users } from "@/db/schema";
import { auth } from "@/lib/auth/auth";
import { normalizeEmail } from "@/lib/auth/access";
import { syncJoinApplicationProjection } from "@/lib/admin/join-applications";
import {
  parseJoinApplication,
  sendJoinNotificationEmails,
} from "@/lib/validations/join";
import { splitFullName } from "@/lib/names";
import type { JoinFieldErrors, JoinTab } from "@/types/join";

export type JoinActionState = {
  ok: boolean;
  error: string;
  submittedType: JoinTab | null;
  fieldErrors: JoinFieldErrors;
  emailSent: boolean;
};

const initialState: JoinActionState = {
  ok: false,
  error: "",
  submittedType: null,
  fieldErrors: {},
  emailSent: false,
};

const EXISTING_ACCOUNT_MESSAGE =
  "You already have an Ahren Foundation account with this email. Log in, or use “Forgot password?” on the login page to set your password.";

export async function submitJoinApplication(
  _previousState: JoinActionState,
  formData: FormData,
): Promise<JoinActionState> {
  try {
    if (String(formData.get("application_type") ?? "") !== "community") {
      return {
        ...initialState,
        error: "Please sign up through the Community Hub.",
      };
    }

    const parsed = parseJoinApplication(formData);
    if (!parsed.data) {
      return {
        ...initialState,
        error: "Please fix the highlighted fields.",
        fieldErrors: parsed.fieldErrors,
      };
    }

    const data = parsed.data;
    if (!data.password) {
      return {
        ...initialState,
        error: "Password is required.",
        fieldErrors: { password: "Password is required." },
      };
    }

    const email = normalizeEmail(data.email);
    const { firstName, lastName } = splitFullName(data.fullName);

    const [existingMember] = await db
      .select({ id: programMembers.id })
      .from(programMembers)
      .where(sql`lower(${programMembers.email}) = ${email}`)
      .limit(1);
    const [existingUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`)
      .limit(1);

    if (existingMember || existingUser) {
      return {
        ...initialState,
        error: EXISTING_ACCOUNT_MESSAGE,
        fieldErrors: { email: "This email already has an account." },
      };
    }

    const [record] = await db
      .insert(joinApplications)
      .values({
        applicationType: "community",
        fullName: data.fullName,
        email,
        phoneNumber: data.phoneNumber,
        location: data.location,
        ageRange: data.ageRange,
        sex: data.sex,
        skills: data.skills,
        skillsOther: data.skillsOther,
        skillsToLearn: data.skillsToLearn,
        whyJoin: data.whyJoin,
        participationInterests: data.participationInterests,
        participationOther: data.participationOther,
        status: "pending",
        consent: data.consent,
        payload: data.payload,
      })
      .returning({ id: joinApplications.id });

    const [member] = await db
      .insert(programMembers)
      .values({
        joinApplicationId: record.id,
        role: "community",
        fullName: data.fullName,
        email,
        status: "active",
        currentStep: "pending_email_verification",
        payload: data.payload,
      })
      .returning({ id: programMembers.id });

    // Creates user + hashed credential password and sends the verification email.
    // Clicking it signs them in and lands them on /dashboard.
    try {
      await auth.api.signUpEmail({
        body: {
          email,
          password: data.password,
          name: data.fullName,
          callbackURL: "/dashboard",
        },
      });
    } catch (signUpError) {
      // console.error(
      //   "community signUpEmail failed",
      //   signUpError instanceof Error ? signUpError.message : signUpError,
      // );
      // Cascades to program_member and the list projection.
      await db
        .delete(joinApplications)
        .where(eq(joinApplications.id, record.id));
      return {
        ...initialState,
        error:
          signUpError instanceof Error
            ? signUpError.message
            : "Could not create your account. Please try again.",
      };
    }

    const [user] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`)
      .limit(1);

    if (user?.id) {
      await db
        .update(users)
        .set({
          name: data.fullName,
          firstName,
          lastName,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));
      await db
        .update(programMembers)
        .set({ userId: user.id, updatedAt: new Date() })
        .where(eq(programMembers.id, member.id));
    }

    await syncJoinApplicationProjection(record.id);

    let emailSent = false;
    try {
      const result = await sendJoinNotificationEmails(
        { ...data, email },
        { programMemberId: member.id },
      );
      emailSent = result.sent;
    } catch (emailError) {
      // console.error(
      //   "Join notification email failed:",
      //   emailError instanceof Error ? emailError.message : emailError,
      // );
    }

    return {
      ok: true,
      error: "",
      submittedType: "community",
      fieldErrors: {},
      emailSent,
    };
  } catch (error) {
    // console.error(
    //   "submitJoinApplication failed",
    //   error instanceof Error ? error.message : error,
    // );
    return {
      ...initialState,
      error:
        error instanceof Error ? error.message : "Failed to save application.",
    };
  }
}
