import { supabase } from './supabase'
import { track } from './analytics'

// Client de l'Edge Function subscription-api : toutes les actions d'abonnement
// passent par là (jeton de session envoyé, propriété du contrat vérifiée côté serveur).

const ENDPOINT = 'https://vwlqdrrlggolgdssdwoh.supabase.co/functions/v1/subscription-api'

export type CancelReason = 'incompatible' | 'stock' | 'price' | 'moving' | 'unwanted' | 'other'

export type SubscriptionDetail = {
  subscription: any | null
  upcomingOrders: any[]
  pastOrders: any[]
  shippingAddress: any | null
  paymentMethod: {
    brand: string | null
    lastDigits: string | null
    maskedNumber: string | null
    expiryMonth: number | null
    expiryYear: number | null
    cardHolderName: string | null
  } | null
  paymentFailedAt: string | null
  /** Offre « trop cher » du parcours d'annulation ; null tant qu'elle n'est pas activée côté serveur. */
  retentionOffer: { percent: number } | null
}

/** Filtre à créer depuis une ligne d'abonnement (voir subscription-api/filters.ts). */
export type FilterProposal = {
  contractId: string
  variantId: string
  system: 'robinet' | 'douche' | 'sous-evier'
  productTitle: string
  cartridgesPerDelivery: number
  frequency: { value: number; unit: string }
  lifespanDays: number
  /** Date de livraison estimée de la dernière commande (AAAA-MM-JJ). */
  suggestedDate: string
}

/** Filtre lié à un abonnement qui vient d'être résilié. */
export type OrphanFilter = { filterId: string; name: string; system: string; productTitle: string | null }

export class SubscriptionApiError extends Error {}

async function call<T = any>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new SubscriptionApiError('session')
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ action, ...payload }),
  })
  let json: any = null
  try { json = await res.json() } catch { /* corps vide */ }
  if (!res.ok || json?.error) throw new SubscriptionApiError(json?.error ?? `HTTP ${res.status}`)
  return json as T
}

/** Action qui modifie l'abonnement : suivie dans les analytics, succès ou échec. */
async function mutate<T = any>(action: string, contractId: string, payload: Record<string, unknown> = {}, screen = 'subscription-detail') {
  try {
    const result = await call<T>(action, { contractId, ...payload })
    track('subscription_action', { action, success: true, screen_source: screen })
    return result
  } catch (e) {
    track('subscription_action', { action, success: false, screen_source: screen })
    throw e
  }
}

export const subscriptionApi = {
  sync: () => call<{ success: boolean; synced: number }>('sync'),
  detail: (contractId: string) => call<SubscriptionDetail>('detail', { contractId }),

  skip: (contractId: string, attemptId: string) => mutate('skip', contractId, { attemptId }),
  orderNow: (contractId: string, attemptId: string) => mutate('order-now', contractId, { attemptId }),
  reschedule: (contractId: string, attemptId: string, newBillingDate: string, rescheduleAllUpcoming = false) =>
    mutate('reschedule', contractId, { attemptId, newBillingDate, rescheduleAllUpcoming }),

  updateFrequency: (contractId: string, billingIntervalCount: number) =>
    mutate('update-frequency', contractId, { billingIntervalCount }),
  updateAddress: (contractId: string, address: Record<string, unknown>) =>
    mutate('update-address', contractId, { address }),
  applyDiscount: (contractId: string, discountCode: string) =>
    mutate('apply-discount', contractId, { discountCode }),

  pause: (contractId: string, screen?: string) => mutate('pause', contractId, {}, screen),
  resume: (contractId: string, screen?: string) => mutate('resume', contractId, {}, screen),
  applyRetentionDiscount: (contractId: string) =>
    mutate<{ success: boolean; percent: number }>('retention-discount', contractId, {}, 'cancel-flow'),
  cancel: (contractId: string, reason: CancelReason, comment?: string) =>
    mutate<{ success: boolean; status: string }>('cancel', contractId, { reason, comment }),

  sendPaymentLink: (contractId: string) =>
    mutate<{ success: boolean; alreadySent: boolean; sentAt: string }>('payment-link', contractId),

  // Filtres créés depuis les abonnements
  filtersCheck: () => call<{ proposals: FilterProposal[]; orphans: OrphanFilter[] }>('filters-check'),
  setupFilter: (p: FilterProposal, installedAt: string, name: string) =>
    call<{ success: boolean; filterId: string; lifespanDays: number }>('filters-setup', {
      contractId: p.contractId, variantId: p.variantId, system: p.system, installedAt, name,
    }),
  dismissFilter: (p: FilterProposal) =>
    call('filters-dismiss', { contractId: p.contractId, variantId: p.variantId, system: p.system }),
  resolveOrphan: (filterId: string, decision: 'delete' | 'keep') => call('filters-orphan', { filterId, decision }),
}
