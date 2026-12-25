import { redirect } from "next/navigation";
import { getCurrentBusiness, getCurrentUser } from "@/lib/auth";
import { BusinessOnboardingForm } from "./form";

export default async function BusinessOnboardingPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const business = await getCurrentBusiness();
  if (business) redirect("/dashboard");

  return <BusinessOnboardingForm />;
}
