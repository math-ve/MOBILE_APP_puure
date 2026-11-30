// QR codes de la boîte produit : liens universels https://go.puurefilters.com/…
// (Associated Domains iOS + intent-filter Android dans app.json). Sans l'app, le
// lien ouvre le site puis le store ; avec l'app, il l'ouvre sur l'accueil.

export const QR_HOST = 'go.puurefilters.com'

// Chemin du QR code → source (la même que celle du site : /pages/app?src=…).
// /guide = boîte, /site = manuel, /cartridges = minuteur.
const QR_PATHS: Record<string, string> = {
  '/guide': 'packaging',
  '/site': 'manual',
  '/cartridges': 'minuteur',
}

/** Source du QR code si l'URL (complète ou chemin seul) en est un, sinon null. */
export function qrSource(url: string): string | null {
  const match = /^(?:https?:\/\/([^/?#]+))?(\/[^?#]*)?/i.exec(url.trim())
  const host = match?.[1]?.toLowerCase()
  const path = (match?.[2] ?? '/').replace(/\/+$/, '') || '/'
  if (host && host !== QR_HOST) return null
  if (QR_PATHS[path]) return QR_PATHS[path]
  return host === QR_HOST ? 'unknown' : null
}
