import { plur, tr } from './i18n'

// Modèle « abonnement » du portail du site (section-my-puure-portal.js) :
// normalize() lit le contrat Shopify renvoyé par Appstle, derive() calcule les
// prix (réductions comprises) et le nombre de filtres. Mêmes règles que le site.

export type Line = { id: string; title: string; variantTitle: string; qty: number; vid: string; price: number; base: number | null; img: string | null }
export type Discount = { id: string; title: string; pct: number | null; off: number; left: number | null; known: boolean }
export type Address = {
  firstName: string; lastName: string; address1: string; address2: string; city: string
  province: string; provinceCode: string; zip: string; countryCode: string; country: string
}
export type Card = { brand: string; last4: string; month: number | null; year: number | null; name: string }
export type Kind = 'tap' | 'shower' | 'under'
export type Sub = {
  id: string; status: 'ACTIVE' | 'PAUSED'; next: Date; every: number; currency: string; orders: number
  lines: Line[]; delivery: number; card: Card | null; address: Address; discounts: Discount[]
  kind: Kind; img: string | null; price: number; off: number; net: number; netRec: number; oneOff: number; filters: number
}

/* Arbre d'annulation : [motif, [[sous-motif, boutons, offre, vidéo]]].
   Offres : a = −15 % 1 recharge, b = −20 % 2 recharges, c = −25 % 2 recharges. */
export type Cta = 'date' | 'freq' | 'skip' | 'annual' | 'learn' | 'photo' | 'pause' | 'guide' | 'under' | 'address' | 'contact' | 'getnow' | 'card'
export const TREE: [string, [string, Cta[], 'a' | 'b' | 'c' | null, number?][]][] = [
  ['stock', [['not_daily', ['date', 'freq'], 'a'], ['too_early', ['skip'], 'a'], ['small_home', ['freq'], 'a'], ['away', ['skip'], null], ['promo_stock', ['skip'], 'a']]],
  ['price', [['cheaper', ['learn'], 'b', 1], ['budget', ['annual'], 'c'], ['price_up', [], 'b'], ['not_enough', ['freq'], 'a']]],
  ['fit', [['no_adapter', ['photo', 'pause'], null], ['which_adapter', ['guide'], null], ['special_tap', ['under'], null], ['new_tap', ['pause'], null], ['hard_install', ['guide', 'contact'], null, 1]]],
  ['moved', [['new_home', ['address', 'guide'], null], ['abroad', ['address'], null]]],
  ['product', [['taste', ['photo'], 'b'], ['slow', ['guide'], 'b'], ['leak', ['photo'], null], ['no_difference', ['learn'], 'b', 1]]],
  ['subs', [['didnt_know', ['learn'], 'b', 1], ['on_demand', ['skip'], 'a'], ['mistake', ['contact', 'freq'], null], ['system_only', ['freq'], 'a']]],
  ['damaged', [['missing', ['contact'], null], ['broken', ['photo'], null]]],
  ['delivery', [['first_late', ['date'], 'a'], ['refill_late', ['date', 'getnow'], 'a']]],
  ['other', [['other_text', ['contact'], 'a']]],
  ['manage', [['change', ['date', 'freq', 'skip'], null], ['card', ['card'], null]]],
]
export const OFFERS = { a: { pct: 15, count: 1 }, b: { pct: 20, count: 2 }, c: { pct: 25, count: 2 } } as const
/** « Autre raison » : nombre de caractères minimum avant de continuer. */
export const WHY_MIN = 20

/* Shopify refuse une adresse sans État dans ces pays (« Choose a state / province »). */
const STATES: Record<string, string> = {
  AU: 'ACT:Australian Capital Territory,NSW:New South Wales,NT:Northern Territory,QLD:Queensland,SA:South Australia,TAS:Tasmania,VIC:Victoria,WA:Western Australia',
  US: 'AL:Alabama,AK:Alaska,AZ:Arizona,AR:Arkansas,CA:California,CO:Colorado,CT:Connecticut,DE:Delaware,DC:District of Columbia,FL:Florida,GA:Georgia,HI:Hawaii,ID:Idaho,IL:Illinois,IN:Indiana,IA:Iowa,KS:Kansas,KY:Kentucky,LA:Louisiana,ME:Maine,MD:Maryland,MA:Massachusetts,MI:Michigan,MN:Minnesota,MS:Mississippi,MO:Missouri,MT:Montana,NE:Nebraska,NV:Nevada,NH:New Hampshire,NJ:New Jersey,NM:New Mexico,NY:New York,NC:North Carolina,ND:North Dakota,OH:Ohio,OK:Oklahoma,OR:Oregon,PA:Pennsylvania,RI:Rhode Island,SC:South Carolina,SD:South Dakota,TN:Tennessee,TX:Texas,UT:Utah,VT:Vermont,VA:Virginia,WA:Washington,WV:West Virginia,WI:Wisconsin,WY:Wyoming',
  CA: 'AB:Alberta,BC:British Columbia,MB:Manitoba,NB:New Brunswick,NL:Newfoundland and Labrador,NT:Northwest Territories,NS:Nova Scotia,NU:Nunavut,ON:Ontario,PE:Prince Edward Island,QC:Quebec,SK:Saskatchewan,YT:Yukon',
}
export const statesOf = (cc: string): [string, string][] =>
  (STATES[cc] || '').split(',').filter(Boolean).map((x) => x.split(':') as [string, string])

