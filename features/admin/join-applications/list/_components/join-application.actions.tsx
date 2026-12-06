"use client";

import { useState } from "react";
import { ChevronDown, KeyRound, PencilLine, UserRoundPlus } from "lucide-react";
import type { JoinApplicationListRow } from "@/lib/admin/join-applications";
import type { MentorAssignmentCandidate } from "@/lib/admin/mentor-assignments";
import { isApprovedMemberStatus } from "@/lib/admin/login-status";
import { MentorAssignmentDialog } from "@/components/admin/mentor-assignment-dialog";
import {
  SendPasswordLinkDialog,
  sendLinkLabel,
} from "@/components/admin/send-password-link-dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type JoinApplicationActionsProps = {
  application: JoinApplicationListRow;
  mentors: MentorAssignmentCandidate[];
  onViewDetails: (applicationId: string) => void;
  className?: string;
};

export function JoinApplicationActions({
  application,
  mentors,
  onViewDetails,
  className,
}: JoinApplicationActionsProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);

  const memberId = application.programMemberId;
  const isApproved = isApprovedMemberStatus(application.memberStatus);
  const canAssignMentor = application.applicationType === "youth" && memberId;

  return (
    <div className={cn("relative inline-flex", className)}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-2 border-white/10 bg-white/[0.04] text-white hover:bg-white/[0.08]"
        onClick={(event) => {
          event.stopPropagation();
          setMenuOpen((value) => !value);
        }}
      >
        Actions
        <ChevronDown className="h-4 w-4" />
      </Button>

      {menuOpen ? (
        <>
          <button
            type="button"
            aria-label="Close actions menu"
            className="fixed inset-0 z-40 cursor-default"
            onClick={(event) => {
              event.stopPropagation();
              setMenuOpen(false);
            }}
          />
          <div className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-64 overflow-hidden rounded-2xl border border-white/10 bg-[#07102c] p-2 shadow-[0_20px_60px_rgba(0,0,0,0.35)]">
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-white transition hover:bg-white/[0.08]"
              onClick={(event) => {
                event.stopPropagation();
                setMenuOpen(false);
                onViewDetails(application.joinApplicationId);
              }}
            >
              <PencilLine className="h-4 w-4 text-[#00c9ff]" />
              View details
            </button>

            {memberId ? (
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-white transition hover:bg-white/[0.08]"
                onClick={(event) => {
                  event.stopPropagation();
                  setMenuOpen(false);
                  setLinkOpen(true);
                }}
              >
                <KeyRound className="h-4 w-4 text-amber-200" />
                {sendLinkLabel(isApproved, application.hasPassword)}
              </button>
            ) : null}

            {canAssignMentor ? (
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-white transition hover:bg-white/[0.08]"
                onClick={(event) => {
                  event.stopPropagation();
                  setMenuOpen(false);
                  setAssignOpen(true);
                }}
              >
                <UserRoundPlus className="h-4 w-4 text-[#00ff9d]" />
                Assign mentor
              </button>
            ) : null}
          </div>
        </>
      ) : null}

      {memberId ? (
        <SendPasswordLinkDialog
          memberId={memberId}
          fullName={application.fullName}
          email={application.email}
          isApproved={isApproved}
          hasPassword={application.hasPassword}
          open={linkOpen}
          onOpenChange={setLinkOpen}
          hideTrigger
        />
      ) : null}

      {canAssignMentor ? (
        <MentorAssignmentDialog
          memberId={memberId}
          applicantName={application.fullName}
          applicantEmail={application.email}
          hideTrigger
          open={assignOpen}
          onOpenChange={setAssignOpen}
          mentors={mentors}
        />
      ) : null}
    </div>
  );
}
