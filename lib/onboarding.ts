export const BUSINESS_CURRENCIES = [
  "NGN",
  "USD",
  "GBP",
  "EUR",
  "KES",
  "ZAR",
  "INR",
  "BRL",
  "IDR",
  "PHP",
] as const;

export const BUSINESS_CATEGORIES = [
  "Retail & E-commerce",
  "Food & Beverage",
  "Beauty & Personal Care",
  "Fashion & Apparel",
  "Health & Pharmacy",
  "Electronics & Gadgets",
  "Home & Furniture",
  "Music & Entertainment",
  "Professional Services",
  "Education & Training",
  "Other",
] as const;

export type BusinessField =
  | "name"
  | "currency"
  | "bankName"
  | "accountNumber"
  | "accountName"
  | "phone"
  | "category"
  | "address";

export type BusinessFieldErrors = Partial<Record<BusinessField, string>>;

export type BusinessOnboardingResult =
  | { ok: true; voiceCode?: string | null; alreadyCompleted?: boolean }
  | { ok: false; errors?: BusinessFieldErrors; formError?: string };
