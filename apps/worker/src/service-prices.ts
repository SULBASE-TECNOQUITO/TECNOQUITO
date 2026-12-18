import { z } from "zod";

const rate = z.object({
  enabled: z.boolean(),
  cents: z.number().int().min(0).max(99999999).nullable(),
});
const rates = z.record(z.string().regex(/^[a-z0-9-]{1,100}$/), rate)
  .refine((entries) => Object.keys(entries).length <= 500);
export const servicePricesSchema = z.object({ enabled: z.boolean(), provinces: rates, cantons: rates });
type ServicePrices = z.infer<typeof servicePricesSchema>;

export async function loadServicePrices(db: D1Database): Promise<ServicePrices> {
  const row = await db.prepare("select settings from service_prices where id = 1").first<{ settings: string }>();
  return row ? servicePricesSchema.parse(JSON.parse(row.settings)) : { enabled: false, provinces: {}, cantons: {} };
}

export function servicePriceForLocation(settings: ServicePrices, provinceId: string, cantonId: string) {
  const province = settings.provinces[provinceId];
  const canton = settings.cantons[cantonId];
  if (!settings.enabled || !province?.enabled || canton?.enabled === false) return null;
  return canton?.cents ?? province.cents;
}
