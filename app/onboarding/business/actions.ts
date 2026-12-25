"use server";

import { redirect } from "next/navigation";
import { createAuthClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureUniqueSlug } from "@/lib/business";
import {
  BUSINESS_CATEGORIES,
  BUSINESS_CURRENCIES,
  type BusinessFieldErrors,
  type BusinessOnboardingResult,
} from "@/lib/onboarding";
import { generateSlug } from "@/lib/slug";
import { ensureUserProfile, markOnboardingComplete } from "@/lib/users";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

export async function completeBusinessOnboarding(
  formData: FormData
): Promise<BusinessOnboardingResult> {
  const name = text(formData, "name");
  const currency = text(formData, "currency");
  const bankName = text(formData, "bankName");
  const accountNumberRaw = text(formData, "accountNumber");
  const accountNumber = accountNumberRaw.replace(/[\s-]/g, "");
  const accountName = text(formData, "accountName");
  const phone = text(formData, "phone");
  const category = text(formData, "category");
  const address = text(formData, "address");

  const errors: BusinessFieldErrors = {};

  if (!name) {
    errors.name = "Business name is required.";
  } else if (name.length > 120) {
    errors.name = "Business name must be 120 characters or fewer.";
  }

  if (!currency) {
    errors.currency = "Select a currency.";
  } else if (!(BUSINESS_CURRENCIES as readonly string[]).includes(currency)) {
    errors.currency = "Select a valid currency.";
  }

  if (!bankName) {
    errors.bankName = "Bank name is required.";
  } else if (bankName.length > 120) {
    errors.bankName = "Bank name must be 120 characters or fewer.";
  }

  if (!accountNumberRaw) {
    errors.accountNumber = "Account number is required.";
  } else if (!/^\d{6,20}$/.test(accountNumber)) {
    errors.accountNumber = "Enter a valid account number (6–20 digits).";
  }

  if (!accountName) {
    errors.accountName = "Account name is required.";
  } else if (accountName.length > 120) {
    errors.accountName = "Account name must be 120 characters or fewer.";
  }

  if (phone) {
    const digits = phone.replace(/\D/g, "");
    if (
      !/^\+?[0-9\s().-]{7,20}$/.test(phone) ||
      digits.length < 7 ||
      digits.length > 15
    ) {
      errors.phone = "Enter a valid phone number (7–15 digits).";
    }
  }

  if (!category) {
    errors.category = "Select a business category.";
  } else if (!(BUSINESS_CATEGORIES as readonly string[]).includes(category)) {
    errors.category = "Select a valid business category.";
  }

  if (address.length > 300) {
    errors.address = "Address must be 300 characters or fewer.";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const supabase = await createAuthClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  try {
    await ensureUserProfile(user);
  } catch (error) {
    console.error("[onboarding/business] profile sync failed:", error);
    return {
      ok: false,
      formError: "We couldn't load your profile. Please try again.",
    };
  }

  const { data: existing, error: existingError } = await supabase
    .from("businesses")
    .select("id")
    .eq("owner_id", user.id)
    .limit(1)
    .maybeSingle();

  if (existingError) {
    console.error("[onboarding/business] existing business lookup failed:", existingError);
    return {
      ok: false,
      formError: "We couldn't check your business profile. Please try again.",
    };
  }

  if (existing) {
    try {
      await markOnboardingComplete(user.id);
    } catch (error) {
      console.error("[onboarding/business] onboarding flag update failed:", error);
    }
    return { ok: true, alreadyCompleted: true };
  }

  let slug: string;
  try {
    const base = generateSlug(name) || "business";
    slug = await ensureUniqueSlug(base);
  } catch (error) {
    console.error("[onboarding/business] slug generation failed:", error);
    return {
      ok: false,
      formError: "We couldn't prepare your business page. Please try again.",
    };
  }

  const { data: inserted, error: insertError } = await supabase
    .from("businesses")
    .insert({
      owner_id: user.id,
      user_id: user.id,
      name,
      slug,
      currency,
      bank_name: bankName,
      bank_account_number: accountNumber,
      account_number: accountNumber,
      account_name: accountName,
      phone: phone || null,
      category,
      address: address || null,
    })
    .select("id, voice_code")
    .single();

  if (insertError || !inserted) {
    console.error("[onboarding/business] business insert failed:", insertError);
    return {
      ok: false,
      formError: "We couldn't create your business. Please try again.",
    };
  }

  try {
    await markOnboardingComplete(user.id);
  } catch (error) {
    console.error("[onboarding/business] onboarding flag update failed:", error);
    // Roll back the partial profile so the user can retry cleanly.
    const admin = createAdminClient();
    await admin.from("businesses").delete().eq("id", inserted.id);
    return {
      ok: false,
      formError: "We couldn't finish setting up your account. Please try again.",
    };
  }

  return {
    ok: true,
    voiceCode: (inserted.voice_code as string | null) ?? null,
  };
}
