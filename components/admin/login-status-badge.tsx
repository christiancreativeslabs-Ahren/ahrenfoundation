import { cn } from "@/lib/utils";
import {
  LOGIN_STATUS_LABELS,
  type LoginStatus,
} from "@/lib/admin/login-status";

const STYLES: Record<LoginStatus, string> = {
  can_log_in: "border-[#00ff9d]/20 bg-[#00ff9d]/10 text-[#00ff9d]",
  no_password: "border-amber-400/25 bg-amber-400/10 text-amber-200",
  email_unverified: "border-orange-400/25 bg-orange-400/10 text-orange-200",
  awaiting_approval: "border-[#00c9ff]/20 bg-[#00c9ff]/10 text-[#00c9ff]",
  no_member: "border-white/10 bg-white/[0.04] text-[#8892b0]",
  deactivated: "border-rose-400/25 bg-rose-500/10 text-rose-200",
};

export function LoginStatusBadge({
  status,
  className,
}: {
  status: LoginStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold",
        STYLES[status],
        className,
      )}
    >
      {LOGIN_STATUS_LABELS[status]}
    </span>
  );
}
