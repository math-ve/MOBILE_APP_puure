// Filtres proposés depuis les achats ponctuels (commandes sans abonnement).
//
// Source : orders_cache (commandes Shopify du client, avec le SKU de chaque
// ligne). Une proposition par système, tirée de la commande la plus récente des
// 12 derniers mois, sauf si le système est déjà couvert : abonnement en cours,
// filtre actif du même type (même ajouté à la main), filtre déjà créé depuis
// cette commande ou refus du client.
//
// Durée d'une recharge : le site demande la taille du foyer mais ne la transmet
// pas à la commande. On prend la durée de l'export quand le SKU n'en a qu'une
// (subscription_product_map), sinon celle d'un pack 1 an (…-6CART-4M : 12 mois
// ÷ recharges). Quand elle dépend du foyer (pack 2 recharges, même SKU pour
// tous), l'app pose la question et choisit parmi lifespanOptions.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { cartridgesOfSku, systemOfSku } from "../_shared/productMap.ts";

const DAY_MS = 86400000;
const MONTH_DAYS = 30.44;
// Délai interne paiement → colis reçu, comme pour les abonnements.
const TRANSIT_DAYS = 15;
const LOOKBACK_DAYS = 365;
const EXCLUDED_STATUSES = ["cancelled", "refunded", "returned"];
// Identifiant tel que stocké dans orders_cache (gid://shopify/Order/123).
const ORDER_ID = /^gid:\/\/shopify\/Order\/\d+$/;

export type Household = "solo" | "family" | "large";

// Durée d'une recharge (mois) par foyer, d'après l'export : repli pour les SKU absents de la table.
const DEFAULT_MONTHS: Record<string, Record<Household, number>> = {
  robinet: { solo: 3, family: 2, large: 1 },
  douche: { solo: 6, family: 4, large: 2 },
  "sous-evier": { solo: 6, family: 4, large: 2 },
  gourde: { solo: 2, family: 2, large: 2 },
};

export type OrderLine = { sku: string; title: string; quantity: number; system: string; cartridges: number };

type Lifespan = { days: number; options: Record<Household, number> | null };

const toDays = (months: number) => Math.min(400, Math.max(14, Math.round(months * MONTH_DAYS)));

/** Lignes d'une commande reliées à un système (SKU reconnu, nombre de recharges connu). */
export function orderLines(order: any): OrderLine[] {
  const items = Array.isArray(order?.line_items) ? order.line_items : [];
  return items.flatMap((i: any) => {
    const sku = String(i?.sku ?? "").trim();
    const system = systemOfSku(sku);
    const cartridges = cartridgesOfSku(sku);
    if (!system || !cartridges) return [];
    return [{ sku, title: String(i?.title ?? ""), quantity: Number(i?.quantity ?? 1) || 1, system, cartridges }];
  });
}

/**
 * Durée d'une recharge pour ce SKU : celle de l'export si elle ne dépend pas du
 * foyer, sinon les trois durées (la plus longue = 1 personne).
 */
async function lifespanFor(supabase: SupabaseClient, sku: string, system: string): Promise<Lifespan> {
  const { data } = await supabase.from("subscription_product_map")
    .select("lifespan_months").eq("sku", sku).eq("system", system).not("lifespan_months", "is", null);
  const months: number[] = [...new Set<number>((data ?? []).map((r: any) => Number(r.lifespan_months)).filter((m: number) => m > 0))]
    .sort((a, b) => b - a);
  if (months.length === 1) return { days: toDays(months[0]), options: null };
  // Pack 1 an des produits 2026 (…-4CART-6M, KITSHOWER-SHOWER-3CART-4M) : 12 mois ÷ nombre de recharges.
  const yearPack = yearPackMonths(sku);
  if (yearPack) return { days: toDays(yearPack), options: null };
  // Sinon la durée dépend du foyer : table standard de l'export.
  const { solo, family, large } = DEFAULT_MONTHS[system] ?? DEFAULT_MONTHS.robinet;
  if (solo === family && family === large) return { days: toDays(solo), options: null };
  return { days: toDays(solo), options: { solo: toDays(solo), family: toDays(family), large: toDays(large) } };
}

// Préfixes du nommage 2026, où « -nM » final marque un pack 1 an (T2CART-2CART-6M, ancien nommage, est un plan 6 mois).
const YEAR_PACK_PREFIXES = ["KITTAP", "KITSHOWER", "KITQ9", "T2", "T2N", "T2PF", "T2NPF", "SHOWER", "Q9"];

