// import { redirect } from "next/navigation";
// export default function Join() { redirect("/training/apply"); }

import { redirect } from "next/navigation";

export default function LegacyApplyPage() {
  redirect("/hub/join");
}
