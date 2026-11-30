// Correspondance « ligne d'abonnement → filtre » et suivi des produits que
// l'app ne sait pas relier à un filtre (table unrecognized_skus, traitée dans
// l'admin). Partagé par subscription-api (filters-check) et le cron
// sync-subscriptions-daily (recompte complet + e-mail de récap).
//
// Une ligne se relie d'abord sur variante × selling plan, sinon sur la variante
// seule (public.subscription_product_map), sinon sur le SKU (nommage 2026 :
// système et « nCART » obligatoires, ex. KITTAP-SS-T2-2CART, T2-12CART-2M,
// SHOWER-1CART, KITQ9-SS-Q9-3CART-4M).

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

// Premier morceau du SKU → système (anciens et nouveaux produits ; PF = sans plastique).
const SKU_SYSTEMS: Record<string, string> = {
  KITTAP: "robinet", T2: "robinet", T2N: "robinet", T2CART: "robinet", T2PF: "robinet", T2NPF: "robinet",
  KITSHOWER: "douche", SHOWER: "douche",
  KITQ9: "sous-evier", Q9: "sous-evier",
  FILTERBOTTLE: "gourde", BOTTLEREFILL: "gourde",
};

export type Line = {
  variantId: string; sellingPlanId: string; quantity: number; sku: string | null; title: string | null; variantTitle: string | null;
};
export type MapRow = { variant_id: string; selling_plan_id: string; system: string; cartridges_per_delivery: number; lifespan_months: number | null; product_title: string | null };
export const MAP_COLUMNS = "variant_id, selling_plan_id, system, cartridges_per_delivery, lifespan_months, product_title";

export function systemOfSku(sku: string | null): string | null {
  return SKU_SYSTEMS[String(sku ?? "").toUpperCase().split("-")[0]] ?? null;
}

/**
 * Correspondance déduite du SKU (nommage 2026 : système et « nCART » obligatoires ;
 * gourde : « nREFILL », ou nombre seul en fin de BOTTLEREFILL-ADV-3).
 */
export function cartridgesOfSku(sku: string | null): number | null {
  const parts = String(sku ?? "").toUpperCase().split("-");
  const cart = parts.map((p) => /^(\d+)(?:CART|REFILLS?)$/.exec(p)).find(Boolean)
    ?? (parts[0] === "BOTTLEREFILL" ? /^(\d+)$/.exec(parts[parts.length - 1]) : null);
  return cart && Number(cart[1]) >= 1 ? Number(cart[1]) : null;
}

function rowFromSku(line: Line): MapRow | null {
  const system = systemOfSku(line.sku);
  const carts = cartridgesOfSku(line.sku);
  if (!system || !carts) return null;
  return {
    variant_id: line.variantId, selling_plan_id: "", system,
    cartridges_per_delivery: carts, lifespan_months: null, product_title: line.title,
  };
}

/** Lignes de correspondance d'une ligne d'abonnement : variante × plan, sinon variante seule, sinon le SKU. */
export function rowsFor(rows: MapRow[], line: Line): MapRow[] {
  const exact = rows.filter((r) => r.variant_id === line.variantId && r.selling_plan_id === line.sellingPlanId);
  if (exact.length) return exact;
  const variant = rows.filter((r) => r.variant_id === line.variantId && r.selling_plan_id === "");
  if (variant.length) return variant;
  const fromSku = rowFromSku(line);
  return fromSku ? [fromSku] : [];
}

