import { FilterProposal, OrphanFilter, subscriptionApi } from './subscriptionApi'

// Filtres à créer depuis les abonnements du client : vérifiés à l'ouverture
// de « Mon eau » (au plus toutes les 10 min), gardés ici pour l'écran
// filter-sync. « Plus tard » ne repose pas la question avant le prochain
// lancement de l'app.

const RECHECK_MS = 10 * 60 * 1000

let pending: { proposals: FilterProposal[]; orphans: OrphanFilter[] } = { proposals: [], orphans: [] }
let lastCheck = 0
let checking: Promise<typeof pending> | null = null
let postponed = false

export function getPendingProposals(): FilterProposal[] {
  return pending.proposals
}

export function getPendingOrphans(): OrphanFilter[] {
  return pending.orphans
}

/** Interroge le serveur (si la dernière vérification date) et renvoie ce qui reste à traiter. */
export async function checkFilterSync(force = false): Promise<typeof pending> {
  if (!force && Date.now() - lastCheck < RECHECK_MS) return pending
  if (!checking) {
    lastCheck = Date.now()
    checking = subscriptionApi.filtersCheck()
      .then((r) => { pending = { proposals: r.proposals ?? [], orphans: r.orphans ?? [] }; return pending })
      .catch(() => pending)
      .finally(() => { checking = null })
  }
  return checking
}

/** Faut-il ouvrir l'écran de création maintenant ? */
export function shouldPromptProposals(): boolean {
  return !postponed && pending.proposals.length > 0
}

export function postponeProposals() {
  postponed = true
}

export function markProposalDone(p: FilterProposal) {
  pending = {
    ...pending,
    proposals: pending.proposals.filter((x) => !(x.contractId === p.contractId && x.variantId === p.variantId && x.system === p.system)),
  }
}

export function markOrphanDone(filterId: string) {
  pending = { ...pending, orphans: pending.orphans.filter((o) => o.filterId !== filterId) }
}

export function resetFilterSync() {
  pending = { proposals: [], orphans: [] }
  lastCheck = 0
  postponed = false
}
