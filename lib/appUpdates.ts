import { AppState } from 'react-native'
import * as Updates from 'expo-updates'

// Mises à jour à distance (EAS Update) appliquées sans attendre un deuxième
// lancement :
// - au démarrage, l'écran de lancement reste affiché au plus LAUNCH_WINDOW_MS
//   le temps de chercher une mise à jour ; si elle est téléchargée à temps,
//   l'app redémarre dessus avant d'afficher quoi que ce soit ;
// - sinon le téléchargement continue en arrière-plan et la nouvelle version
//   s'applique au prochain retour au premier plan (jamais en pleine utilisation) ;
// - au retour au premier plan, nouvelle recherche (au plus toutes les 15 min).

const LAUNCH_WINDOW_MS = 2500
const RECHECK_MS = 15 * 60 * 1000

const enabled = !__DEV__ && Updates.isEnabled
let ready = false
let checking: Promise<void> | null = null
let lastCheck = 0

function checkAndFetch(): Promise<void> {
  if (!checking) {
    lastCheck = Date.now()
    checking = (async () => {
      try {
        const { isAvailable } = await Updates.checkForUpdateAsync()
        if (!isAvailable) return
        const { isNew } = await Updates.fetchUpdateAsync()
        if (isNew) ready = true
      } catch {
        // Hors ligne ou serveur injoignable : on réessaiera au prochain retour.
      } finally {
        checking = null
      }
    })()
  }
  return checking
}

/** À attendre avant de masquer l'écran de lancement. */
export async function applyUpdateAtLaunch(): Promise<void> {
  if (!enabled) return
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, LAUNCH_WINDOW_MS))
  await Promise.race([checkAndFetch(), timeout])
  if (ready) await Updates.reloadAsync().catch(() => {})
}

/** Applique ou cherche une mise à jour à chaque retour au premier plan. */
export function watchUpdates(): () => void {
  if (!enabled) return () => {}
  const sub = AppState.addEventListener('change', (state) => {
    if (state !== 'active') return
    if (ready) { Updates.reloadAsync().catch(() => {}); return }
    if (Date.now() - lastCheck > RECHECK_MS) checkAndFetch()
  })
  return () => sub.remove()
}
