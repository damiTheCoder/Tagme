import { redirect } from "next/navigation";
import { getCurrentUser, getCurrentBusiness } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { WhatsAppConnect } from "./whatsapp-client";

export default async function WhatsAppPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const business = await getCurrentBusiness();
  if (!business) redirect("/onboarding/business");

  const supabase = createAdminClient();
  const { data } = await supabase
    .from("businesses")
    .select(
      "whatsapp_connected, whatsapp_phone_number_id, whatsapp_business_account_id, whatsapp_token_updated_at, whatsapp_disconnected_reason"
    )
    .eq("id", business.id)
    .maybeSingle();

  const metaAppId =
    process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID || "";
  const metaConfigId =
    process.env.NEXT_PUBLIC_META_CONFIG_ID ||
    process.env.META_CONFIG_ID ||
    process.env.META_EMBEDDED_SIGNUP_CONFIG_ID ||
    "";
  const graphVersion = process.env.META_GRAPH_VERSION || "v22.0";

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">WhatsApp</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-zinc-400">
          Connect your WhatsApp Business account so customers can browse, order,
          and pay without leaving WhatsApp.
        </p>
      </div>

      <WhatsAppConnect
        businessId={business.id}
        initialConnected={Boolean(data?.whatsapp_connected)}
        initialPhoneNumberId={data?.whatsapp_phone_number_id ?? null}
        initialWabaId={data?.whatsapp_business_account_id ?? null}
        initialConnectedAt={data?.whatsapp_token_updated_at ?? null}
        disconnectedReason={data?.whatsapp_disconnected_reason ?? null}
        metaAppId={metaAppId}
        metaConfigId={metaConfigId}
        graphVersion={graphVersion}
      />
    </div>
  );
}
