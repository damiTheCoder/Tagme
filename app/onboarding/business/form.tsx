"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  BUSINESS_CATEGORIES,
  BUSINESS_CURRENCIES,
  type BusinessField,
  type BusinessFieldErrors,
} from "@/lib/onboarding";
import { cn } from "@/lib/utils";
import { completeBusinessOnboarding } from "./actions";

type FormValues = Record<BusinessField, string>;

const INITIAL_VALUES: FormValues = {
  name: "",
  currency: "NGN",
  bankName: "",
  accountNumber: "",
  accountName: "",
  phone: "",
  category: "",
  address: "",
};

const INPUT_CLASS =
  "h-11 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-900 outline-none transition placeholder:text-zinc-400 focus:border-[#0866FF] focus:ring-2 focus:ring-[#0866FF]/15 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100";

function Field({
  id,
  label,
  hint,
  error,
  children,
  className,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
        {label}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-zinc-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

export function BusinessOnboardingForm() {
  const [values, setValues] = useState<FormValues>(INITIAL_VALUES);
  const [errors, setErrors] = useState<BusinessFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState<{ voiceCode?: string | null } | null>(null);

  useEffect(() => {
    if (!success) return;
    const timer = window.setTimeout(() => {
      window.location.assign("/dashboard");
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [success]);

  function update(field: BusinessField, value: string) {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (formError) setFormError(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || success) return;

    setErrors({});
    setFormError(null);
    setLoading(true);

    const formData = new FormData();
    (Object.keys(values) as BusinessField[]).forEach((field) => {
      formData.set(field, values[field]);
    });

    try {
      const result = await completeBusinessOnboarding(formData);
      if (result.ok) {
        setSuccess({ voiceCode: result.voiceCode });
        setLoading(false);
        return;
      }
      setErrors(result.errors ?? {});
      setFormError(result.formError ?? null);
      setLoading(false);
    } catch (error) {
      if (error instanceof Error && error.message.includes("NEXT_REDIRECT")) {
        throw error;
      }
      setFormError(
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again."
      );
      setLoading(false);
    }
  }

  if (success) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top,#eaf2ff_0%,#f7f9fc_45%,#ffffff_100%)] px-4 py-10 dark:bg-zinc-950">
        <div className="w-full max-w-md rounded-3xl border border-zinc-200/80 bg-white/90 p-8 text-center shadow-[0_16px_50px_rgba(15,23,42,0.08)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/90">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h1 className="mt-5 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Your business is ready!
          </h1>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            {success.voiceCode
              ? `Your unique 4-digit voice code is ${success.voiceCode}. Customers can use it when they call.`
              : "Your business profile has been saved."}
          </p>
          <div className="mt-6 flex items-center justify-center gap-2 text-sm font-medium text-zinc-700 dark:text-zinc-300">
            <span
              aria-hidden="true"
              className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-300 border-t-[#0866FF]"
            />
            Taking you to your dashboard…
          </div>
          <Link
            href="/dashboard"
            className="mt-4 inline-block text-sm font-medium text-[#0866FF] hover:underline"
          >
            Go to dashboard now
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen justify-center bg-[radial-gradient(circle_at_top,#eaf2ff_0%,#f7f9fc_45%,#ffffff_100%)] px-4 py-8 dark:bg-zinc-950 sm:py-12">
      <div className="w-full max-w-2xl">
        <div className="mb-6 flex flex-col items-center text-center">
          <Image
            src="/tagly.png"
            alt="Tagly logo"
            width={56}
            height={56}
            className="h-14 w-14 rounded-xl object-contain"
            priority
          />
          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.18em] text-[#0866FF]">
            One last step
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 sm:text-3xl">
            Set up your business
          </h1>
          <p className="mt-2 max-w-md text-sm text-zinc-600 dark:text-zinc-400">
            Add your business and settlement account to unlock your dashboard. This step is required
            before you can start taking orders.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="rounded-3xl border border-zinc-200/80 bg-white/90 p-6 shadow-[0_16px_50px_rgba(15,23,42,0.08)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/90 sm:p-8"
        >
          <div className="space-y-6">
            <section className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Business details
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  This is how customers will see and reach your shop.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="name" label="Business name *" error={errors.name}>
                  <input
                    id="name"
                    name="name"
                    type="text"
                    required
                    autoFocus
                    autoComplete="organization"
                    placeholder="e.g. DamiCo Foods"
                    value={values.name}
                    onChange={(e) => update("name", e.target.value)}
                    aria-invalid={Boolean(errors.name)}
                    aria-describedby={errors.name ? "name-error" : undefined}
                    className={cn(INPUT_CLASS, errors.name && "border-red-400 focus:border-red-500 focus:ring-red-100")}
                  />
                </Field>

                <Field id="currency" label="Currency *" error={errors.currency}>
                  <select
                    id="currency"
                    name="currency"
                    required
                    value={values.currency}
                    onChange={(e) => update("currency", e.target.value)}
                    aria-invalid={Boolean(errors.currency)}
                    aria-describedby={errors.currency ? "currency-error" : undefined}
                    className={cn(INPUT_CLASS, errors.currency && "border-red-400 focus:border-red-500 focus:ring-red-100")}
                  >
                    {BUSINESS_CURRENCIES.map((currency) => (
                      <option key={currency} value={currency}>
                        {currency}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="category" label="Category / industry *" error={errors.category}>
                  <select
                    id="category"
                    name="category"
                    required
                    value={values.category}
                    onChange={(e) => update("category", e.target.value)}
                    aria-invalid={Boolean(errors.category)}
                    aria-describedby={errors.category ? "category-error" : undefined}
                    className={cn(INPUT_CLASS, errors.category && "border-red-400 focus:border-red-500 focus:ring-red-100")}
                  >
                    <option value="" disabled>
                      Select a category
                    </option>
                    {BUSINESS_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field
                  id="phone"
                  label="Business phone"
                  hint="Optional, but recommended for WhatsApp and voice orders."
                  error={errors.phone}
                >
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="+234 801 234 5678"
                    value={values.phone}
                    onChange={(e) => update("phone", e.target.value)}
                    aria-invalid={Boolean(errors.phone)}
                    aria-describedby={errors.phone ? "phone-error" : "phone-hint"}
                    className={cn(INPUT_CLASS, errors.phone && "border-red-400 focus:border-red-500 focus:ring-red-100")}
                  />
                </Field>
              </div>

              <Field
                id="address"
                label="Business address"
                hint="Optional. Helps customers find you and builds trust."
                error={errors.address}
              >
                <textarea
                  id="address"
                  name="address"
                  rows={2}
                  autoComplete="street-address"
                  placeholder="e.g. 12 Market Road, Lagos"
                  value={values.address}
                  onChange={(e) => update("address", e.target.value)}
                  aria-invalid={Boolean(errors.address)}
                  aria-describedby={errors.address ? "address-error" : "address-hint"}
                  className={cn(
                    INPUT_CLASS,
                    "h-auto min-h-16 resize-y py-2.5",
                    errors.address && "border-red-400 focus:border-red-500 focus:ring-red-100"
                  )}
                />
              </Field>
            </section>

            <div className="h-px bg-zinc-100 dark:bg-zinc-800" />

            <section className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Settlement account
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Required so you can receive customer payments. All three fields are mandatory.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="bankName" label="Bank name *" error={errors.bankName}>
                  <input
                    id="bankName"
                    name="bankName"
                    type="text"
                    required
                    placeholder="e.g. Access Bank"
                    value={values.bankName}
                    onChange={(e) => update("bankName", e.target.value)}
                    aria-invalid={Boolean(errors.bankName)}
                    aria-describedby={errors.bankName ? "bankName-error" : undefined}
                    className={cn(INPUT_CLASS, errors.bankName && "border-red-400 focus:border-red-500 focus:ring-red-100")}
                  />
                </Field>

                <Field id="accountName" label="Account name *" error={errors.accountName}>
                  <input
                    id="accountName"
                    name="accountName"
                    type="text"
                    required
                    placeholder="Name on the bank account"
                    value={values.accountName}
                    onChange={(e) => update("accountName", e.target.value)}
                    aria-invalid={Boolean(errors.accountName)}
                    aria-describedby={errors.accountName ? "accountName-error" : undefined}
                    className={cn(INPUT_CLASS, errors.accountName && "border-red-400 focus:border-red-500 focus:ring-red-100")}
                  />
                </Field>
              </div>

              <Field id="accountNumber" label="Account number *" error={errors.accountNumber}>
                <input
                  id="accountNumber"
                  name="accountNumber"
                  type="text"
                  required
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="e.g. 0123456789"
                  value={values.accountNumber}
                  onChange={(e) => update("accountNumber", e.target.value)}
                  aria-invalid={Boolean(errors.accountNumber)}
                  aria-describedby={errors.accountNumber ? "accountNumber-error" : undefined}
                  className={cn(
                    INPUT_CLASS,
                    "tracking-wide",
                    errors.accountNumber && "border-red-400 focus:border-red-500 focus:ring-red-100"
                  )}
                />
              </Field>
            </section>
          </div>

          {formError && (
            <p
              role="alert"
              className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
            >
              {formError}
            </p>
          )}

          <div className="mt-6">
            <Button
              type="submit"
              disabled={loading}
              className="h-11 w-full text-sm font-semibold"
            >
              {loading ? (
                <>
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                  />
                  Creating your business…
                </>
              ) : (
                "Create business & continue"
              )}
            </Button>
            <p className="mt-3 text-center text-xs text-zinc-500">
              A unique 4-digit voice code is generated automatically for your business.
            </p>
          </div>
        </form>
      </div>
    </main>
  );
}
