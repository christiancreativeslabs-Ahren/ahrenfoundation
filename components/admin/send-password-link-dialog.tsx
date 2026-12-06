"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { KeyRound, Send } from "lucide-react";
import { sendProgramMemberLoginLinkAction } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { HiddenInput } from "@/components/ui/input-fields";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const initialState = { ok: false, message: "" };

type Props = {
  memberId: string;
  fullName: string;
  email: string;
  isApproved: boolean;
  hasPassword: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
};

export function sendLinkLabel(isApproved: boolean, hasPassword: boolean) {
  if (!isApproved) return "Approve & send link";
  return hasPassword ? "Send password reset link" : "Send set-password link";
}

export function SendPasswordLinkDialog({
  memberId,
  fullName,
  email,
  isApproved,
  hasPassword,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
}: Props) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [internalOpen, setInternalOpen] = useState(false);
  const [showResult, setShowResult] = useState(false);
  const [state, formAction, pending] = useActionState(
    sendProgramMemberLoginLinkAction,
    initialState,
  );

  const open = controlledOpen ?? internalOpen;
  const setOpen = (value: boolean) => {
    if (!value) setShowResult(false);
    onOpenChange?.(value);
    if (controlledOpen === undefined) setInternalOpen(value);
  };

  useEffect(() => {
    if (!state.message) return;
    setShowResult(true);
    if (state.ok) {
      void queryClient.invalidateQueries({
        queryKey: ["admin", "join-applications"],
      });
      router.refresh();
    }
  }, [state, queryClient, router]);

  const label = sendLinkLabel(isApproved, hasPassword);
  const succeeded = showResult && state.ok;

  return (
    <div className="contents" onClick={(event) => event.stopPropagation()}>
      <Dialog open={open} onOpenChange={setOpen}>
        {!hideTrigger ? (
          <Button
            type="button"
            className="gap-2 bg-gradient-to-r from-[#00c9ff] to-[#00ff9d] text-[#080d2e] hover:opacity-95"
            onClick={() => setOpen(true)}
          >
            {isApproved ? (
              <Send className="h-4 w-4" />
            ) : (
              <KeyRound className="h-4 w-4" />
            )}
            {label}
          </Button>
        ) : null}

        <DialogContent className="w-[min(96vw,34rem)] border border-white/10 bg-[#07102c] text-white">
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription className="text-slate-300">
              {fullName} · {email}
            </DialogDescription>
          </DialogHeader>

          {succeeded ? (
            <div className="rounded-2xl border border-[#00ff9d]/20 bg-[#00ff9d]/10 p-4 text-sm text-[#b8f5d4]">
              {state.message}
            </div>
          ) : (
            <div className="space-y-3 text-sm leading-6 text-slate-300">
              {!isApproved ? (
                <div className="rounded-2xl border border-amber-400/25 bg-amber-400/10 p-4 text-amber-100">
                  This member isn&apos;t approved yet. Sending will{" "}
                  <strong>approve them</strong>: dashboard and Workbook access
                  start today.
                </div>
              ) : null}
              <p>
                {!isApproved && hasPassword
                  ? "They already have a password, so they'll get the “You're verified” email instead of a link."
                  : hasPassword
                    ? "They already have a password. We'll email a link to reset it (valid for 7 days)."
                    : "We'll email a secure link (valid for 7 days) to set their password. When they save it, they're signed in automatically."}
              </p>
              {showResult && !state.ok ? (
                <p className="rounded-xl border border-rose-400/20 bg-rose-500/10 px-3 py-2 text-rose-200">
                  {state.message}
                </p>
              ) : null}
            </div>
          )}

          <form action={formAction}>
            <HiddenInput name="program_member_id" value={memberId} />
            <DialogFooter className="mt-4 gap-3">
              <Button
                type="button"
                variant="outline"
                className="border-white/15 bg-transparent text-white hover:bg-white/10"
                onClick={() => setOpen(false)}
              >
                {succeeded ? "Close" : "Cancel"}
              </Button>
              {!succeeded ? (
                <Button
                  type="submit"
                  disabled={pending}
                  className="bg-gradient-to-r from-[#00c9ff] to-[#00ff9d] text-[#080d2e] hover:opacity-95"
                >
                  {pending
                    ? "Sending..."
                    : isApproved
                      ? "Send"
                      : "Approve & send"}
                </Button>
              ) : null}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
