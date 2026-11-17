import { Image, Linking, StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { useEffect, useRef } from 'react'
import { fd, money, plur, tr } from '../../lib/portal/i18n'
import { cardState, days, filterSwap, groupOf, inDays, kindOf, multiName, planLines, Sub } from '../../lib/portal/model'
import { log } from '../../lib/portal/log'
import { Btn, C, Card, DiscountTags, Icon, Label, Pill, s, SectionHead, subImg } from './ui'
import { usePortal } from './Portal'

// Accueil du portail (vue « home » du site), placé en haut de l'onglet Commandes :
// alerte carte, une carte par abonnement (ou « Livrés ensemble »), rappel des filtres.

const SHOP_URL = 'https://puurefilters.com'

export function PortalHome() {
  const { subs, state, load } = usePortal()
  const logged = useRef(false)
  useEffect(() => {
    if (state !== 'ready' || logged.current) return
    logged.current = true
    log('home_view', { subs: subs.length, paused: subs.filter((x) => x.status === 'PAUSED').length, disc: subs.filter((x) => x.discounts.length).length })
  }, [state])

  if (state === 'loading') return <HomeSkeleton />
  if (state === 'error') {
    return (
      <Card>
        <Text style={s.h3}>{tr('error_title')}</Text>
        <Text style={s.muted}>{tr('error_text')}</Text>
        <Btn label={tr('retry')} kind="primary" onPress={load} style={{ alignSelf: 'flex-start' }} />
      </Card>
    )
  }
  if (!subs.length) {
    return (
      <View style={{ gap: 12 }}>
        <SectionHead title={tr('no_sub_t')} sub={tr('no_sub_p')} />
        <Btn label={tr('shop_now')} kind="primary" onPress={() => Linking.openURL(SHOP_URL)} style={{ alignSelf: 'flex-start' }} />
      </View>
    )
  }

  const done = new Set<number>()
  return (
    <View style={{ gap: 12 }}>
      <PayAlert />
      <SectionHead title={tr(subs.length > 1 ? 'my_subs' : 'my_sub')} sub={subs.length > 1 ? tr('n_subs', { n: subs.length }) : undefined} />
      {subs.map((x, i) => {
        if (done.has(i)) return null
        const g = groupOf(subs, i)
        if (g) { g.forEach((k) => done.add(k)); return <Together key={x.id} g={g} /> }
        return <NextCard key={x.id} i={i} />
      })}
      <FilterReminder />
    </View>
  )
}

/** Carte d'un abonnement : date, produit, prix, actions principales, lien « Gérer ». */
export function NextCard({ i }: { i: number }) {
  const { subs, open, resume, busyKey } = usePortal()
  const x = subs[i]
  const paused = x.status === 'PAUSED'
  const multi = x.lines.length > 1
  const name = multi ? multiName(x) : x.lines[0]?.title ?? ''
  return (
    <Card style={paused ? { backgroundColor: C.surface, borderWidth: 1.5 } : undefined}>
      <View style={st.head}>
        <View style={{ flex: 1, gap: 6 }}>
          {paused && <Pill tone="pause" text={tr('paused_pill')} />}
          <Label>{paused ? name : tr('card_label', { name, n: Math.max(0, days(x.next)) })}</Label>
          <Text style={st.date}>{paused ? tr('paused_none') : fd(x.next)}</Text>
        </View>
        {!multi && <Image source={subImg(x.img)} style={st.thumb} />}
      </View>
      {multi ? <MultiList sub={x} /> : null}
      <View style={{ gap: 4 }}>
        {!multi && planLines(x).map((l) => <Text key={l} style={st.line}>{l}</Text>)}
        <DiscountTags sub={x} />
        <Text style={s.small}>
          <Text style={s.strong}>{money(x.net, x.currency)}</Text>
          {x.off > 0 ? <Text style={s.strike}> {money(x.price, x.currency)}</Text> : null}
          {' · '}{tr(x.delivery > 0 ? 'member_price_line_ship' : 'member_price_line', { ship: money(x.delivery, x.currency) })}
        </Text>
      </View>
      <View style={st.acts}>
        {paused
          ? <Btn label={tr('resume')} kind="primary" busy={busyKey === `resume-${i}`} onPress={() => resume(i)} style={{ width: '100%' }} />
          : <Btn label={tr('get_it_now')} kind="primary" onPress={() => open('getnow', i)} style={{ width: '100%' }} />}
        {!paused && (
          <>
            <Btn label={tr('skip')} onPress={() => open('skip', i)} style={{ flex: 1 }} />
            <Btn label={tr('reschedule')} onPress={() => open('date', i)} style={{ flex: 1 }} />
          </>
        )}
      </View>
      <Btn kind="ghost" arrow label={tr('manage_this')} onPress={() => router.push({ pathname: '/subscription-detail', params: { contractId: x.id } })} />
    </Card>
  )
}

/** Abonnement à plusieurs produits : une ligne et un prix par produit, un seul colis. */
export function MultiList({ sub, price = true }: { sub: Sub; price?: boolean }) {
  return (
    <View style={st.mlBox}>
      {sub.lines.map((l) => (
        <View key={l.id} style={st.mlRow}>
          <Image source={subImg(l.img)} style={st.mlImg} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.strong}>{(l.qty > 1 ? l.qty + ' × ' : '') + l.title}</Text>
            <Text style={s.small}>{tr('line_every', { what: l.variantTitle || plur(l.qty, 'n_item', 'n_items'), n: sub.every })}</Text>
          </View>
          {price && <Text style={s.strong}>{money(l.price * l.qty, sub.currency)}</Text>}
        </View>
      ))}
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Icon name="box" size={16} />
        <Text style={[s.small, { flex: 1 }]}>{tr('multi_note', { n: sub.lines.length })}</Text>
      </View>
    </View>
  )
}

