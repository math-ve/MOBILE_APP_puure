import { qrSource } from '../lib/qrLinks'

// Liens reçus par l'app avant qu'Expo Router ne les résolve. Les QR codes de la
// boîte (go.puurefilters.com/guide, /cartridges, /site) n'ont pas d'écran à ce
// chemin : on ouvre l'accueil (le scan est compté dans app/_layout.tsx).

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    return qrSource(path) ? '/' : path
  } catch {
    return path
  }
}
