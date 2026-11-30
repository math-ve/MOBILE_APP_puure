import { supabase } from './supabase'
import { track } from './analytics'
import { FILTER_TYPES, type FilterType } from './water'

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
  system: FilterType
  productTitle: string
  cartridgesPerDelivery: number
  frequency: { value: number; unit: string }
  lifespanDays: number
  /** Date de livraison estimée de la dernière commande (AAAA-MM-JJ). */
  suggestedDate: string
  /** Achat ponctuel : contractId = « order:<id> », pas d'abonnement. */
  source?: 'order'
  orderId?: string
  orderNumber?: string | null
  orderDate?: string
  /** Durée selon le foyer quand la commande ne la donne pas (jours) ; sinon null. */
  lifespanOptions?: Record<Household, number> | null
}

export type Household = 'solo' | 'family' | 'large'

/** Filtre lié à un abonnement qui vient d'être résilié. */
export type OrphanFilter = { filterId: string; name: string; system: string; productTitle: string | null }

export class SubscriptionApiError extends Error {
  /** Statut HTTP de notre fonction, et celui d'Appstle quand c'est lui qui a refusé. */
  constructor(message: string, public status = 0, public appstleStatus: number | null = null) { super(message) }
}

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
  if (!res.ok || json?.error) throw new SubscriptionApiError(json?.error ?? `HTTP ${res.status}`, res.status, json?.appstleStatus ?? null)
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

  // Portail (écrans repris du site, lib/portal) : erreurs remontées au journal par l'appelant.
  portal: () => call<{ subs: { dto: any; contract: any }[] }>('portal'),
  setDate: (contractId: string, nextBillingDate: string) => call('set-date', { contractId, nextBillingDate }),
  removeDiscount: (contractId: string, discountId: string) => call('remove-discount', { contractId, discountId }),
  promo: (contractId: string, discountCode: string) => call('apply-discount', { contractId, discountCode }),
  offer: (contractId: string, offer: string, skipTo?: string) => call('offer', { contractId, offer, ...(skipTo ? { skipTo } : {}) }),
  pauseFor: (contractId: string, pauseReason: string) => call('pause', { contractId, pauseReason }),
  resumeSub: (contractId: string) => call('resume', { contractId }),
  address: (contractId: string, address: Record<string, unknown>) => call('update-address', { contractId, address }),
  paymentLink: (contractId: string) => call<{ success: boolean; alreadySent: boolean; sentAt: string }>('payment-link', { contractId }),
  cancelFor: (contractId: string, feedback: string, comment: string) => call('cancel', { contractId, feedback, comment }),
  events: (payload: Record<string, unknown>) => call('events', payload),

  // Filtres créés depuis les abonnements
  // systems / orders : le serveur ne propose que ce que cette version sait afficher.
  filtersCheck: () => call<{ proposals: FilterProposal[]; orphans: OrphanFilter[] }>('filters-check', { systems: FILTER_TYPES, orders: true }),
  setupFilter: (p: FilterProposal, installedAt: string, name: string, household?: Household) =>
    p.source === 'order'
      ? call<{ success: boolean; filterId: string; lifespanDays: number }>('filters-setup-order', {
        orderId: p.orderId, system: p.system, installedAt, name, household,
      })
      : call<{ success: boolean; filterId: string; lifespanDays: number }>('filters-setup', {
        contractId: p.contractId, variantId: p.variantId, system: p.system, installedAt, name,
      }),
  dismissFilter: (p: FilterProposal) =>
    p.source === 'order'
      ? call('filters-dismiss-order', { orderId: p.orderId, system: p.system })
      : call('filters-dismiss', { contractId: p.contractId, variantId: p.variantId, system: p.system }),
  resolveOrphan: (filterId: string, decision: 'delete' | 'keep') => call('filters-orphan', { filterId, decision }),
}
