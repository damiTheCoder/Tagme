import { AuthCard, AuthFooterLink } from "../auth-card";
import { GoogleAuthButton } from "../google-auth-button";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const params = await searchParams;
  const initialError = typeof params.error === "string" ? params.error : null;

  return (
    <AuthCard
      title="Welcome back"
      subtitle="Log in with Google to manage your shop"
      footer={
        <>
          Don&apos;t have an account? <AuthFooterLink href="/signup" label="Sign up" />
        </>
      }
    >
      <GoogleAuthButton initialError={initialError} />
    </AuthCard>
  );
}