export const DAY = 864e5
export const addM = (d: Date, m: number) => { const x = new Date(d); const day = x.getDate(); x.setMonth(x.getMonth() + m); if (x.getDate() !== day) x.setDate(0); return x }
export const sod = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
export const days = (d: Date) => Math.round((+sod(d) - +sod(new Date())) / DAY)
const gidNum = (v: any) => String(v || '').split('/').pop() || ''
export const kindOf = (t: string): Kind => (/shower|douche|dusch/i.test(t) ? 'shower' : /under|évier|evier|spüle|unterbau/i.test(t) ? 'under' : 'tap')

const nodesOf = (x: any): any[] => (x && (x.nodes || (x.edges || []).map((e: any) => e.node))) || []
const amt = (m: any): number | null => (m == null ? null : parseFloat(typeof m === 'object' ? m.amount : m))

export function normalize(dto: any, raw: any): Sub {
  const c = raw?.data?.subscriptionContract || raw?.subscriptionContract || raw || {}
  const bp = c.billingPolicy || {}
  const inst = c.customerPaymentMethod?.instrument || null
  const a = c.deliveryMethod?.address || {}
  const lines: Line[] = nodesOf(c.lines).map((l: any) => ({
    id: l.id, title: l.title || '', variantTitle: l.variantTitle || '', qty: l.quantity || 1, vid: gidNum(l.variantId || l.variant?.id),
    price: amt(l.currentPrice) || 0, base: l.pricingPolicy ? amt(l.pricingPolicy.basePrice) : null,
    img: l.variantImage?.transformedSrc || l.variantImage?.url || null,
  }))
  /* Réductions posées sur le contrat : Shopify les déduit au prélèvement sans changer le prix des lignes. */
  const discounts: Discount[] = nodesOf(c.discounts)
    .filter((d: any) => d && !d.rejectionReason && String(d.targetType || 'LINE_ITEM').toUpperCase() !== 'SHIPPING_LINE')
    .map((d: any) => {
      const v = d.value || {}, pct = v.percentage != null ? +v.percentage : null, fixed = v.amount != null ? amt(v.amount) : null
      const el = d.entitledLines, ln = el && !el.all && el.lines ? nodesOf(el.lines) : null
      const ent = ln ? lines.filter((l) => ln.some((x: any) => x && x.id === l.id)) : lines
      const base = ent.reduce((t, l) => t + l.price * l.qty, 0)
      const rawOff = pct != null ? base * pct / 100 : fixed != null ? fixed * (v.appliesOnEachItem ? ent.reduce((t, l) => t + l.qty, 0) : 1) : 0
      const left = +d.recurringCycleLimit > 0 ? Math.max(0, +d.recurringCycleLimit - (+d.usageCount || 0)) : null
      return { id: d.id, title: d.title || '', pct, off: Math.min(base, Math.round(rawOff * 100) / 100), left, known: pct != null || fixed != null }
    })
  return derive({
    discounts,
    id: String(dto.subscriptionContractId || gidNum(c.id)),
    status: String(c.status || dto.status || '').toUpperCase() === 'PAUSED' ? 'PAUSED' : 'ACTIVE',
    next: new Date(c.nextBillingDate || dto.nextBillingDate),
    every: (String(bp.interval || dto.billingPolicyInterval || '').toUpperCase() === 'YEAR' ? 12 : 1) * (bp.intervalCount || dto.billingPolicyIntervalCount || 1),
    currency: c.currencyCode || dto.currencyCode || 'GBP',
    orders: dto.totalSuccessfulOrders || 0,
    lines, delivery: amt(c.deliveryPrice) || 0,
    card: inst ? {
      brand: inst.brand || (inst.__typename === 'CustomerShopPayAgreement' ? 'Shop Pay' : 'Card'),
      last4: inst.lastDigits || inst.last4 || '', month: inst.expiryMonth ?? null, year: inst.expiryYear ?? null, name: inst.name || '',
    } : null,
    address: {
      firstName: a.firstName || '', lastName: a.lastName || '', address1: a.address1 || '', address2: a.address2 || '', city: a.city || '',
      province: a.province || '', provinceCode: a.provinceCode || '', zip: a.zip || '', countryCode: a.countryCode || a.countryCodeV2 || '', country: a.country || '',
    },
  } as Sub)
}

