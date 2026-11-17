import i18n from '../i18n'
import { track } from '../analytics'
import { subscriptionApi } from '../subscriptionApi'

// Journal des actions du portail, mêmes événements que le site (dash « Portail
// abonnés »). Copie dans nos analytics (portal_*), et paquets envoyés à
// subscription-api qui les relaie vers portail-event. Ne gêne jamais le client.

type Ev = { event: string; contract_id: string | null; detail: Record<string, unknown> }

const sid = Math.random().toString(36).slice(2, 12)
let q: Ev[] = []
let timer: ReturnType<typeof setTimeout> | null = null
let country: string | null = null

export function setLogCountry(cc: string | null) { country = cc }

export function log(event: string, detail: Record<string, unknown> = {}, contractId?: string | null) {
  const d = { ...detail, source: 'app' }
  track(`portal_${event}`, { ...d, contract_id: contractId ?? null })
  q.push({ event, contract_id: contractId != null ? String(contractId) : null, detail: d })
  if (timer) clearTimeout(timer)
  timer = setTimeout(flush, 1500)
}

export function flush() {
  if (!q.length) return
  const events = q.splice(0, 25)
  subscriptionApi.events({ session_id: sid, country, locale: String(i18n.language || 'en').slice(0, 2), events }).catch(() => {})
  if (q.length) flush()
}
