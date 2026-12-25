import { NextResponse } from "next/server";
import { createAuthClient } from "@/lib/supabase/server";
import {
  ensureUserProfile,
  isGoogleUser,
  markOnboardingComplete,
  userHasBusiness,
} from "@/lib/users";

export const dynamic = "force-dynamic";

function loginError(requestUrl: string, message: string): NextResponse {
  const url = new URL("/login", requestUrl);
  url.searchParams.set("error", message);
  return NextResponse.redirect(url);
}

/**
 * Google OAuth PKCE callback.
 *
 * Exchanges the one-time code for a Supabase session, creates/refreshes the
 * public.users profile from the Google identity, then sends first-time users
 * to mandatory business onboarding and existing businesses to the dashboard.
 */
export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const oauthError = requestUrl.searchParams.get("error");
  const oauthErrorDescription = requestUrl.searchParams.get("error_description");

  if (oauthError) {
    return loginError(
      request.url,
      oauthErrorDescription || oauthError || "Google sign-in was cancelled."
    );
  }
  if (!code) {
    return loginError(request.url, "Google sign-in did not return an authorization code.");
  }

  // Use the session client (not createClient) so an admin_impersonate cookie
  // cannot bypass cookie session exchange for the real founder login.
  const supabase = await createAuthClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return loginError(
      request.url,
      "We couldn't complete Google sign-in. Please try again."
    );
  }

  const user = data.user ?? (await supabase.auth.getUser()).data.user;
  if (!user) {
    return loginError(
      request.url,
      "We couldn't verify your Google account. Please try again."
    );
  }

  if (!isGoogleUser(user)) {
    await supabase.auth.signOut();
    return loginError(request.url, "Only Google sign-in is supported.");
  }

  try {
    await ensureUserProfile(user);
    const hasBusiness = await userHasBusiness(user.id);
    if (hasBusiness) {
      await markOnboardingComplete(user.id);
    }
    return NextResponse.redirect(
      new URL(hasBusiness ? "/dashboard" : "/onboarding/business", request.url)
    );
  } catch (error) {
    console.error("[auth/callback] profile/onboarding lookup failed:", error);
    return loginError(
      request.url,
      "We couldn't load your account. Please try again."
    );
  }
}