function yearPackMonths(sku: string): number | null {
  const parts = sku.toUpperCase().split("-");
  if (!YEAR_PACK_PREFIXES.includes(parts[0]) || !/^\d+M$/.test(parts[parts.length - 1])) return null;
  const carts = cartridgesOfSku(sku);
  return carts ? 12 / carts : null;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export const orderKey = (orderId: string) => `order:${orderId}`;

type Context = {
  /** Systèmes que l'app sait afficher. */
  systems: string[];
  /** Systèmes déjà couverts par un abonnement en cours. */
  subscribed: Set<string>;
};

/** Propositions de filtres issues des commandes (même forme que celles des abonnements). */
export async function orderProposals(supabase: SupabaseClient, userId: string, ctx: Context) {
  const since = new Date(Date.now() - LOOKBACK_DAYS * DAY_MS).toISOString();
  const [{ data: orders }, { data: filters }, { data: dismissed }] = await Promise.all([
    supabase.from("orders_cache").select("shopify_order_id, order_number, status, line_items, shopify_created_at")
      .eq("user_id", userId).gte("shopify_created_at", since).order("shopify_created_at", { ascending: false }),
    supabase.from("filters").select("filter_type, is_active, shopify_order_id").eq("user_id", userId),
    supabase.from("filter_sync_dismissals").select("contract_id, system").eq("user_id", userId).like("contract_id", "order:%"),
  ]);

  const owned = new Set((filters ?? []).filter((f: any) => f.is_active).map((f: any) => f.filter_type));
  const fromOrder = new Set((filters ?? []).filter((f: any) => f.shopify_order_id).map((f: any) => `${f.shopify_order_id}|${f.filter_type}`));
  const refused = new Set((dismissed ?? []).map((d: any) => `${d.contract_id}|${d.system}`));

  const proposals: any[] = [];
  const seen = new Set<string>();
  for (const order of orders ?? []) {
    if (EXCLUDED_STATUSES.includes(String(order.status))) continue;
    const orderId = String(order.shopify_order_id);
    for (const line of orderLines(order)) {
      // Une proposition par système, depuis la commande la plus récente.
      if (seen.has(line.system)) continue;
      seen.add(line.system);
      if (!ctx.systems.includes(line.system) || ctx.subscribed.has(line.system) || owned.has(line.system)) continue;
      if (fromOrder.has(`${orderId}|${line.system}`) || refused.has(`${orderKey(orderId)}|${line.system}`)) continue;
      const best = orderLines(order).filter((l) => l.system === line.system)
        .sort((a, b) => b.cartridges * b.quantity - a.cartridges * a.quantity)[0];
      const life = await lifespanFor(supabase, best.sku, best.system);
      const received = new Date(order.shopify_created_at).getTime() + TRANSIT_DAYS * DAY_MS;
      proposals.push({
        contractId: orderKey(orderId),
        variantId: "",
        system: best.system,
        productTitle: best.title,
        cartridgesPerDelivery: best.cartridges * best.quantity,
        frequency: { value: 0, unit: "once" },
        lifespanDays: life.days,
        suggestedDate: isoDate(new Date(Math.min(Date.now(), received))),
        source: "order",
        orderId,
        orderNumber: order.order_number ?? null,
        orderDate: isoDate(new Date(order.shopify_created_at)),
        lifespanOptions: life.options,
      });
    }
  }
  return proposals;
}

/** Crée le filtre et son minuteur depuis une commande du client. */
export async function setupOrderFilter(supabase: SupabaseClient, userId: string, body: Record<string, any>) {
  const orderId = String(body.orderId ?? "");
  const system = String(body.system ?? "");
  const installedAt = String(body.installedAt ?? "");
  const household = String(body.household ?? "");
  const name = String(body.name ?? "").trim().substring(0, 40);
  if (!ORDER_ID.test(orderId) || !DEFAULT_MONTHS[system]) return { status: 400, body: { error: "Ligne invalide" } };
  if (!isPastDate(installedAt)) return { status: 400, body: { error: "Date invalide" } };

  const { data: order } = await supabase.from("orders_cache").select("line_items")
    .eq("user_id", userId).eq("shopify_order_id", orderId).maybeSingle();
  const line = order ? orderLines(order).filter((l) => l.system === system)
    .sort((a, b) => b.cartridges * b.quantity - a.cartridges * a.quantity)[0] : null;
  if (!line) return { status: 404, body: { error: "Commande introuvable" } };

  const { data: existing } = await supabase.from("filters").select("id")
    .eq("user_id", userId).eq("shopify_order_id", orderId).eq("filter_type", system).limit(1);
  if (existing?.length) return { status: 409, body: { error: "Filtre déjà créé" } };

  const life = await lifespanFor(supabase, line.sku, system);
  const days = life.options ? (life.options[household as Household] ?? life.days) : life.days;
  const { data: filter, error } = await supabase.from("filters").insert({
    user_id: userId,
    product_name: name || system,
    filter_type: system,
    cartridge_lifespan_days: days,
    is_active: true,
    source: "order",
    shopify_order_id: orderId,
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

export async function dismissOrderFilter(supabase: SupabaseClient, userId: string, body: Record<string, any>) {
  const orderId = String(body.orderId ?? "");
  const system = String(body.system ?? "");
  if (!ORDER_ID.test(orderId) || !DEFAULT_MONTHS[system]) return { status: 400, body: { error: "Ligne invalide" } };
  const { error } = await supabase.from("filter_sync_dismissals")
    .upsert({ user_id: userId, contract_id: orderKey(orderId), variant_id: "", system });
  if (error) throw error;
  return { status: 200, body: { success: true } };
}

function isPastDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T12:00:00Z`).getTime();
  return !isNaN(d) && d <= Date.now() + DAY_MS && d > Date.now() - 400 * DAY_MS;
}