export function linesOf(sub: any): Line[] {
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

const isRunning = (s: any) => s.status === "active" || s.status === "paused";

type Unknown = { line: Line; plans: Set<string>; contracts: Set<string>; customers: Set<string> };

/** Produits des abonnements en cours qu'aucune règle ne relie à un filtre, regroupés par variante. */
function unknownLines(subs: any[], mapRows: MapRow[]): Map<string, Unknown> {
  const found = new Map<string, Unknown>();
  for (const sub of subs.filter(isRunning)) {
    for (const line of linesOf(sub)) {
      if (rowsFor(mapRows, line).length) continue;
      const u = found.get(line.variantId)
        ?? { line, plans: new Set<string>(), contracts: new Set<string>(), customers: new Set<string>() };
      if (line.sellingPlanId) u.plans.add(line.sellingPlanId);
      u.contracts.add(String(sub.appstle_subscription_id));
      if (sub.user_id) u.customers.add(String(sub.user_id));
      found.set(line.variantId, u);
    }
  }
  return found;
}

const rowOf = (u: Unknown) => ({
  variant_id: u.line.variantId,
  sku: u.line.sku,
  product_title: u.line.title,
  variant_title: u.line.variantTitle,
  selling_plan_ids: [...u.plans],
  contracts: u.contracts.size,
  customers: u.customers.size,
});

/** filters-check : signale les produits inconnus d'un client (le cron refait les comptes chaque nuit). */
export async function recordUnrecognized(supabase: SupabaseClient, subs: any[], mapRows: MapRow[]) {
  const rows = [...unknownLines(subs, mapRows).values()].map(rowOf);
  if (!rows.length) return;
  const { error } = await supabase.from("unrecognized_skus").upsert(rows, { onConflict: "variant_id", ignoreDuplicates: true });
  if (error) console.warn("unrecognized_skus:", error.message);
}

export type UnrecognizedRow = ReturnType<typeof rowOf>;

/**
 * Cron : recompte complet sur tous les abonnements en cours. Les produits
 * toujours inconnus sont mis à jour (un produit « résolu » qui réapparaît est
 * rouvert, un produit ignoré le reste) ; ceux qui ne le sont plus passent en
 * « résolu ». Renvoie les produits à signaler par e-mail (ouverts, jamais signalés).
 */
export async function scanUnrecognized(supabase: SupabaseClient): Promise<UnrecognizedRow[]> {
  const subs: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("subscriptions_cache")
      .select("appstle_subscription_id, user_id, status, contract_details_json")
      .in("status", ["active", "paused"]).range(from, from + 999);
    if (error) throw error;
    subs.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  const { data: mapData, error: mapError } = await supabase.from("subscription_product_map").select(MAP_COLUMNS);
  if (mapError) throw mapError;
  const { data: known, error: knownError } = await supabase.from("unrecognized_skus")
    .select("variant_id, status, resolution, resolved_at, resolved_by, notified_at");
  if (knownError) throw knownError;

  const now = new Date().toISOString();
  const previous = new Map((known ?? []).map((k: any) => [k.variant_id, k]));
  const current = [...unknownLines(subs, (mapData ?? []) as MapRow[]).values()].map(rowOf);

  if (current.length) {
    // Toutes les lignes portent les mêmes colonnes (un upsert groupé met à null celles qui manquent).
    const { error } = await supabase.from("unrecognized_skus").upsert(current.map((r) => {
      const prev: any = previous.get(r.variant_id);
      const keep = prev && prev.status !== "resolved";
      return {
        ...r,
        last_seen_at: now,
        status: keep ? prev.status : "open",
        resolution: keep ? prev.resolution : null,
        resolved_at: keep ? prev.resolved_at : null,
        resolved_by: keep ? prev.resolved_by : null,
        notified_at: keep ? prev.notified_at : null,
      };
    }), { onConflict: "variant_id" });
    if (error) throw error;
  }

  const seen = new Set(current.map((r) => r.variant_id));
  const gone = (known ?? []).filter((k: any) => k.status === "open" && !seen.has(k.variant_id)).map((k: any) => k.variant_id);
  if (gone.length) {
    const { error } = await supabase.from("unrecognized_skus")
      .update({ status: "resolved", resolution: "auto", resolved_at: now, contracts: 0, customers: 0 })
      .in("variant_id", gone);
    if (error) throw error;
  }

  return current.filter((r) => {
    const prev: any = previous.get(r.variant_id);
    return !prev || prev.status === "resolved" || (prev.status === "open" && !prev.notified_at);
  });
}
