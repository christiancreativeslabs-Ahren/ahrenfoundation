"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { updateJoinApplicationStatus } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { HiddenInput } from "@/components/ui/input-fields";

const initialState = { ok: false, message: "" };

export function ApplicationReviewButtons({
  applicationId,
  currentStatus,
  applicantName,
}: {
  applicationId: string;
  currentStatus: string;
  applicantName: string;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(
    updateJoinApplicationStatus,
    initialState,
  );

  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state, router]);

  const isApproved = currentStatus === "approved";

  return (
    <div className="flex flex-col items-start gap-2 lg:items-end">
      <div className="flex flex-wrap gap-2">
        <form action={formAction}>
          <HiddenInput name="application_id" value={applicationId} />
          <HiddenInput name="status" value="approved" />
          <Button
            type="submit"
            disabled={pending || isApproved}
            className="bg-gradient-to-r from-[#00c9ff] to-[#00ff9d] text-[#080d2e]"
          >
            {isApproved ? "Approved" : pending ? "Working..." : "Approve"}
          </Button>
        </form>
        <form action={formAction}>
          <HiddenInput name="application_id" value={applicationId} />
          <HiddenInput name="status" value="reviewing" />
          <Button type="submit" variant="secondary" disabled={pending}>
            Mark reviewing
          </Button>
        </form>
        <form
          action={formAction}
          onSubmit={(event) => {
            if (
              !window.confirm(
                `Reject ${applicantName}? They'll receive a rejection email.`,
              )
            ) {
              event.preventDefault();
            }
          }}
        >
          <HiddenInput name="application_id" value={applicationId} />
          <HiddenInput name="status" value="rejected" />
          <Button
            type="submit"
            variant="outline"
            disabled={pending}
            className="border-white/15 bg-transparent text-white hover:bg-white/10"
          >
            Reject
          </Button>
        </form>
      </div>
      {state.message ? (
        <p
          className={
            state.ok ? "text-sm text-[#00ff9d]" : "text-sm text-rose-200"
          }
        >
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
