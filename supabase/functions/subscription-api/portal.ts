// Gestion d'abonnement façon portail « My Puure » du site (thème puure-theme,
// assets/section-my-puure-portal.js) : mêmes appels Appstle, mêmes règles.
// Le site passe par le proxy Shopify ; ici, la clé Appstle reste côté serveur et
// index.ts a déjà vérifié que le contrat appartient au client connecté.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { appstle, fetchCustomerContracts, getShopifyCustomerId } from "../_shared/appstle.ts";

// Offres du parcours d'annulation (réglages du thème, templates/page.my-puure.json).
// L'app n'envoie que la clé : le code Shopify ne transite pas par elle.
export const OFFERS: Record<string, { code: string; pct: number; count: number }> = {
  a: { code: "STAY15", pct: 15, count: 1 },
  b: { code: "STAY20", pct: 20, count: 2 },
  c: { code: "STAY25", pct: 25, count: 2 },
};

// Arbre d'annulation du portail : motif → sous-motifs (pour valider « motif/sous-motif »).
const TREE: Record<string, string[]> = {
  stock: ["not_daily", "too_early", "small_home", "away", "promo_stock"],
  price: ["cheaper", "budget", "price_up", "not_enough"],
  fit: ["no_adapter", "which_adapter", "special_tap", "new_tap", "hard_install"],
  moved: ["new_home", "abroad"],
  product: ["taste", "slow", "leak", "no_difference"],
  subs: ["didnt_know", "on_demand", "mistake", "system_only"],
  damaged: ["missing", "broken"],
  delivery: ["first_late", "refill_late"],
  other: ["other_text"],
  manage: ["change", "card"],
};

export function validFeedback(v: unknown): string | null {
  const [r, s] = String(v ?? "").split("/");
  return TREE[r] && (!s || TREE[r].includes(s)) ? (s ? `${r}/${s}` : r) : null;
}

// « Another billing operation is already in progress » : Shopify prélève en ce
// moment. Comme le site : 2 nouveaux essais (3 s puis 6 s).
const BUSY = /billing operation is already in progress/i;

export async function withRetry(call: () => ReturnType<typeof appstle>) {
  for (let n = 0; ; n++) {
    const res = await call();
    if (res.ok || n >= 2 || !BUSY.test(res.raw)) return res;
    await new Promise((r) => setTimeout(r, 3000 * (n + 1)));
  }
}

/** Abonnements actifs et en pause, avec le contrat Shopify complet (lignes, réductions, carte, adresse). */
export async function portalSubs(supabase: SupabaseClient, userId: string) {
  const customerId = await getShopifyCustomerId(supabase, userId);
  if (!customerId) return { subs: [] };
  const list = await fetchCustomerContracts(customerId);
  if (!list) throw new Error("Liste Appstle indisponible");
  const rows = list.filter((r) => /ACTIVE|PAUSED/i.test(String(r.status ?? "")));
  const raws = await Promise.all(rows.map((r) =>
    appstle(`/subscription-contracts/contract-external/${r.subscriptionContractId}`).then((x) => (x.ok ? x.data : null)).catch(() => null)
  ));
  return {
    subs: rows.map((r, i) => ({
      dto: {
        subscriptionContractId: String(r.subscriptionContractId),
        status: r.status,
        nextBillingDate: r.nextBillingDate,
        billingPolicyInterval: r.billingPolicyInterval,
        billingPolicyIntervalCount: r.billingPolicyIntervalCount,
        currencyCode: r.currencyCode,
        totalSuccessfulOrders: r.totalSuccessfulOrders ?? 0,
        createdAt: r.createdAt ?? null,
      },
      contract: raws[i],
    })),
  };
}

/** Date ISO acceptée : de maintenant (recevoir maintenant = +15 min) à 13 mois. */
export function validBillingDate(v: unknown): string | null {
  const d = new Date(String(v ?? ""));
  if (isNaN(d.getTime())) return null;
  const now = Date.now();
  return d.getTime() >= now + 5 * 60000 && d.getTime() <= now + 400 * 86400000 ? d.toISOString() : null;
}

export const setBillingDate = (contractId: string, iso: string) =>
  withRetry(() => appstle(
    `/subscription-contracts-update-billing-date?contractId=${contractId}&nextBillingDate=${encodeURIComponent(iso)}`,
    { method: "PUT" },
  ));

// ── Journal des actions (dash « Portail abonnés » de Domi) ──────────────────
// Mêmes événements que le site, avec source: "app". L'app les trace aussi dans
// analytics_events (lib/analytics) ; ici, relais vers portail-event quand
// PORTAIL_EVENT_URL + PORTAIL_EVENT_SECRET sont définis (sinon rien).

const EVENTS = new Set([
  "home_view", "sheet_open", "action_done", "action_failed", "cancel_start", "cancel_step",
  "cancel_offer_shown", "cancel_offer_accepted", "cancel_offer_refused", "cancel_done",
  "pause_done", "resume_done", "link_click",
]);

export async function logEvents(supabase: SupabaseClient, userId: string, body: Record<string, any>) {
  const events = (Array.isArray(body.events) ? body.events : []).slice(0, 25)
    .filter((e: any) => e && EVENTS.has(String(e.event)))
    .map((e: any) => ({
      event: String(e.event),
      contract_id: e.contract_id != null ? String(e.contract_id).slice(0, 32) : null,
      detail: { ...(e.detail && typeof e.detail === "object" ? e.detail : {}), source: "app" },
    }));
  const url = Deno.env.get("PORTAIL_EVENT_URL"), secret = Deno.env.get("PORTAIL_EVENT_SECRET");
  if (events.length && url && secret) {
    const customerId = await getShopifyCustomerId(supabase, userId);
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain", "x-portail-secret": secret },
      body: JSON.stringify({
        customer_id: customerId ? Number(customerId) : null,
        country: body.country ?? null, locale: body.locale ?? null,
        session_id: String(body.session_id ?? "").slice(0, 16), events,
      }),
    }).catch((e) => console.warn("portail-event :", e));
  }
  return { success: true, count: events.length };
}