/* Noms : « cartridge » devient « filtre » (règle de marque), « Default Title » est vidé. */
function localize(l: Line) {
  if (/cartridge/i.test(l.title) && /filter|filtre|cartridge/i.test(l.title)) l.title = tr('kind_' + kindOf(l.title))
  l.variantTitle = (l.variantTitle === 'Default Title' ? '' : l.variantTitle).replace(/(\d+)\s*cartridges?/i, (_m, n) => plur(+n, 'n_filter', 'n_filters'))
  return l
}

export function derive(s: Sub): Sub {
  s.lines.forEach(localize)
  const l0 = s.lines[0] || { title: '', variantTitle: '', qty: 1 }
  s.kind = kindOf(l0.title)
  s.img = s.lines.find((l) => l.img)?.img || null
  s.price = s.lines.reduce((t, l) => t + l.price * l.qty, 0)
  s.discounts = s.discounts || []
  s.off = s.discounts.reduce((t, d) => t + d.off, 0)
  s.net = Math.max(0, s.price - s.off)
  s.netRec = Math.max(0, s.price - s.discounts.filter((d) => d.left == null).reduce((t, d) => t + d.off, 0))
  s.oneOff = s.lines.reduce((t, l) => t + (l.base && l.base > l.price ? l.base : l.price) * l.qty, 0)
  const m = /(\d+)/.exec(l0.variantTitle || '')
  s.filters = (m ? +m[1] : 1) * (l0.qty || 1)
  return s
}

/** Abonnements actifs livrés le même jour que l'abonnement i (« Livrés ensemble »), ou null. */
export function groupOf(subs: Sub[], i: number): number[] | null {
  const s = subs[i]; if (!s || s.status === 'PAUSED') return null
  const g = subs.map((_, k) => k).filter((k) => subs[k].status !== 'PAUSED' && +sod(subs[k].next) === +sod(s.next))
  return g.length > 1 ? g : null
}

/** Repousser : 1, 2, 3 mois, puis « sauter cette recharge » si les abonnements visés ont le même rythme. */
export function skipChoices(subs: Sub[], targets: number[]) {
  const e = targets.map((i) => subs[i].every)
  return e.every((x) => x === e[0]) ? [1, 2, 3, e[0]] : [1, 2, 3]
}

/** Carte : expirée, ou qui expire dans 60 jours ou moins (fin du mois d'expiration). */
export function cardState(subs: Sub[], s?: Sub) {
  s = s || subs.find((x) => x.card && x.card.year) || subs[0]
  const c = s?.card ?? null
  if (!c || !c.year || !c.month) return { c, state: 'ok' as const, days: 999, s }
  const end = new Date(+c.year, +c.month, 0, 23, 59)
  const d = Math.ceil((+end - Date.now()) / DAY)
  return { c, days: d, s, state: d < 0 ? 'expired' as const : d <= 60 ? 'soon' as const : 'ok' as const }
}

export const inDays = (n: number) => (n <= 1 ? tr('tomorrow') : n < 45 ? tr('in_days', { n }) : tr('in_months', { n: Math.round(n / 30) }))

/** Rappel de changement : intervalle = rythme ÷ filtres (min. 1 mois), à partir de la dernière recharge. */
export function filterSwap(q: Sub) {
  const now = new Date()
  const iv = Math.max(1, Math.round(q.every / (q.filters || 1)))
  const last = addM(q.next, -q.every); let d = new Date(last); const starts = last > now
  if (!starts) while (d <= now) d = addM(d, iv)
  return { iv, starts, last, next: d }
}

export function multiName(s: Sub) {
  const k = s.lines.map((l) => kindOf(l.title))
  return new Set(k).size === k.length ? k.map((x) => tr('kind_' + x)).join(' + ') : s.lines.map((l) => l.title).join(' + ')
}

export function planLines(s: Sub) {
  return s.lines.map((l) => tr('line_every', { what: (l.qty > 1 ? l.qty + ' × ' : '') + l.title + (l.variantTitle ? ' · ' + l.variantTitle : ''), n: s.every }))
}

export function subName(subs: Sub[], i: number, g?: number[] | null, inline?: boolean, lang?: string) {
  const s = subs[i], l0 = s.lines[0] || ({} as Line)
  if (s.lines.length > 1) return multiName(s)
  if ((g || []).filter((j) => subs[j].kind === s.kind).length > 1) return [l0.title, l0.variantTitle].filter(Boolean).join(' · ') || tr('kind_' + s.kind)
  const k = tr('kind_' + s.kind)
  return inline && !/^de/i.test(lang || '') ? k.charAt(0).toLowerCase() + k.slice(1) : k
}

export const joinNames = (a: string[]) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' ' + tr('and_word') + ' ' + a[a.length - 1])
export const pctOff = (p: number, o: number) => Math.floor((1 - p / o) * 100)
