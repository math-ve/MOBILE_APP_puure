// Filtres créés depuis les abonnements du client.
//
// Une ligne d'abonnement (contrat + variante + selling plan) donne un filtre
// par système d'après public.subscription_product_map (un bundle robinet +
// douche en donne deux). La correspondance se cherche d'abord sur variante ×
// selling plan (export de l'équipe, durée d'une cartouche fournie), sinon sur
// la variante seule (secours : durée = fréquence du contrat ÷ cartouches par
// envoi). La quantité de la ligne divise la durée (plus de stock par envoi).
// Produits absents de la table (kits 2026 et leurs recharges) : le SKU donne
// le système et le nombre de cartouches (règle de nommage KITTAP-SS-T2-2CART,
// T2-12CART-2M, SHOWER-1CART, KITQ9-SS-Q9-3CART-4M…).
// Le client ne donne que la date de sa dernière cartouche ; les filtres créés
// à la main ne sont jamais touchés.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const DAY_MS = 86400000;
// Délai interne paiement → colis reçu (brief produit du 3 nov. 2026), pour pré-remplir la date.
const TRANSIT_DAYS = 15;
const SYSTEMS = ["robinet", "douche", "sous-evier"] as const;
// Premier morceau du SKU → système (anciens et nouveaux produits).
const SKU_SYSTEMS: Record<string, string> = {
  KITTAP: "robinet", T2: "robinet", T2N: "robinet", T2CART: "robinet",
  KITSHOWER: "douche", SHOWER: "douche",
  KITQ9: "sous-evier", Q9: "sous-evier",
};

type Line = {
  variantId: string; sellingPlanId: string; quantity: number; sku: string | null; title: string | null; variantTitle: string | null;
};
type MapRow = { variant_id: string; selling_plan_id: string; system: string; cartridges_per_delivery: number; lifespan_months: number | null; product_title: string | null };
const MAP_COLUMNS = "variant_id, selling_plan_id, system, cartridges_per_delivery, lifespan_months, product_title";

export type FilterProposal = {
  contractId: string;
  variantId: string;
  system: string;
  productTitle: string;
  cartridgesPerDelivery: number;
  frequency: { value: number; unit: string };
  lifespanDays: number;
  suggestedDate: string;
};

export type OrphanFilter = { filterId: string; name: string; system: string; productTitle: string | null };

function frequencyDays(value: number, unit: string): number {
  const u = unit.toLowerCase();
  const per = u.startsWith("year") ? 365 : u.startsWith("month") ? 30.44 : u.startsWith("week") ? 7 : 1;
  return value * per;
}

export function lifespanDays(sub: any, row: MapRow, quantity: number): number {
  const qty = Math.max(1, quantity);
  const days = row.lifespan_months
    ? Number(row.lifespan_months) * 30.44 / qty
    : frequencyDays(Number(sub.frequency_value ?? 0), String(sub.frequency_unit ?? "month")) / (Number(row.cartridges_per_delivery) * qty);
  return Math.min(400, Math.max(14, Math.round(days)));
}

function systemOfSku(sku: string | null): string | null {
  return SKU_SYSTEMS[String(sku ?? "").toUpperCase().split("-")[0]] ?? null;
}

/** Correspondance déduite du SKU (nommage 2026 : système et « nCART » obligatoires). */
function rowFromSku(line: Line): MapRow | null {
  const system = systemOfSku(line.sku);
  const cart = String(line.sku ?? "").toUpperCase().split("-").map((p) => /^(\d+)CART$/.exec(p)).find(Boolean);
  if (!system || !cart || Number(cart[1]) < 1) return null;
  return {
    variant_id: line.variantId, selling_plan_id: "", system,
    cartridges_per_delivery: Number(cart[1]), lifespan_months: null, product_title: line.title,
  };
}

/** Lignes de correspondance d'une ligne d'abonnement : variante × plan, sinon variante seule, sinon le SKU. */
function rowsFor(rows: MapRow[], line: Line): MapRow[] {
  const exact = rows.filter((r) => r.variant_id === line.variantId && r.selling_plan_id === line.sellingPlanId);
  if (exact.length) return exact;
  const variant = rows.filter((r) => r.variant_id === line.variantId && r.selling_plan_id === "");
  if (variant.length) return variant;
  const fromSku = rowFromSku(line);
  return fromSku ? [fromSku] : [];
}

