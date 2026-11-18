import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Image, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { router } from 'expo-router'
import { subscriptionApi, SubscriptionApiError } from '../../lib/subscriptionApi'
import { supabase } from '../../lib/supabase'
import { fd, money, plur, tr } from '../../lib/portal/i18n'
import {
  addM, Cta, DAY, groupOf, joinNames, multiName, normalize, OFFERS, pctOff, skipChoices, sod, Sub, subName, TREE, WHY_MIN, cardState, statesOf,
} from '../../lib/portal/model'
import { flush, log, setLogCountry } from '../../lib/portal/log'
import { useToast } from '../../hooks/useToast'
import i18n from '../../lib/i18n'
import { Btn, C, DoneView, Icon, InfoLine, Label, Opt, OptCard, PortalSheet, s, SavedBar, SubLine, subImg } from './ui'

// Contrôleur du portail : charge les abonnements (subscription-api « portal »),
// ouvre les fenêtres et exécute les actions comme le site (run() : bouton en
// attente → appel → journal → rechargement → confirmation dans la fenêtre).

const SITE = 'https://puurefilters.com'
const URLS = { lab: `${SITE}/pages/filter-test-results`, guide: `${SITE}/pages/filter-selection-quiz`, help: `${SITE}/pages/contact`, under: `${SITE}/products/under-sink` }
const SUPPORT_EMAIL = 'customercare@puurefilters.com'
const BUSY = /billing operation is already in progress/i

type Sheet =
  | { k: 'skip' | 'date'; all?: boolean }
  | { k: 'getnow' | 'more' | 'promo' | 'card' | 'cardSent' }
  | { k: 'address'; grp?: boolean }
  | { k: 'done'; h: string; p?: string; icon?: string; tone?: 'blue' | 'amber' }
  | { k: 'c1' | 'c2' | 'c3' | 'c4' | 'c5' | 'cfinal' }

type Ctx = {
  subs: Sub[]
  state: 'loading' | 'ready' | 'error'
  cur: number
  load: () => Promise<void>
  open: (k: Sheet['k'], i?: number, opts?: { all?: boolean; grp?: boolean }) => void
  resume: (i: number) => void
  busyKey: string | null
}

const PortalCtx = createContext<Ctx | null>(null)
export const usePortal = () => useContext(PortalCtx)!

export function PortalProvider({ children, onLoaded }: { children: ReactNode; onLoaded?: (subs: Sub[]) => void }) {
  const { showToast } = useToast()
  const [subs, setSubs] = useState<Sub[]>([])
  const [state, setState] = useState<Ctx['state']>('loading')
  const [cur, setCur] = useState(0)
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [email, setEmail] = useState<string | null>(null)
  const subsRef = useRef<Sub[]>([])
  subsRef.current = subs

  const load = useCallback(async () => {
    try {
      const r = await subscriptionApi.portal()
      const list = (r.subs ?? []).map((x) => normalize(x.dto, x.contract)).sort((a, b) => +a.next - +b.next)
      setSubs(list)
      setLogCountry(list[0]?.address.countryCode || null)
      setState('ready')
      onLoaded?.(list)
    } catch {
      setState((st) => (st === 'ready' ? st : 'error'))
    }
  }, [onLoaded])

  useEffect(() => {
    load()
    supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user?.email ?? null)).catch(() => {})
    return () => flush()
  }, [])

  const open: Ctx['open'] = (k, i, opts) => {
    if (i != null) setCur(i)
    const sh = { k, ...(opts ?? {}) } as Sheet
    if (/^(skip|date|getnow|more|promo|address|card)$/.test(k)) log('sheet_open', { sheet: k, route: 'app', ...(opts?.all ? { together: true } : {}) }, subsRef.current[i ?? cur]?.id)
    if (k === 'c1') log('cancel_start', {}, subsRef.current[i ?? cur]?.id)
    setSheet(sh)
  }

  /** Message d'erreur du site selon la réponse d'Appstle. */
  const failText = (e: any, act: string) => {
    const r = String(e?.message ?? '')
    if (e?.cardWait) return tr('card_wait')
    if (/already applied/i.test(r)) return tr('promo_already')
    if (BUSY.test(r)) return tr('busy_billing')
    if (act === 'promo' && e?.appstleStatus === 400) return tr(/cannot be applied to subscriptions/i.test(r) ? 'promo_nosub' : 'promo_bad')
    return tr('error_action')
  }

  /** Déroulé commun à toute action (section 5 du guide). */
  const run = async (act: string, key: string, fn: () => Promise<void>, msg: () => { h: string; p?: string; icon?: string; tone?: 'blue' | 'amber' } | null, logDone: () => void, cid?: string) => {
    setBusyKey(key)
    try {
      await fn()
      logDone()
      await load()
      const m = msg()
      setSheet(m ? { k: 'done', ...m } : null)
      return true
    } catch (e: any) {
      log('action_failed', { action: act, status: e instanceof SubscriptionApiError ? e.appstleStatus ?? e.status : null, ...(e?.message ? { reason: String(e.message).slice(0, 140) } : {}) }, cid)
      await load()
      showToast(failText(e, act), 'error')
      return false
    } finally {
      setBusyKey(null)
    }
  }

  const resume = (i: number) => {
    const x = subs[i]
    setCur(i)
    run('resume', `resume-${i}`, () => subscriptionApi.resumeSub(x.id).then(() => {}),
      () => ({ h: tr('done_resumed_h'), p: tr('done_resumed_p', { date: fd(subsRef.current.find((q) => q.id === x.id)?.next ?? x.next) }) }),
      () => log('resume_done', {}, x.id), x.id)
  }

  const ctx = useMemo(() => ({ subs, state, cur, load, open, resume, busyKey }), [subs, state, cur, busyKey, load])

  return (
    <PortalCtx.Provider value={ctx}>
      {children}
      {sheet && subs[cur] && (
        <Sheets
          sheet={sheet} setSheet={setSheet} subs={subs} cur={cur} email={email}
          run={run} busyKey={busyKey} showToast={showToast}
        />
      )}
    </PortalCtx.Provider>
  )
}