/** « Livrés ensemble » : actions communes, puis les cartes de chaque abonnement. */
function Together({ g }: { g: number[] }) {
  const { subs, open } = usePortal()
  const s0 = subs[g[0]], two = g.length === 2
  return (
    <View style={st.tgWrap}>
      <View style={{ flexDirection: 'row', gap: 12, padding: 10, paddingBottom: 4 }}>
        <View style={st.tgIc}><Icon name="box" /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Label style={{ color: C.blue }}>{tr('tg_label', { n: Math.max(0, days(s0.next)) })}</Label>
          <Text style={st.tgDate}>{fd(s0.next)}</Text>
          <Text style={[s.small, { color: C.body, marginTop: 4 }]}>{tr('tg_note')}</Text>
        </View>
      </View>
      <View style={{ gap: 8, paddingHorizontal: 10, paddingBottom: 6 }}>
        <Btn label={two ? tr('tg_skip_2') : tr('tg_skip_n', { n: g.length })} onPress={() => open('skip', g[0], { all: true })} />
        <Btn label={two ? tr('tg_date_2') : tr('tg_date_n', { n: g.length })} onPress={() => open('date', g[0], { all: true })} />
      </View>
      {g.map((i) => <NextCard key={subs[i].id} i={i} />)}
    </View>
  )
}

/** Alerte carte expirée ou qui expire dans 60 jours. */
export function PayAlert() {
  const { subs, open } = usePortal()
  const k = cardState(subs)
  if (k.state === 'ok' || !k.c) return null
  const exp = k.state === 'expired'
  const next = fd(new Date(Math.min(...subs.map((q) => +q.next))))
  const i = Math.max(0, subs.indexOf(k.s!))
  return (
    <View style={[st.alert, exp && { borderColor: '#F3C2C4' }]}>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <View style={[st.alertIc, exp && { backgroundColor: C.redSoft }]}><Icon name="card" color={exp ? C.red : C.amber} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[s.strong, { fontFamily: s.label.fontFamily, fontSize: 15 }]}>
            {exp ? tr('card_expired_t', { brand: k.c.brand, last4: k.c.last4 }) : tr('card_soon_t', { brand: k.c.brand, last4: k.c.last4, when: inDays(k.days) })}
          </Text>
          <Text style={[s.small, { color: C.body }]}>{exp ? tr('card_expired_p', { date: next }) : tr('card_soon_p', { date: next })}</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Btn size="sm" kind="primary" label={tr('add_new_card')} onPress={() => open('card', i)} />
      </View>
    </View>
  )
}

/** « Changez vos filtres à temps » : prochain changement par abonnement. */
function FilterReminder() {
  const { subs } = usePortal()
  return (
    <View style={st.remind}>
      <View style={st.rmIc}><Icon name="dropIn" /></View>
      <View style={{ flex: 1 }}>
        <Text style={[s.strong, { fontFamily: s.label.fontFamily, fontSize: 15 }]}>{tr('remind_t')}</Text>
        <Text style={[s.small, { color: C.body, marginTop: 2, marginBottom: 8 }]}>{tr('remind_p')}</Text>
        {subs.map((q) => {
          const r = filterSwap(q)
          const when = r.starts ? tr('first_filter', { date: fd(r.last), n: r.iv }) : tr('next_swap', { when: inDays(days(r.next)), date: fd(r.next) })
          return (
            <View key={q.id} style={{ paddingVertical: 4 }}>
              <Text style={s.small}><Text style={s.strong}>{tr('kind_' + kindOf(q.lines[0]?.title ?? ''))}</Text> · {plur(r.iv, 'every_month', 'every_months')}</Text>
              <Text style={st.rmDate}>{when}</Text>
            </View>
          )
        })}
      </View>
    </View>
  )
}

function HomeSkeleton() {
  return (
    <Card>
      {[40, 70, 55, 90].map((w, i) => <View key={i} style={{ width: `${w}%`, height: i === 1 ? 32 : 14, borderRadius: 8, backgroundColor: C.line }} />)}
    </Card>
  )
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  date: { fontFamily: s.h1.fontFamily, fontSize: 32, lineHeight: 36, letterSpacing: -0.96, color: C.ink, marginTop: 2 },
  thumb: { width: 88, height: 88, borderRadius: 16, backgroundColor: C.surface },
  line: { fontFamily: s.strong.fontFamily, fontSize: 16, lineHeight: 22, color: C.ink },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  mlBox: { backgroundColor: C.surface, borderRadius: 16, padding: 12, gap: 10 },
  mlRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mlImg: { width: 44, height: 44, borderRadius: 12, backgroundColor: C.raised },
  tgWrap: { borderWidth: 1.5, borderColor: 'rgba(39,100,255,0.22)', borderRadius: 32, padding: 10, gap: 10, backgroundColor: C.blueSoft },
  tgDate: { fontFamily: s.h1.fontFamily, fontSize: 22, lineHeight: 26, letterSpacing: -0.44, color: C.ink, marginTop: 2 },
  tgIc: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.raised, alignItems: 'center', justifyContent: 'center' },
  alert: { backgroundColor: C.raised, borderWidth: 1, borderColor: '#F1D9A8', borderRadius: 24, padding: 18, gap: 12 },
  alertIc: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#FFF4E0', alignItems: 'center', justifyContent: 'center' },
  remind: { flexDirection: 'row', gap: 14, backgroundColor: C.raised, borderWidth: 1, borderColor: C.line, borderRadius: 24, padding: 18 },
  rmIc: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.blueSoft, alignItems: 'center', justifyContent: 'center' },
  rmDate: { fontFamily: s.label.fontFamily, fontSize: 13, color: C.blue },
})
