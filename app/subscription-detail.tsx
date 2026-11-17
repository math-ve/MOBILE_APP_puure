import { useCallback, useEffect, useRef, useState } from 'react'
import { Image, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { FlowScreen } from '../components/ds/Flow'
import { StaticTabBar, TAB_BAR_SPACE } from '../components/ui/TabBar'
import { PortalProvider, usePortal } from '../components/portal/Portal'
import { Btn, C, Card, CreditCard, DiscountTags, Icon, Label, Pill, s, SectionHead, subImg } from '../components/portal/ui'
import { subscriptionApi } from '../lib/subscriptionApi'
import { fd, money, plur, tr } from '../lib/portal/i18n'
import { cardState, groupOf, inDays, joinNames, multiName, pctOff, planLines, subName } from '../lib/portal/model'
import { log } from '../lib/portal/log'
import { useToast } from '../hooks/useToast'

// « Votre abonnement » : vue « sub » du portail My Puure du site (actions,
// paiement, prix membre, livraison, récapitulatif et code promo). Les actions
// s'ouvrent dans les fenêtres du portail (components/portal/Portal.tsx).
// open=reschedule|payment|address : fenêtre à ouvrir à l'arrivée (notifications).

export default function SubscriptionScreen() {
  const { contractId, open } = useLocalSearchParams<{ contractId: string; open?: string }>()
  return (
    <View style={{ flex: 1, backgroundColor: C.surface }}>
      <PortalProvider>
        <SubView contractId={contractId} open={open} />
      </PortalProvider>
      <StaticTabBar active="orders" />
    </View>
  )
}

function SubView({ contractId, open: openParam }: { contractId: string; open?: string }) {
  const { subs, state, load, open, resume, busyKey } = usePortal()
  const { showToast } = useToast()
  const [refreshing, setRefreshing] = useState(false)
  const [promo, setPromo] = useState('')
  const [applying, setApplying] = useState<string | null>(null)
  const handled = useRef(false)
  const i = subs.findIndex((x) => x.id === String(contractId))
  const x = subs[i]

  // Fenêtre demandée par une notification : décaler, carte ou adresse.
  useEffect(() => {
    if (handled.current || state !== 'ready' || i < 0 || !openParam) return
    handled.current = true
    const k = ({ reschedule: 'skip', payment: 'card', address: 'address' } as const)[openParam as 'reschedule']
    if (k) open(k, i)
  }, [state, i, openParam])

  const refresh = useCallback(async () => {
    setRefreshing(true)
    try { await load() } finally { setRefreshing(false) }
  }, [load])

  if (state !== 'ready' || !x) {
    return (
      <FlowScreen onBack={() => router.back()} bottomSpace={TAB_BAR_SPACE + 12} centered={state !== 'loading'}>
        {state === 'loading' ? <Card>{[40, 70, 55].map((w, k) => <View key={k} style={{ width: `${w}%`, height: k === 1 ? 32 : 14, borderRadius: 8, backgroundColor: C.line }} />)}</Card> : (
          <Card>
            <Text style={s.h3}>{tr(state === 'error' ? 'error_title' : 'no_sub_t')}</Text>
            <Text style={s.muted}>{tr(state === 'error' ? 'error_text' : 'no_sub_p')}</Text>
            <Btn label={tr(state === 'error' ? 'retry' : 'back_home')} kind="primary" style={{ alignSelf: 'flex-start' }} onPress={state === 'error' ? load : () => router.back()} />
          </Card>
        )}
      </FlowScreen>
    )
  }

  const paused = x.status === 'PAUSED'
  const multi = x.lines.length > 1
  const save = x.oneOff - x.net
  const perYear = Math.round(12 / x.every) * (x.oneOff - x.netRec)
  const g = groupOf(subs, i)
  const a = x.address
  const ship = [[a.firstName, a.lastName].join(' ').trim(), [a.address1, a.address2].filter(Boolean).join(' '), [a.city, a.zip].filter(Boolean).join(', '), a.country].filter(Boolean).join(' · ')
  const k = cardState(subs, x)

  /** Code promo et « Retirer » : mêmes messages que le site, confirmation par message. */
  const applyPromo = async () => {
    const code = promo.trim(); if (!code) return
    setApplying('promo')
    try {
      await subscriptionApi.promo(x.id, code)
      log('action_done', { action: 'promo' }, x.id)
      await load(); setPromo('')
      showToast(tr('done_promo_h', { code: code.toUpperCase() }), 'success')
    } catch (e: any) {
      const r = String(e?.message ?? '')
      log('action_failed', { action: 'promo', status: e?.appstleStatus ?? null, reason: r.slice(0, 140) }, x.id)
      showToast(tr(/already applied/i.test(r) ? 'promo_already' : /billing operation/i.test(r) ? 'busy_billing' : e?.appstleStatus === 400 ? (/cannot be applied to subscriptions/i.test(r) ? 'promo_nosub' : 'promo_bad') : 'error_action'), 'error')
    } finally { setApplying(null) }
  }
  const removeDiscount = async (id: string) => {
    setApplying(id)
    try {
      await subscriptionApi.removeDiscount(x.id, id)
      log('action_done', { action: 'rmdisc', discount: id.split('/').pop() }, x.id)
      await load()
      showToast(tr('disc_removed'), 'success')
    } catch (e: any) {
      log('action_failed', { action: 'rmdisc', status: e?.appstleStatus ?? null, reason: String(e?.message ?? '').slice(0, 140) }, x.id)
      showToast(tr('error_action'), 'error')
    } finally { setApplying(null) }
  }

  const lines = x.lines.map((l) => (
    <View key={l.id} style={st.prod}>
      <Image source={subImg(l.img)} style={st.prodImg} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.strong}>{l.title}</Text>
        <Text style={s.small}>{tr('line_every', { what: l.variantTitle || plur(l.qty, 'n_item', 'n_items'), n: x.every })}</Text>
      </View>
      {multi && <Text style={s.strong}>{money(l.price * l.qty, x.currency)}</Text>}
    </View>
  ))
  const refillCard = <Card><Label>{tr('in_refill')}</Label>{lines}</Card>

  return (
    <FlowScreen onBack={() => router.back()} bottomSpace={TAB_BAR_SPACE + 12}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.blue} />}>
      {/* En-tête : abonnement, rang de la recharge, prix, prochaine date. */}
      <View style={{ gap: 20 }}>
        <View style={{ gap: 8 }}>
          <Text style={s.small}>{tr('your_sub')} · <Text style={{ color: C.blue }}>{tr('refill_n_of', { n: Math.max(1, x.orders) })}</Text></Text>
          <Text style={s.h1} accessibilityRole="header">{multi ? multiName(x) : planLines(x).join('\n')}</Text>
          {multi && <Text style={[s.body]}>{tr('multi_note', { n: x.lines.length })}</Text>}
          <Text style={s.body}>
            <Text style={s.strong}>{money(x.net, x.currency)}</Text>
            {x.off > 0 ? <Text style={s.strike}> {money(x.price, x.currency)}</Text> : null}
            {!paused && <>{' · '}{tr('next_refill_l')} <Text style={{ color: C.blue, fontFamily: s.strong.fontFamily }}>{fd(x.next)}</Text></>}
          </Text>
          <DiscountTags sub={x} />
          {paused && (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <Pill tone="pause" text={tr('paused_pill')} />
              <Text style={s.body}>{tr('paused_none')}</Text>
            </View>
          )}
        </View>
        {g && (
          <View style={st.tgInfo}>
            <Icon name="box" size={18} />
            <Text style={[s.small, { color: C.ink, flex: 1 }]}>
              {tr('tg_with', { names: joinNames(g.filter((j) => j !== i).map((j) => subName(subs, j, g, true))), date: fd(x.next) })}
            </Text>
          </View>
        )}
        <View style={st.acts}>
          {paused
            ? <Btn size="act" kind="primary" label={tr('resume')} busy={busyKey === `resume-${i}`} onPress={() => resume(i)} style={{ flex: 1 }} />
            : <Btn size="act" kind="primary" label={tr('get_now')} onPress={() => open('getnow', i)} style={{ flex: 1 }} />}
          {!paused && <Btn size="act" label={tr('date')} onPress={() => open('date', i)} style={{ flex: 1 }} />}
          {!paused && <Btn size="act" label={tr('skip')} onPress={() => open('skip', i)} style={{ flex: 1 }} />}
          <Btn size="act" label={tr('more')} onPress={() => open('more', i)} style={{ flex: 1 }} />
        </View>
        {multi && refillCard}
      </View>

      {/* Paiement */}
      <View style={st.section}>
        <SectionHead title={tr('payment')} sub={tr('payment_p')} />
        {k.c ? (
          <>
            <CreditCard card={k.c} tag={tr('primary')} onPress={() => open('card', i)}
              status={k.state === 'ok' ? { text: tr('valid'), tone: 'ok' } : k.state === 'soon' ? { text: tr('expires_when', { when: inDays(k.days) }), tone: 'soon' } : { text: tr('expired'), tone: 'expired' }} />
            <Btn kind="primary" label={tr('update_card')} onPress={() => open('card', i)} style={{ alignSelf: 'flex-start' }} />
            <Text style={[s.small, { fontSize: 13 }]}>{tr('shop_pay_note')}</Text>
          </>
        ) : <Text style={s.muted}>{tr('no_card')}</Text>}
      </View>

      {/* Prix membre */}
      <View style={st.section}>
        {save > 0 && (
          <Card>
            <View style={st.spread}>
              <Label style={{ color: C.blue }}>{tr('your_member_price')}</Label>
              <Pill tone="blue" text={`−${pctOff(x.net, x.oneOff)}%`} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
              <Text style={st.mpPrice}>{money(x.net, x.currency)}</Text>
              <Text style={[s.strike, { fontSize: 14 }]}>{money(x.oneOff, x.currency)}</Text>
              <Text style={s.muted}>{tr('per_refill')}</Text>
            </View>
            <Text style={s.muted}>{tr('member_save', { save: money(save, x.currency), year: money(perYear, x.currency), full: money(x.oneOff, x.currency) })}</Text>
            {x.discounts.map((d) => (
              <View key={d.id} style={st.tgInfo}>
                <Icon name="gift" size={18} />
                <Text style={[s.small, { color: C.ink, flex: 1 }]}>
                  {tr(!d.known ? 'disc_incl_x' : d.left != null ? (d.left === 1 ? 'disc_incl_1' : 'disc_incl_n') : 'disc_incl', { code: d.title || tr('disc_code'), off: d.known ? money(d.off, x.currency) : '', n: d.left })}
                </Text>
              </View>
            ))}
          </Card>
        )}
        {!multi && refillCard}
      </View>

      {/* Livraison et récapitulatif */}
      <View style={st.section}>
        <SectionHead title={tr('delivery')} />
        <Pressable onPress={() => open('address', i)} style={st.list} accessibilityRole="button">
          <Icon name="pin" size={22} width={1.8} />
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={[s.strong, { fontSize: 15 }]}>{tr('delivery_address')}</Text>
            <Text style={[s.small, { fontSize: 13 }]}>{ship}</Text>
          </View>
          <Text style={{ color: C.faint, fontSize: 20 }}>›</Text>
        </Pressable>
        <Card style={{ gap: 10 }}>
          <View style={st.spread}><Text style={s.body}>{tr('subtotal')}</Text><Text style={s.strong}>{money(x.price, x.currency)}</Text></View>
          <View style={st.spread}><Text style={s.body}>{tr('shipping')}</Text><Text style={s.strong}>{x.delivery > 0 ? money(x.delivery, x.currency) : tr('free')}</Text></View>
          {x.discounts.map((d) => (
            <View key={d.id} style={[st.spread, { alignItems: 'flex-start' }]}>
              <View style={{ flex: 1, gap: 2, alignItems: 'flex-start' }}>
                <Text style={s.strong}>{d.title || tr('disc_code')}</Text>
                <Text style={s.small}>{[d.pct != null ? `−${d.pct}%` : '', d.left != null ? plur(d.left, 'disc_left_1', 'disc_left_n') : tr('disc_every')].filter(Boolean).join(' · ')}</Text>
                <Btn kind="ghost" label={tr('disc_remove')} busy={applying === d.id} onPress={() => removeDiscount(d.id)} style={{ minHeight: 44 }} />
              </View>
              <Text style={[s.strong, { color: C.blue }]}>{d.known ? `−${money(d.off, x.currency)}` : tr('disc_on')}</Text>
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput value={promo} onChangeText={setPromo} placeholder={tr('promo_code')} placeholderTextColor={C.muted}
              autoCapitalize="characters" autoCorrect={false} returnKeyType="done" onSubmitEditing={applyPromo}
              style={st.input} accessibilityLabel={tr('promo_code')} />
            <Btn size="sm" label={tr('apply')} busy={applying === 'promo'} onPress={applyPromo} style={{ minHeight: 48 }} />
          </View>
          <View style={[st.spread, st.total]}>
            <Text style={[s.strong, { fontSize: 16 }]}>{tr('total')}</Text>
            <Text style={[s.strong, { fontSize: 18 }]}>{money(x.net + x.delivery, x.currency)}</Text>
          </View>
        </Card>
      </View>
    </FlowScreen>
  )
}

const st = StyleSheet.create({
  section: { gap: 12, marginTop: 12 },
  acts: { flexDirection: 'row', gap: 8 },
  spread: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  tgInfo: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: C.blueSoft, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14 },
  prod: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  prodImg: { width: 56, height: 56, borderRadius: 14, backgroundColor: C.surface },
  mpPrice: { fontFamily: s.h1.fontFamily, fontSize: 28, letterSpacing: -0.56, color: C.blue },
  list: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 14, paddingHorizontal: 18, backgroundColor: C.raised, borderWidth: 1, borderColor: C.line, borderRadius: 24 },
  input: { flex: 1, minHeight: 48, borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 18, fontSize: 15, color: C.ink, backgroundColor: C.raised },
  total: { paddingTop: 12, borderTopWidth: 1, borderTopColor: C.line },
})
