import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Tenant lookup by Meta phone_number_id.
 *
 * // ADAPT: Supabase admin client. Replace the query calls with your DB layer.
 *
 * `businesses.whatsapp_phone_number_id` is the tenant key Node-RED receives in
 * Meta's `metadata.phone_number_id`. It must be unique; migration 17 adds a
 * unique partial index to enforce that.
 */

export type ChannelBusiness = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  hours: string | null;
  policies: string | null;
  currency: string;
};

const PROFILE_COLUMNS = "id, name, slug, description, hours, policies, currency";

export async function findBusinessByWhatsAppPhoneId(
  phoneNumberId: string
): Promise<ChannelBusiness | null> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("businesses")
    .select(PROFILE_COLUMNS)
    .eq("whatsapp_phone_number_id", phoneNumberId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as ChannelBusiness | null) ?? null;
}

export type TenantCredentials = {
  id: string;
  whatsapp_access_token: string | null;
  whatsapp_connected: boolean;
};

export async function findTenantCredentials(
  phoneNumberId: string
): Promise<TenantCredentials | null> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("businesses")
    .select("id, whatsapp_access_token, whatsapp_connected")
    .eq("whatsapp_phone_number_id", phoneNumberId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as TenantCredentials | null) ?? null;
}
