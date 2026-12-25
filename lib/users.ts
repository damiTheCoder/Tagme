import "server-only";

import type { User } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

export type AppUser = {
  id: string;
  google_id: string | null;
  email: string | null;
  name: string | null;
  avatar_url: string | null;
  onboarding_completed: boolean;
};

export type GoogleProfile = {
  googleId: string | null;
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
};

const USER_COLUMNS =
  "id, google_id, email, name, avatar_url, onboarding_completed";

function pickString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed) return trimmed;
    }
  }
  return null;
}

export function isGoogleUser(user: User): boolean {
  const provider = user.app_metadata?.provider;
  if (provider === "google") return true;
  return Boolean(user.identities?.some((identity) => identity.provider === "google"));
}

export function extractGoogleProfile(user: User): GoogleProfile {
  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const googleIdentity = user.identities?.find((identity) => identity.provider === "google");
  const identityData = (googleIdentity?.identity_data ?? {}) as Record<string, unknown>;

  const email = pickString(user.email, metadata.email, identityData.email);
  const name =
    pickString(
      metadata.full_name,
      metadata.name,
      identityData.full_name,
      identityData.name
    ) ?? (email ? email.split("@")[0] : null);
  const avatarUrl = pickString(
    metadata.avatar_url,
    metadata.picture,
    identityData.avatar_url,
    identityData.picture
  );

  const googleId = isGoogleUser(user)
    ? pickString(
        identityData.sub,
        googleIdentity?.id,
        metadata.sub,
        metadata.provider_id
      )
    : null;

  return { googleId, email, name, avatarUrl };
}

function throwIfError(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

/**
 * Create or refresh the public.users row from Supabase's Google identity.
 * Idempotent; never clears existing profile values.
 */
export async function ensureUserProfile(user: User): Promise<AppUser> {
  const admin = createAdminClient();
  const googleProfile = extractGoogleProfile(user);
  const now = new Date().toISOString();

  const { data: existing, error: existingError } = await admin
    .from("users")
    .select(USER_COLUMNS)
    .eq("id", user.id)
    .maybeSingle();
  throwIfError(existingError);

  if (existing) {
    const updates: Record<string, unknown> = {};
    if (googleProfile.googleId && googleProfile.googleId !== existing.google_id) {
      updates.google_id = googleProfile.googleId;
    }
    if (googleProfile.email && googleProfile.email !== existing.email) {
      updates.email = googleProfile.email;
    }
    if (googleProfile.name && googleProfile.name !== existing.name) {
      updates.name = googleProfile.name;
    }
    if (googleProfile.avatarUrl && googleProfile.avatarUrl !== existing.avatar_url) {
      updates.avatar_url = googleProfile.avatarUrl;
    }

    if (Object.keys(updates).length === 0) {
      return existing as AppUser;
    }

    const { data, error } = await admin
      .from("users")
      .update({ ...updates, updated_at: now })
      .eq("id", user.id)
      .select(USER_COLUMNS)
      .single();
    throwIfError(error);
    return data as AppUser;
  }

  const insertPayload = {
    id: user.id,
    google_id: googleProfile.googleId,
    email: googleProfile.email,
    name: googleProfile.name,
    avatar_url: googleProfile.avatarUrl,
  };

  const { data, error } = await admin
    .from("users")
    .insert(insertPayload)
    .select(USER_COLUMNS)
    .single();

  if (error?.code === "23505") {
    // The auth.users trigger may have inserted the profile first; merge into it.
    const retry = await admin
      .from("users")
      .update({ ...insertPayload, updated_at: now })
      .eq("id", user.id)
      .select(USER_COLUMNS)
      .single();
    throwIfError(retry.error);
    return retry.data as AppUser;
  }
  throwIfError(error);
  return data as AppUser;
}

export async function markOnboardingComplete(userId: string): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin
    .from("users")
    .update({ onboarding_completed: true, updated_at: new Date().toISOString() })
    .eq("id", userId);
  throwIfError(error);
}

export async function userHasBusiness(userId: string): Promise<boolean> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("businesses")
    .select("id")
    .or(`owner_id.eq.${userId},user_id.eq.${userId}`)
    .limit(1)
    .maybeSingle();
  throwIfError(error);
  return Boolean(data);
}
