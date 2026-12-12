import { notFound } from "next/navigation";
import { ssoEnabled } from "@/lib/launch-flags";
import { SsoLanding } from "@/features/auth/sso-landing";

export default function SsoPage() {
  if (!ssoEnabled) notFound();
  return <SsoLanding />;
}
