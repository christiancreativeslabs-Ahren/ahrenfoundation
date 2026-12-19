"use server";

import { requestPasswordSetupByEmail } from "@/lib/auth/account-setup";

export type PasswordSetupRequestState = { ok: boolean; message: string };

const genericSuccess =
  "If this email belongs to an Ahren Foundation member, a link to set your password is on its way. It's valid for 7 days. Check your inbox and spam folder.";

export async function requestPasswordSetupAction(
  _prev: PasswordSetupRequestState,
  formData: FormData,
): Promise<PasswordSetupRequestState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, message: "Enter a valid email address." };
  }

  try {
    await requestPasswordSetupByEmail(email);
  } catch (error) {
    // Same response either way so the form never reveals who is registered.
    // console.error(
    //   "requestPasswordSetupAction failed",
    //   error instanceof Error ? error.message : error,
    // );
  }

  return { ok: true, message: genericSuccess };
}
