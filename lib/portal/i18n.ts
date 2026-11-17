import i18n from '../i18n'
import de from './locales/de.json'
import en from './locales/en.json'
import fr from './locales/fr.json'

// Textes du portail « My Puure » du site, recopiés tels quels depuis le thème
// (locales/*.json → sections.my_puure_portal). Variables entre accolades simples
// ({date}, {price}, {n}) et pluriels en deux clés (push_1 / push_n), comme sur le site.

const T: Record<string, any> = { fr, en, de }

function table() {
  const l = String(i18n.language || 'en').slice(0, 2)
  return T[l] ?? T.en
}

/** Langue de formatage (fr-FR, en-GB…) : langue de l'app + pays de l'abonnement si connu. */
export function locale(country?: string | null) {
  const l = String(i18n.language || 'en').slice(0, 2)
  const tag = country ? `${l}-${country}` : l
  try { new Intl.DateTimeFormat(tag); return tag } catch { return l }
}

export function tr(key: string, v?: Record<string, string | number | null | undefined>): string {
  const pick = (o: any) => key.split('.').reduce((x, k) => (x ? x[k] : undefined), o)
  let s = pick(table())
  if (typeof s !== 'string') s = pick(T.en)
  if (typeof s !== 'string') return key
  if (v) Object.keys(v).forEach((k) => { s = s.split(`{${k}}`).join(String(v[k] ?? '')) })
  return s
}

export const plur = (n: number, one: string, many: string) => tr(n === 1 ? one : many, { n })

export function money(n: number, cur = 'GBP', country?: string | null) {
  try { return new Intl.NumberFormat(locale(country), { style: 'currency', currency: cur }).format(n) }
  catch { return (Math.round(n * 100) / 100).toFixed(2) }
}

export function fd(d: Date, country?: string | null) {
  return new Intl.DateTimeFormat(locale(country), { day: 'numeric', month: 'short', year: 'numeric' }).format(d)
}