function linesOf(sub: any): Line[] {
  const raw = Array.isArray(sub.contract_details_json) ? sub.contract_details_json : [];
  return raw
    .filter((l: any) => l?.variantId)
    .map((l: any) => ({
      variantId: String(l.variantId),
      sellingPlanId: String(l.sellingPlanId ?? "").replace(/^.*\//, ""),
      quantity: Number(l.quantity ?? 1) || 1,
      sku: l.sku ?? null,
      title: l.title ?? null,
      variantTitle: l.variantTitle ?? null,
    }));
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Date de réception estimée de la dernière commande de ce système. Le kit est
 * commandé sous un SKU KIT… puis Appstle bascule le contrat sur la recharge :
 * on compare donc le système du SKU, pas le SKU exact.
 */
async function suggestedDate(supabase: SupabaseClient, userId: string, sub: any, line: Line, system: string): Promise<string> {
  const today = Date.now();
  const { data: orders } = await supabase.from("orders_cache").select("shopify_created_at, line_items")
    .eq("user_id", userId).order("shopify_created_at", { ascending: false }).limit(50);
  const order = (orders ?? []).find((o: any) => Array.isArray(o.line_items) && o.line_items.some((i: any) =>
    (line.sku && i?.sku === line.sku) || systemOfSku(i?.sku) === system));
  if (order?.shopify_created_at) {
    return isoDate(new Date(Math.min(today, new Date(order.shopify_created_at).getTime() + TRANSIT_DAYS * DAY_MS)));
  }
  // Sinon : dernier renouvellement = prochain paiement − fréquence.
  if (sub.next_billing_date) {
    const last = new Date(`${sub.next_billing_date}T12:00:00Z`).getTime()
      - frequencyDays(Number(sub.frequency_value ?? 0), String(sub.frequency_unit ?? "month")) * DAY_MS;
    if (last < today) return isoDate(new Date(Math.min(today, last + TRANSIT_DAYS * DAY_MS)));
  }
  return isoDate(new Date(today));
}

/** Filtres à créer (lignes d'abonnement sans filtre lié) et filtres liés à un abonnement résilié. */
export async function checkFilters(supabase: SupabaseClient, userId: string) {
  const [{ data: subs }, { data: linked }, { data: dismissed }] = await Promise.all([
    supabase.from("subscriptions_cache")
      .select("appstle_subscription_id, status, frequency_value, frequency_unit, next_billing_date, contract_details_json")
      .eq("user_id", userId),
    supabase.from("filters")
      .select("id, product_name, filter_type, is_active, subscription_contract_id, subscription_variant_id")
      .eq("user_id", userId).not("subscription_contract_id", "is", null),
    supabase.from("filter_sync_dismissals").select("contract_id, variant_id, system").eq("user_id", userId),
  ]);

  const running = (subs ?? []).filter((s: any) => s.status === "active" || s.status === "paused");
  const variantIds = [...new Set(running.flatMap((s: any) => linesOf(s).map((l) => l.variantId)))];
  const { data: mapData } = variantIds.length
    ? await supabase.from("subscription_product_map").select(MAP_COLUMNS).in("variant_id", variantIds)
    : { data: [] as MapRow[] };
  const mapRows = (mapData ?? []) as MapRow[];

  // Déjà traité : un filtre lié (même supprimé depuis) ou un refus du client.
  const key = (c: string, v: string, s: string) => `${c}|${v}|${s}`;
  const handled = new Set<string>([
    ...(linked ?? []).map((f: any) => key(f.subscription_contract_id, f.subscription_variant_id, f.filter_type)),
    ...(dismissed ?? []).map((d: any) => key(d.contract_id, d.variant_id, d.system)),
  ]);

  const proposals: FilterProposal[] = [];
  for (const sub of running) {
    for (const line of linesOf(sub)) {
      for (const m of rowsFor(mapRows, line)) {
        const contractId = String(sub.appstle_subscription_id);
        if (handled.has(key(contractId, line.variantId, m.system))) continue;
        const cartridges = Number(m.cartridges_per_delivery);
        proposals.push({
          contractId,
          variantId: line.variantId,
          system: m.system,
          productTitle: m.product_title ?? line.title ?? "",
          cartridgesPerDelivery: cartridges * line.quantity,
          frequency: { value: Number(sub.frequency_value ?? 0), unit: String(sub.frequency_unit ?? "month") },
          lifespanDays: lifespanDays(sub, m, line.quantity),
          suggestedDate: await suggestedDate(supabase, userId, sub, line, m.system),
        });
      }
    }
  }
  proposals.sort((a, b) => SYSTEMS.indexOf(a.system as any) - SYSTEMS.indexOf(b.system as any));

  const runningIds = new Set(running.map((s: any) => String(s.appstle_subscription_id)));
  const orphans: OrphanFilter[] = (linked ?? [])
    .filter((f: any) => f.is_active && !runningIds.has(String(f.subscription_contract_id)))
    .map((f: any) => {
      const sub = (subs ?? []).find((s: any) => String(s.appstle_subscription_id) === String(f.subscription_contract_id));
      const line = sub ? linesOf(sub).find((l) => l.variantId === f.subscription_variant_id) : null;
      return { filterId: f.id, name: f.product_name, system: f.filter_type, productTitle: line?.title ?? null };
    });

  return { proposals, orphans };
}

/** Crée le filtre lié et son minuteur à partir de la date de la dernière cartouche. */
export async function setupFilter(supabase: SupabaseClient, userId: string, contractId: string, body: Record<string, any>) {
  const variantId = String(body.variantId ?? "");
  const system = String(body.system ?? "");
  const installedAt = String(body.installedAt ?? "");
  const name = String(body.name ?? "").trim().substring(0, 40);
  if (!SYSTEMS.includes(system as any)) return { status: 400, body: { error: "Système invalide" } };
  if (!isPastDate(installedAt)) return { status: 400, body: { error: "Date invalide" } };

  const { data: sub } = await supabase.from("subscriptions_cache")
    .select("frequency_value, frequency_unit, contract_details_json").eq("appstle_subscription_id", contractId).maybeSingle();
  const line = sub ? linesOf(sub).find((l) => l.variantId === variantId) : null;
  const { data: mapData } = await supabase.from("subscription_product_map").select(MAP_COLUMNS).eq("variant_id", variantId);
  const map = line ? rowsFor((mapData ?? []) as MapRow[], line).find((r) => r.system === system) : null;
  if (!sub || !line || !map) return { status: 404, body: { error: "Ligne d'abonnement introuvable" } };

  const { data: existing } = await supabase.from("filters").select("id")
    .eq("user_id", userId).eq("subscription_contract_id", contractId)
    .eq("subscription_variant_id", variantId).eq("filter_type", system).limit(1);
  if (existing?.length) return { status: 409, body: { error: "Filtre déjà créé" } };

  const days = lifespanDays(sub, map, line.quantity);
  const { data: filter, error } = await supabase.from("filters").insert({
    user_id: userId,
    product_name: name || system,
    filter_type: system,
    cartridge_lifespan_days: days,
    is_active: true,
    source: "subscription",
    subscription_contract_id: contractId,
    subscription_variant_id: variantId,
    shopify_product_id: null,
  }).select("id").single();
  if (error) throw error;

  const { error: timerError } = await supabase.from("cartridge_timers").insert({
    user_id: userId,
    filter_id: filter.id,
    started_at: `${installedAt}T12:00:00Z`,
    expected_duration_days: days,
    total_paused_seconds: 0,
    is_active: true,
  });
  if (timerError) throw timerError;
  return { status: 200, body: { success: true, filterId: filter.id, lifespanDays: days } };
}

export async function dismissFilter(supabase: SupabaseClient, userId: string, contractId: string, body: Record<string, any>) {
  const variantId = String(body.variantId ?? "");
  const system = String(body.system ?? "");
  if (!variantId || !SYSTEMS.includes(system as any)) return { status: 400, body: { error: "Ligne invalide" } };
  const { error } = await supabase.from("filter_sync_dismissals")
    .upsert({ user_id: userId, contract_id: contractId, variant_id: variantId, system });
  if (error) throw error;
  return { status: 200, body: { success: true } };
}

/** Abonnement résilié : supprimer le filtre lié, ou le garder comme filtre ordinaire. */
export async function resolveOrphan(supabase: SupabaseClient, userId: string, body: Record<string, any>) {
  const filterId = String(body.filterId ?? "");
  const decision = String(body.decision ?? "");
  if (!/^[0-9a-f-]{36}$/.test(filterId) || !["delete", "keep"].includes(decision)) {
    return { status: 400, body: { error: "Demande invalide" } };
  }
  const { data: filter } = await supabase.from("filters").select("id")
    .eq("id", filterId).eq("user_id", userId).not("subscription_contract_id", "is", null).maybeSingle();
  if (!filter) return { status: 404, body: { error: "Filtre introuvable" } };

  if (decision === "delete") {
    await supabase.from("cartridge_timers").update({ is_active: false }).eq("filter_id", filterId).eq("is_active", true);
    await supabase.from("filters").update({ is_active: false }).eq("id", filterId);
  } else {
    await supabase.from("filters")
      .update({ source: "manual", subscription_contract_id: null, subscription_variant_id: null }).eq("id", filterId);
  }
  return { status: 200, body: { success: true } };
}

function isPastDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T12:00:00Z`).getTime();
  return !isNaN(d) && d <= Date.now() + DAY_MS && d > Date.now() - 400 * DAY_MS;
}
