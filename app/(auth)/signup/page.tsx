import { AuthCard, AuthFooterLink } from "../auth-card";
import { GoogleAuthButton } from "../google-auth-button";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const params = await searchParams;
  const initialError = typeof params.error === "string" ? params.error : null;

  return (
    <AuthCard
      title="Create your shop"
      subtitle="Continue with Google to start selling with Tagly"
      footer={
        <>
          Already have an account? <AuthFooterLink href="/login" label="Log in" />
        </>
      }
    >
      <GoogleAuthButton initialError={initialError} />
    </AuthCard>
  );
}
