// Cron quotidien (07h30 UTC, avant notify-renewal à 08h00) :
//  1. resynchronise depuis Appstle les abonnements de chaque client qui en a,
//     pour que les dates de prélèvement (rappel J-3) soient à jour même si le
//     client n'a pas ouvert l'app ;
//  2. détecte les prélèvements refusés (bandeau « paiement refusé ») et
//     prévient le client une seule fois par une notification ;
//  3. recompte les produits d'abonnement que l'app ne relie à aucun filtre
//     (admin > SKU non reconnus) et envoie un e-mail pour les nouveaux, aux
//     adresses du secret UNRECOGNIZED_SKU_EMAIL (séparées par des virgules).
//
// Protégée par x-cron-secret (déployée --no-verify-jwt), comme les autres crons.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isTrustedCaller, json, preflight } from "../_shared/http.ts";
import { syncUserSubscriptions } from "../_shared/appstle.ts";
import { localized } from "../_shared/messages.ts";
import { scanUnrecognized, type UnrecognizedRow } from "../_shared/productMap.ts";

const CONCURRENCY = 4;
const ADMIN_URL = Deno.env.get("ADMIN_URL") ?? "https://puure-mobile-admin.vercel.app";

// Notification « paiement refusé » : coupée tant que l'app qui permet de
// changer de carte (≥ 1.0.2 / mise à jour à distance) n'est pas publiée.
// La détection, elle, tourne toujours (bandeau juste dès la mise à jour).
const PUSH_ENABLED = Deno.env.get("PAYMENT_FAILED_PUSH") === "on";

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (!isTrustedCaller(req)) return json({ error: "Forbidden" }, 403);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // Clients ayant au moins un abonnement actif ou en pause dans notre base.
  const { data: subs, error } = await supabase
    .from("subscriptions_cache")
    .select("user_id")
    .in("status", ["active", "paused"]);
  if (error) return json({ error: error.message }, 500);
  const userIds = [...new Set((subs ?? []).map((s) => s.user_id).filter(Boolean))];

  let synced = 0, failed = 0, notified = 0;
  const queue = [...userIds];

  const worker = async () => {
    while (queue.length > 0) {
      const userId = queue.shift()!;
      try {
        const result = await syncUserSubscriptions(supabase, userId);
        synced += result.synced;
        if (PUSH_ENABLED) {
          for (const f of result.newPaymentFailures) {
            if (await notifyPaymentFailure(supabase, userId, f.contractId, f.productName)) notified++;
          }
        }
      } catch (e) {
        failed++;
        console.warn(`Synchro échouée pour ${userId}:`, e);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  let unrecognized = 0, emailed = false;
  try {
    const fresh = await scanUnrecognized(supabase);
    unrecognized = fresh.length;
    if (fresh.length && await emailUnrecognized(fresh)) {
      emailed = true;
      await supabase.from("unrecognized_skus").update({ notified_at: new Date().toISOString() })
        .in("variant_id", fresh.map((r) => r.variant_id));
    }
  } catch (e) {
    console.warn("SKU non reconnus :", e);
  }

  console.log(`Clients: ${userIds.length} | contrats: ${synced} | échecs: ${failed} | notifs paiement: ${notified} | nouveaux SKU inconnus: ${unrecognized}`);
  return json({
    success: true, customers: userIds.length, contracts: synced, errors: failed,
    paymentNotifications: notified, pushEnabled: PUSH_ENABLED, newUnrecognizedSkus: unrecognized, unrecognizedEmailed: emailed,
  });
});

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/** Récap des produits nouvellement non reconnus (rien si le secret d'adresse n'est pas défini). */
async function emailUnrecognized(rows: UnrecognizedRow[]): Promise<boolean> {
  const to = (Deno.env.get("UNRECOGNIZED_SKU_EMAIL") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const key = Deno.env.get("RESEND_API_KEY");
  if (!to.length || !key) return false;

  const items = rows
    .sort((a, b) => b.contracts - a.contracts)
    .map((r) => `<tr><td style="padding:6px 12px 6px 0"><b>${esc(r.sku || "(sans SKU)")}</b><br><span style="color:#667">${esc(r.product_title)}${r.variant_title ? " · " + esc(r.variant_title) : ""}</span></td><td style="padding:6px 0;text-align:right">${r.contracts} abonnement${r.contracts > 1 ? "s" : ""}</td></tr>`)
    .join("");
  const n = rows.length;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}` },
    body: JSON.stringify({
      from: "Puure App <noreply@noreply.puurefilters.com>",
      to,
      subject: `${n} produit${n > 1 ? "s" : ""} d'abonnement non reconnu${n > 1 ? "s" : ""} par l'app`,
      html: `<div style="font-family:-apple-system,Segoe UI,sans-serif;color:#0B1B3F;font-size:14px">
<p>L'app ne sait pas relier ${n > 1 ? "ces produits" : "ce produit"} à un filtre : les abonnés concernés n'ont pas de minuteur de cartouche proposé.</p>
<table style="border-collapse:collapse;width:100%;max-width:560px">${items}</table>
<p><a href="${ADMIN_URL}/skus" style="color:#2764FF">Associer ou ignorer dans l'admin →</a></p></div>`,
    }),
  });
  if (!res.ok) console.warn("E-mail SKU non reconnus :", res.status, await res.text());
  return res.ok;
}

async function notifyPaymentFailure(supabase: any, userId: string, contractId: string, productName: string | null) {
  const { data: profile } = await supabase.from("profiles").select("push_token, language").eq("id", userId).single();
  if (!profile?.push_token) return false;
  const msg = localized(profile.language, "paymentFailed", { product: productName ?? "" });
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-notification`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
    },
    body: JSON.stringify({
      user_id: userId,
      title: msg.title,
      body: msg.body,
      data: { type: "payment_failed", screen: `/subscription-detail?contractId=${contractId}`, contract_id: contractId },
    }),
  });
  return res.ok;
}
