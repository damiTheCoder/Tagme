import { redirect } from "next/navigation";

/**
 * Legacy onboarding entry point. The only supported onboarding flow is the
 * mandatory business form at /onboarding/business.
 */
export default function LegacyOnboardingPage() {
  redirect("/onboarding/business");
}