// ─── Fenêtres ────────────────────────────────────────────────────

type SheetsProps = {
  sheet: Sheet
  setSheet: (s: Sheet | null) => void
  subs: Sub[]
  cur: number
  email?: string | null
  run: (act: string, key: string, fn: () => Promise<void>, msg: () => any, logDone: () => void, cid?: string) => Promise<boolean>
  busyKey: string | null
  showToast: (m: string, t?: any) => void
}

function Sheets({ sheet, setSheet, subs, cur, email, run, busyKey, showToast }: SheetsProps) {
  const S = subs[cur]
  const close = () => {
    if (/^c/.test(sheet.k) && sheet.k !== 'cardSent') log('cancel_step', { step: 'kept', at: sheet.k, ...why() }, S.id)
    setSheet(null)
  }

  // Portée « tous / un seul » pour les abonnements livrés le même jour.
  const g = groupOf(subs, cur)
  const [scope, setScope] = useState<number>(() => (g ? ('all' in sheet && sheet.all ? -1 : g.indexOf(cur)) : 0))
  const targets = g ? (scope < 0 ? g : [g[scope]]) : [cur]
  const [pick, setPick] = useState(0)
  const [day, setDay] = useState<Date | null>(null)
  const [calOff, setCalOff] = useState(0)
  const [promo, setPromo] = useState('')
  // Annulation : motif, sous-motif, texte libre, offre déjà affichée.
  const [reason, setReason] = useState<string | null>(null)
  const [subIdx, setSubIdx] = useState<number | null>(null)
  const [whyText, setWhyText] = useState('')
  const offerShown = useRef<string | null>(null)
  const order = useMemo(() => TREE.slice(0, -2).sort(() => Math.random() - 0.5).concat(TREE.slice(-2)), [])

  const node = reason ? TREE.find((x) => x[0] === reason)! : null
  const leaf = node && subIdx != null ? node[1][subIdx] : null
  const feedback = () => (node ? (leaf ? `${node[0]}/${leaf[0]}` : node[0]) : '')
  function why() { return { reason: reason || null, sub: feedback() || null } }
  const offer = leaf?.[2] ? { key: leaf[2], ...OFFERS[leaf[2]] } : null
  const inCancel = /^c/.test(sheet.k) ? sheet.k : null

  const go = (k: Sheet['k'], extra?: object) => {
    if (/^(c2|c3|c4|c5|cfinal)$/.test(k)) {
      if (k === 'cfinal' && offerShown.current) { log('cancel_offer_refused', { offer: offerShown.current, ...why() }, S.id); offerShown.current = null }
      log('cancel_step', { step: k, why: whyText ? whyText.slice(0, 300) : null, ...why() }, S.id)
    } else if (/^(skip|date|getnow|address|card)$/.test(k)) {
      log('sheet_open', { sheet: k, route: 'app', ...(inCancel ? { in_cancel: inCancel } : {}) }, S.id)
    }
    setPick(0); setDay(null); setCalOff(0)
    setSheet({ k, ...(extra ?? {}) } as Sheet)
  }

  const logAction = (action: string, extra: object = {}) => () =>
    log('action_done', { action, ...extra, ...(inCancel ? { in_cancel: inCancel, ...why() } : {}) }, S.id)

  /** Déplace la prochaine recharge des abonnements visés, un appel par abonnement. */
  const moveTo = (act: string, list: [number, Date][], h: string, p: string, extra: object) =>
    run(act, act, async () => {
      for (const [i, d] of list) await subscriptionApi.setDate(subs[i].id, d.toISOString())
    }, () => ({ h, p }), logAction(act, {
      ...extra,
      ...(g ? { scope: scope < 0 ? 'all' : 'one', together: g.length, contracts: targets.map((i) => subs[i].id) } : {}),
    }), S.id)

  const moveMsg = (d: Date, one: string) => (targets.length > 1 ? tr(targets.length === 2 ? 'moved_all_2' : 'moved_all_n', { n: targets.length, date: fd(d) }) : tr(one, { date: fd(d) }))
  const moveLog = (from: Date, to: Date, months?: number) => ({ ...(months ? { months } : {}), days: Math.round((+to - +from) / DAY), from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) })

  const scopeBox = g ? (
    <View style={{ gap: 8 }}>
      <Label>{tr('apply_to')}</Label>
      <OptCard on={scope < 0} onPress={() => setScope(-1)} title={g.length === 2 ? tr('scope_all_2') : tr('scope_all_n', { n: g.length })} sub={tr('scope_all_p')} tag={tr('recommended')} />
      {g.map((i, j) => (
        <OptCard key={i} on={scope === j} onPress={() => setScope(j)} title={tr('scope_one', { name: subName(subs, i, g) })} sub={tr(g.length === 2 ? 'scope_one_p_1' : 'scope_one_p_n', { date: fd(subs[g[0]].next) })} />
      ))}
    </View>
  ) : null

  const sumLine = targets.length > 1
    ? <SubLine sub={subs[targets[0]]} names={joinNames(targets.map((i) => subName(subs, i, g)))} />
    : <SubLine sub={subs[targets[0]]} />

  const preview = (d: Date | null) => d ? (
    <View style={{ gap: 4, backgroundColor: C.surface, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14 }} accessibilityLiveRegion="polite">
      <Text style={[s.strong, { fontSize: 15 }]}>
        {targets.length > 1 ? tr(targets.length === 2 ? 'new_date_2' : 'new_date_n', { n: targets.length, date: fd(d) }) : tr('new_date', { date: fd(d) })}
      </Text>
      {g && scope >= 0 ? <Text style={[s.small, { color: C.body }]}>{tr('split_warn')}</Text> : null}
    </View>
  ) : null

  const foot = (l: string, onL: () => void, r: string, onR: () => void, opts: { busy?: boolean; disabled?: boolean; rPrimary?: boolean } = {}) => (
    <>
      <Btn label={l} onPress={onL} style={{ flex: 1 }} />
      <Btn label={r} onPress={onR} kind={opts.rPrimary === false ? 'outline' : 'primary'} busy={opts.busy} disabled={opts.disabled} style={{ flex: 1 }} />
    </>
  )

  const ctaPress = (k: Cta) => {
    const map: Partial<Record<Cta, () => void>> = {
      date: () => go('date'),
      skip: () => go('skip'),
      getnow: () => go('getnow'),
      address: () => go('address'),
      card: () => go('card'),
      learn: () => { log('link_click', { to: 'lab' }, S.id); Linking.openURL(URLS.lab) },
      guide: () => { log('link_click', { to: 'guide' }, S.id); Linking.openURL(URLS.guide) },
      under: () => { log('link_click', { to: 'under' }, S.id); Linking.openURL(URLS.under) },
      contact: () => { log('link_click', { to: 'help' }, S.id); setSheet(null); router.push('/(tabs)/support') },
      photo: () => {
        const body = tr('photo_body') + '\n\n' + tr('photo_ref', { id: S.id })
        Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(tr('photo_subject'))}&body=${encodeURIComponent(body)}`)
      },
      pause: () => run('dopause', 'cta-pause', () => subscriptionApi.pauseFor(S.id, feedback()).then(() => {}),
        () => ({ h: tr('done_paused_h'), p: tr('done_paused_p'), icon: 'pause', tone: 'amber' }),
        () => log('pause_done', why(), S.id), S.id),
    }
    map[k]?.()
  }

  switch (sheet.k) {
    // ── Repousser ──
    case 'skip': {
      const ch = skipChoices(subs, targets)
      const p = Math.min(pick, ch.length - 1)
      const d = addM(subs[targets[0]].next, ch[p])
      return (
        <PortalSheet title={tr('skip_h')} onClose={close} foot={foot(tr('cancel'), close, tr('confirm'), () => {
          const list = targets.map((i) => [i, addM(subs[i].next, ch[p])] as [number, Date])
          moveTo('doskip', list, tr('done_moved_h'), moveMsg(list[0][1], 'moved_to'), moveLog(subs[targets[0]].next, list[0][1], ch[p]))
        }, { busy: busyKey === 'doskip' })}>
          <Text style={[s.muted, { marginTop: -6 }]}>{tr('skip_p')}</Text>
          {sumLine}
          {scopeBox}
          <View style={{ gap: 8 }}>
            {g ? <Label>{tr('how_long')}</Label> : null}
            {ch.map((m, i) => <Opt key={i} on={i === p} onPress={() => setPick(i)} label={i < 3 ? plur(m, 'push_1', 'push_n') : tr('skip_this', { n: m })} />)}
          </View>
          {preview(d)}
        </PortalSheet>
      )
    }

    // ── Choisir une date ──
    case 'date': {
      const min = sod(new Date(Date.now() + DAY)), max = addM(sod(new Date()), 12)
      // Date proposée : un mois après aujourd'hui (le site ouvre sur la date actuelle de la
      // recharge, souvent la dernière date permise pour un abonnement à 12 mois).
      const def = addM(sod(new Date()), 1)
      const sel = day || def
      const m0 = new Date(def.getFullYear(), def.getMonth() + calOff, 1)
      const y = m0.getFullYear(), m = m0.getMonth()
      const first = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate()
      const lang = String(i18n.language || 'en').slice(0, 2)
      const wd = [...Array(7)].map((_, i) => new Intl.DateTimeFormat(lang, { weekday: 'short' }).format(new Date(2024, 0, 1 + i)).slice(0, 2))
      const cells: (Date | null)[] = [...Array(first).fill(null), ...[...Array(n)].map((_, i) => new Date(y, m, i + 1))]
      return (
        <PortalSheet title={tr('date_h')} onClose={close} foot={foot(tr('cancel'), close, tr('confirm'), () => {
          const list = targets.map((i) => { const d = new Date(sel), nx = subs[i].next; d.setHours(nx.getHours(), nx.getMinutes()); return [i, d] as [number, Date] })
          moveTo('dodate', list, tr('done_moved_h'), moveMsg(list[0][1], 'date_saved'), moveLog(subs[targets[0]].next, list[0][1]))
        }, { busy: busyKey === 'dodate' })}>
          {sumLine}
          {scopeBox}
          <View style={st.calHead}>
            <Pressable onPress={() => setCalOff(calOff - 1)} style={s.x} accessibilityLabel={tr('prev_month')}><Text style={s.xText}>‹</Text></Pressable>
            <Text style={[s.strong, { fontSize: 16 }]}>{new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(m0)}</Text>
            <Pressable onPress={() => setCalOff(calOff + 1)} style={s.x} accessibilityLabel={tr('next_month')}><Text style={s.xText}>›</Text></Pressable>
          </View>
          <View style={st.cal}>
            {wd.map((w, i) => <Text key={`w${i}`} style={st.calWd}>{w}</Text>)}
            {cells.map((dd, i) => {
              if (!dd) return <View key={`e${i}`} style={st.calCell} />
              const off = dd < min || dd > max, on = +sod(sel) === +dd
              return (
                <Pressable key={i} disabled={off} onPress={() => setDay(dd)} style={st.calCell} accessibilityRole="button" accessibilityState={{ selected: on, disabled: off }}>
                  <View style={[st.calDay, on && { backgroundColor: C.blue }]}>
                    <Text style={[st.calText, on && { color: '#FFFFFF' }, off && { opacity: 0.3 }]}>{dd.getDate()}</Text>
                  </View>
                </Pressable>
              )
            })}
          </View>
          <Text style={[s.muted, { textAlign: 'center' }]}>{tr('date_p')}</Text>
          {preview(sel)}
        </PortalSheet>
      )
    }

    // ── Recevoir maintenant : prochaine recharge dans 15 minutes ──
    case 'getnow': {
      const after = addM(new Date(), S.every)
      const [pre, post] = tr('getnow_p', { price: '\u0001', date: fd(after) }).split('\u0001')
      return (
        <PortalSheet title={tr('getnow_h')} onClose={close} foot={foot(tr('not_now'), close, tr('order_now'), () =>
          run('dogetnow', 'dogetnow', () => subscriptionApi.setDate(S.id, new Date(Date.now() + 15 * 60000).toISOString()).then(() => {}),
            () => ({ h: tr('done_getnow_h'), p: tr('done_getnow_p', { price: money(S.net, S.currency), date: fd(after) }) }),
            logAction('dogetnow'), S.id), { busy: busyKey === 'dogetnow' })}>
          <SubLine sub={S} />
          <Text style={s.body}>
            {pre}<Text style={{ color: C.blue, fontFamily: s.strong.fontFamily }}>{money(S.net, S.currency)}</Text>
            {S.oneOff > S.net ? <Text style={s.strike}> {money(S.oneOff, S.currency)}</Text> : null}{post}
          </Text>
        </PortalSheet>
      )
    }

    // ── Plus ──
    case 'more':
      return (
        <PortalSheet title={tr('more_h')} onClose={close}>
          <View style={st.menu}>
            {[['promo', 'apply_promo'], ['address', 'change_address'], ['c1', 'cancel_sub']].map(([k, l], i) => (
              <Pressable key={k} onPress={() => (k === 'c1' ? (log('cancel_start', {}, S.id), go('c1')) : go(k as Sheet['k']))} style={[st.menuRow, i < 2 && st.menuDiv]} accessibilityRole="button">
                <Text style={[s.strong, { fontSize: 15 }]}>{tr(l)}</Text>
                <Text style={{ color: C.faint, fontSize: 20 }}>›</Text>
              </Pressable>
            ))}
          </View>
        </PortalSheet>
      )

    // ── Code promo ──
    case 'promo': {
      const apply = () => {
        const code = promo.trim(); if (!code) return
        run('promo', 'promo', () => subscriptionApi.promo(S.id, code).then(() => {}),
          () => ({ h: tr('done_promo_h', { code: code.toUpperCase() }), p: tr('done_price_p', { price: money(S.net, S.currency) }) }),
          logAction('promo'), S.id)
      }
      return (
        <PortalSheet title={tr('apply_promo')} onClose={close} foot={foot(tr('cancel'), close, tr('apply'), apply, { busy: busyKey === 'promo' })}>
          <SubLine sub={S} />
          <TextInput value={promo} onChangeText={setPromo} placeholder={tr('promo_code')} placeholderTextColor={C.muted}
            autoCapitalize="characters" autoCorrect={false} returnKeyType="done" onSubmitEditing={apply} style={st.input} accessibilityLabel={tr('promo_code')} />
        </PortalSheet>
      )
    }

    // ── Adresse ──
    case 'address':
      return <AddressSheet subs={subs} cur={cur} grp={!!sheet.grp} close={close} run={run} busy={busyKey === 'doaddress'} showToast={showToast} inCancel={inCancel} why={why} />

    // ── Carte ──
    case 'card': {
      const k = cardState(subs, S)
      const c = k.c
      const send = () => run('cardmail', 'cardmail', async () => {
        const r = await subscriptionApi.paymentLink(S.id)
        if (r.alreadySent) throw Object.assign(new Error('card_wait'), { cardWait: true })
      }, () => null, logAction('cardmail'), S.id).then((ok) => { if (ok) setSheet({ k: 'cardSent' }) })
      return (
        <PortalSheet title={tr('card_h')} onClose={close}>
          {c ? (
            <View style={[s.card, { padding: 16, gap: 8, borderRadius: 16 }]}>
              <View style={[st.pillGrey]}><Text style={s.pillText}>{tr('primary')}</Text></View>
              <Text style={[s.strong, { fontSize: 16 }]}>{tr('card_ending', { brand: c.brand, last4: c.last4 })}</Text>
              {c.month ? <Text style={s.muted}>{tr('expires_on', { date: `${String(c.month).padStart(2, '0')}/${String(c.year).slice(-2)}` })}</Text> : null}
            </View>
          ) : <Text style={s.muted}>{tr('no_card')}</Text>}
          <Btn label={tr('update_card')} kind="primary" block busy={busyKey === 'cardmail'} onPress={send} />
          <Text style={s.muted}>{tr('card_mail_p')}</Text>
        </PortalSheet>
      )
    }
    case 'cardSent': {
      const [pre, post] = tr('card_sent_p', { email: '\u0001' }).split('\u0001')
      return (
        <PortalSheet onClose={() => setSheet(null)}>
          <View style={s.cmSent}>
            <View style={s.cmIc}><Icon name="mail" size={28} width={2} /></View>
            <Text style={[s.h3, { textAlign: 'center' }]}>{tr('card_sent_h')}</Text>
            <Text style={[s.body, { textAlign: 'center' }]}>{pre}<Text style={s.strong}>{email ?? ''}</Text>{post}</Text>
          </View>
          <InfoLine icon="info" text={tr('card_sent_info')} />
          <Text style={[s.small, { textAlign: 'center' }]}>{tr('card_sent_spam')}</Text>
          <Btn label={tr('card_sent_ok')} kind="primary" block onPress={() => setSheet(null)} />
        </PortalSheet>
      )
    }

    case 'done':
      return (
        <PortalSheet onClose={() => setSheet(null)}>
          <DoneView h={sheet.h} p={sheet.p} icon={sheet.icon} tone={sheet.tone} />
          <Btn label={tr('done_ok')} kind="primary" block onPress={() => setSheet(null)} />
        </PortalSheet>
      )

    // ── Annulation (c1 → cfinal) ──
    // Annulation, étape 1 (maquette « Wait. Cancel now… ») : le prix membre qu'on perd,
    // puis décaler la recharge pour le garder. Le lien du bas continue l'annulation.
    case 'c1': {
      const ch = [1, 2, 3]
      const save = S.oneOff - S.net
      const nf = S.filters || 1
      const plan = S.lines.length > 1 ? multiName(S) : tr(`c1x_plan_${S.kind}_${nf === 1 ? '1' : 'n'}`, { n: nf, m: S.every })
      const push = () => {
        const d = addM(S.next, ch[pick])
        run('doskip', 'doskip', () => subscriptionApi.setDate(S.id, d.toISOString()).then(() => {}),
          () => ({ h: tr('done_moved_h'), p: tr('moved_to', { date: fd(d) }) }),
          logAction('doskip', moveLog(S.next, d, ch[pick])), S.id)
      }
      const [gonePre, gonePost] = tr('c1x_gone', { price: '\u0001' }).split('\u0001')
      return (
        <PortalSheet onClose={close}>
          <Text style={st.c1Title} accessibilityRole="header">{tr('c1x_h')}</Text>
          <Text style={[s.muted, { marginTop: -4 }]}>{tr('c1x_p')}</Text>

          {/* Le prix membre en jeu */}
          <View style={st.c1Card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Image source={subImg(S.img)} style={st.c1Thumb} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={st.c1Caps}>{tr('your_member_price').toLocaleUpperCase()}</Text>
                <Text style={s.small} numberOfLines={2}>{plan}</Text>
              </View>
              {save > 0 ? <View style={st.c1Pill}><Text style={st.c1PillText}>−{pctOff(S.net, S.oneOff)}%</Text></View> : null}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
              <Text style={st.c1Price}>{money(S.net, S.currency)}</Text>
              {save > 0 ? <Text style={[s.strike, { fontSize: 17 }]}>{money(S.oneOff, S.currency)}</Text> : null}
            </View>
            {save > 0 ? (
              <>
                <Text style={[s.strong, { fontSize: 15 }]}>{tr('c1x_save', { amount: money(save, S.currency) })}</Text>
                <View style={st.c1Rule} />
                <Text style={[s.small, { color: C.body }]}>
                  {gonePre}<Text style={[s.strong, { color: C.ink }]}>{money(S.oneOff, S.currency)}</Text>{gonePost}
                </Text>
              </>
            ) : null}
          </View>

          {/* Décaler pour garder le prix */}
          <Label>{tr('c1x_keep')}</Label>
          {ch.map((m, i) => (
            <Opt key={m} on={i === pick} onPress={() => setPick(i)} label={plur(m, 'push_1', 'push_n')}
              tag={tr('c1x_kept', { price: money(S.net, S.currency) })} tagMuted />
          ))}
          <Btn label={tr('c1x_cta')} kind="primary" block busy={busyKey === 'doskip'} onPress={push} style={{ marginTop: 4 }} />
          <Pressable onPress={() => go('c2')} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'center', paddingVertical: 6 }}>
            <Text style={st.c1Link}>{tr('c1x_cancel')}</Text>
          </Pressable>
        </PortalSheet>
      )
    }
    case 'c2':
      return (
        <PortalSheet title={tr('c2_h')} onClose={close} onBack={() => setSheet({ k: 'c1' })}
          foot={foot(tr('keep_sub'), close, tr('cancel_sub'), () => reason && (setSubIdx(null), setWhyText(''), go('c3')), { disabled: !reason, rPrimary: false })}>
          <Text style={s.muted}>{tr('c2_p')}</Text>
          <SubLine sub={S} />
          {order.map(([id]) => <Opt key={id} on={reason === id} onPress={() => setReason(id)} label={tr(`tree.${id}.label`)} />)}
          <SavedBar sub={S} />
        </PortalSheet>
      )
    case 'c3': {
      const short = reason === 'other' && whyText.trim().length < WHY_MIN
      return (
        <PortalSheet title={tr('c3_h')} onClose={close} onBack={() => setSheet({ k: 'c2' })}
          foot={foot(tr('keep_sub'), close, tr('cancel_sub'), () => {
            if (subIdx == null) return
            if (short) return showToast(tr('fill_reason'), 'error')
            go('c4')
          }, { disabled: subIdx == null, rPrimary: false })}>
          <SubLine sub={S} />
          {node![1].map(([sid], i) => <Opt key={sid} on={subIdx === i} onPress={() => setSubIdx(i)} label={tr(`tree.${node![0]}.${sid}.label`)} />)}
          {reason === 'other' && (
            <>
              <TextInput value={whyText} onChangeText={setWhyText} multiline maxLength={300} placeholder={tr('your_reason')}
                placeholderTextColor={C.muted} style={[st.input, { minHeight: 96, borderRadius: 16, paddingTop: 12, textAlignVertical: 'top' }]} />
              <Text style={s.small}>{tr('reason_min')}{whyText.trim().length < WHY_MIN ? ` · ${whyText.trim().length} / ${WHY_MIN}` : ''}</Text>
            </>
          )}
          <SavedBar sub={S} />
        </PortalSheet>
      )
    }
    case 'c4': {
      const key = `tree.${node![0]}.${leaf![0]}`
      // Rythme désactivé (comme le site) : boutons freq / annual masqués.
      const ctas = (leaf![1] || []).filter((k) => k !== 'freq' && k !== 'annual')
      return (
        <PortalSheet title={tr('c4_h')} onClose={close} onBack={() => setSheet({ k: 'c3' })}
          foot={foot(tr('cancel_sub'), () => go(offer ? 'c5' : 'cfinal'), tr('keep_sub'), close)}>
          <SubLine sub={S} />
          <Text style={[s.body, { color: C.ink }]}>{tr(`${key}.reply`)}</Text>
          {ctas.map((k, i) => <Btn key={k} label={tr('cta_' + k)} kind={i === 0 ? 'primary' : 'outline'} block busy={k === 'pause' && busyKey === 'cta-pause'} onPress={() => ctaPress(k)} />)}
          <SavedBar sub={S} />
        </PortalSheet>
      )
    }
    case 'c5': {
      const o = offer!
      if (!offerShown.current) { offerShown.current = `${o.key}:${o.pct}%x${o.count}`; log('cancel_offer_shown', { offer: offerShown.current, ...why() }, S.id) }
      return (
        <PortalSheet title={tr('c5_h')} onClose={close} onBack={() => setSheet({ k: 'c4' })}
          foot={foot(tr('cancel_sub'), () => go('cfinal'), tr('keep_offer'), () => {
            const skip = pick === 1
            const d = addM(S.next, S.every)
            run('dooffer', 'dooffer', () => subscriptionApi.offer(S.id, o.key, skip ? d.toISOString() : undefined).then(() => {}),
              () => ({ h: tr('done_offer_h'), p: tr(skip ? 'offer_skip_ok' : 'offer_ok', { pct: o.pct }) }),
              () => { log('cancel_offer_accepted', { offer: offerShown.current, choice: skip ? 'skip' : 'discount', ...why() }, S.id); offerShown.current = null }, S.id)
          }, { busy: busyKey === 'dooffer' })}>
          <SubLine sub={S} />
          <Text style={[s.body, { color: C.ink }]}>{tr(o.count > 1 ? 'c5_p_n' : 'c5_p_1', { pct: o.pct, n: o.count })}</Text>
          <Opt on={pick === 0} onPress={() => setPick(0)} label={tr('claim_discount')} tag={tr(o.count > 1 ? 'off_n' : 'off_1', { pct: o.pct, n: o.count })} />
          <Opt on={pick === 1} onPress={() => setPick(1)} label={tr('skip_next')} tag={tr('off_kept', { pct: o.pct })} />
          <SavedBar sub={S} />
        </PortalSheet>
      )
    }
    case 'cfinal': {
      const items = [
        S.oneOff > S.net ? tr('cf_1', { price: money(S.net, S.currency), full: money(S.oneOff, S.currency) }) : null,
        tr('cf_2', { n: Math.max(1, S.orders) }), tr('cf_3'), tr('cf_4'),
      ].filter(Boolean) as string[]
      return (
        <PortalSheet title={tr('cf_h')} onClose={close} onBack={() => setSheet({ k: 'c3' })}
          foot={(
            <>
              <Btn label={tr('keep_sub')} kind="primary" onPress={close} style={{ flex: 1 }} />
              <Btn label={tr('cancel_sub')} busy={busyKey === 'docancel'} style={{ flex: 1 }} onPress={() =>
                run('docancel', 'docancel', () => subscriptionApi.cancelFor(S.id, feedback(), whyText.trim()).then(() => {}),
                  () => ({ h: tr('done_cancel_h'), p: tr('done_cancel_p') }),
                  () => log('cancel_done', { why: whyText ? whyText.slice(0, 300) : null, ...why() }, S.id), S.id)} />
            </>
          )}>
          <SubLine sub={S} />
          <Text style={s.body}>{tr('cf_lose')}</Text>
          <View style={{ gap: 6 }}>
            {items.map((x) => <Text key={x} style={[s.body, { color: C.ink }]}>•  {x}</Text>)}
          </View>
        </PortalSheet>
      )
    }
  }
  return null
}

// ─── Adresse (section 7.5 du guide) ──────────────────────────────

function AddressSheet({ subs, cur, grp, close, run, busy, showToast, inCancel, why }: {
  subs: Sub[]; cur: number; grp: boolean; close: () => void; run: SheetsProps['run']; busy: boolean
  showToast: SheetsProps['showToast']; inCancel: string | null; why: () => object
}) {
  const S = subs[cur], a = S.address
  const key = (x: typeof a) => [x.firstName, x.lastName, x.address1, x.address2, x.city, x.zip, x.countryCode].map((v) => String(v || '').trim().toLowerCase()).join('|')
  const same = subs.map((_, i) => i).filter((i) => subs[i].address.countryCode === a.countryCode)
  const base = grp ? same.filter((i) => key(subs[i].address) === key(a)) : [cur]
  const states = statesOf(a.countryCode)
  const curState = a.provinceCode || (states.find(([, n]) => n.toLowerCase() === String(a.province || '').toLowerCase()) || [''])[0]
  const [f, setF] = useState({ name: [a.firstName, a.lastName].join(' ').trim(), address1: a.address1, address2: a.address2, city: a.city, zip: a.zip, provinceCode: curState })
  const [all, setAll] = useState(false)
  const [stateOpen, setStateOpen] = useState(false)
  const names = (l: number[]) => joinNames(l.map((i) => subName(subs, i, same)))
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v })

  const save = () => {
    const v = Object.fromEntries(Object.entries(f).map(([k, x]) => [k, String(x ?? '').trim()])) as typeof f
    if (!v.name || !v.address1 || !v.city || !v.zip) return showToast(tr('fill_fields'), 'error')
    if (states.length && !v.provinceCode) return showToast(tr('fill_state'), 'error')
    const sp = v.name.split(' ')
    const ch: Record<string, string> = { firstName: sp.shift()!, lastName: sp.join(' '), address1: v.address1, address2: v.address2, city: v.city, zip: v.zip }
    if (states.length) { ch.provinceCode = v.provinceCode; ch.province = (states.find(([c]) => c === v.provinceCode) || [])[1] || '' }
    const list = all ? same : base
    const addr = [ch.address1, ch.address2, [ch.zip, ch.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
    run('doaddress', 'doaddress', async () => {
      for (const i of list) await subscriptionApi.address(subs[i].id, { ...subs[i].address, ...ch })
    }, () => ({ h: tr('address_saved'), p: tr(list.length > 1 ? 'done_addr_p_n' : 'done_addr_p', { addr, n: list.length }) }),
    () => log('action_done', { action: 'doaddress', subs: list.length, scope: all ? 'all' : list.length > 1 ? 'group' : 'one', suggested: false, ...(inCancel ? { in_cancel: inCancel, ...why() } : {}) }, S.id), S.id)
  }

  const field = (k: keyof typeof f, label: string, ac: any) => (
    <TextInput value={f[k]} onChangeText={set(k)} placeholder={tr(label)} placeholderTextColor={C.muted} accessibilityLabel={tr(label)} autoComplete={ac} style={st.input} />
  )
  return (
    <PortalSheet title={tr('address_h')} onClose={close} foot={(
      <>
        <Btn label={tr('back')} onPress={close} style={{ flex: 1 }} />
        <Btn label={tr('save')} kind="primary" onPress={save} busy={busy} style={{ flex: 1 }} />
      </>
    )}>
      {field('name', 'name', 'name')}
      {field('address1', 'address', 'address-line1')}
      {field('address2', 'address2', 'address-line2')}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>{field('city', 'city', 'address-level2' as any)}</View>
        <View style={{ flex: 1 }}>{field('zip', 'postcode', 'postal-code')}</View>
      </View>
      {states.length > 0 && (
        <>
          <Pressable onPress={() => setStateOpen(!stateOpen)} style={[st.input, { justifyContent: 'center' }]} accessibilityRole="button" accessibilityLabel={tr('state')}>
            <Text style={{ fontSize: 15, color: f.provinceCode ? C.ink : C.muted }}>{(states.find(([c]) => c === f.provinceCode) || [])[1] || tr('state')}</Text>
          </Pressable>
          {stateOpen && (
            <View style={st.menu}>
              {states.map(([c, n], i) => (
                <Pressable key={c} onPress={() => { set('provinceCode')(c); setStateOpen(false) }} style={[st.menuRow, i < states.length - 1 && st.menuDiv]}>
                  <Text style={[s.strong, { fontSize: 15, color: c === f.provinceCode ? C.blue : C.ink }]}>{n}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </>
      )}
      <View style={[st.input, { justifyContent: 'center', backgroundColor: C.surface }]}>
        <Text style={{ fontSize: 15, color: C.muted }}>{a.country || a.countryCode}</Text>
      </View>
      <Text style={s.small}>{tr('country_note')}</Text>
      {same.length > base.length ? (
        <View style={{ gap: 8 }}>
          <Label>{tr('apply_to')}</Label>
          <OptCard on={!all} onPress={() => setAll(false)} title={base.length > 1 ? tr('addr_scope_n', { n: base.length }) : tr('addr_scope_one')} sub={names(base)} />
          <OptCard on={all} onPress={() => setAll(true)} title={tr('addr_scope_all', { n: same.length })} sub={names(same)} />
        </View>
      ) : base.length > 1 ? <Text style={s.muted}>{tr('address_used_by', { names: names(base) })}</Text> : null}
    </PortalSheet>
  )
}

const st = StyleSheet.create({
  c1Title: { fontFamily: s.h1.fontFamily, fontSize: 24, lineHeight: 29, letterSpacing: -0.48, color: C.ink },
  c1Card: { borderWidth: 1, borderColor: C.line, borderRadius: 20, padding: 16, gap: 10 },
  c1Thumb: { width: 48, height: 48, borderRadius: 12, backgroundColor: C.surface },
  c1Caps: { fontFamily: s.label.fontFamily, fontSize: 12, letterSpacing: 0.6, color: C.ink },
  c1Pill: { backgroundColor: C.blueSoft, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 10 },
  c1PillText: { fontFamily: s.label.fontFamily, fontSize: 13, color: C.blue },
  c1Price: { fontFamily: s.h1.fontFamily, fontSize: 32, lineHeight: 38, letterSpacing: -0.64, color: C.blue },
  c1Rule: { height: 1, backgroundColor: C.line },
  c1Link: { fontFamily: s.small.fontFamily, fontSize: 14, color: C.muted, textDecorationLine: 'underline' },
  calHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cal: { flexDirection: 'row', flexWrap: 'wrap' },
  calWd: { width: `${100 / 7}%`, textAlign: 'center', fontSize: 11, fontFamily: s.label.fontFamily, color: C.muted, paddingVertical: 4 },
  calCell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 3 },
  calDay: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  calText: { fontSize: 15, color: C.ink, fontVariant: ['tabular-nums'] },
  menu: { borderWidth: 1, borderColor: C.line, borderRadius: 16, overflow: 'hidden' },
  menuRow: { minHeight: 52, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  menuDiv: { borderBottomWidth: 1, borderBottomColor: C.line },
  input: { minHeight: 52, borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 18, fontSize: 15, color: C.ink, backgroundColor: C.raised },
  pillGrey: { alignSelf: 'flex-start', backgroundColor: C.surface, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 10 },
})
