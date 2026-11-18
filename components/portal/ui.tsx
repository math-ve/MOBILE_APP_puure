import { ReactNode, useEffect, useRef } from 'react'
import {
  ActivityIndicator, Animated, Easing, Image, KeyboardAvoidingView, Modal, Pressable, ScrollView,
  StyleSheet, Text, TextStyle, View, ViewStyle,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Circle, Path, Rect } from 'react-native-svg'
import { ds, typography } from '../../lib/theme'
import { fd, money, tr } from '../../lib/portal/i18n'
import { Card as CardT, multiName, planLines, Sub } from '../../lib/portal/model'

// Briques visuelles du portail « My Puure » du site (section-my-puure-portal.css) :
// boutons pilule contour bleu, cartes 24 px, options radio, fenêtre du bas avec
// croix et pied à deux boutons. Couleurs : jetons ds (les mêmes que le site).

const F = typography.fontFamily
export const C = { ...ds, faint: '#9AA0B1', green: '#2FBF71', onNavy: '#B8C2DE' }

// ─── Icônes (tracés du site) ─────────────────────────────────────

const ICONS: Record<string, string[]> = {
  pause: ['M9 6v12M15 6v12'],
  drop: ['M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z'],
  dropIn: ['M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z', 'M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5'],
  gift: ['M12 8v13M3 12h18M12 8S10 3 7.5 4.5 9 8 12 8zm0 0s2-5 4.5-3.5S15 8 12 8z'],
  box: ['M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8'],
  mail: ['M3.5 7l8.5 6 8.5-6'],
  card: ['M2.5 10h19'],
  pin: ['M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z'],
  check: ['M5 12l5 5L20 7'],
  arrow: ['M5 12h14M13 6l6 6-6 6'],
  info: ['M12 11v5M12 8h.01'],
}

export function Icon({ name, size = 20, color = C.blue, width = 1.9 }: { name: string; size?: number; color?: string; width?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
      {name === 'gift' && <Rect x={3} y={8} width={18} height={13} rx={2} />}
      {name === 'mail' && <Rect x={3} y={5} width={18} height={14} rx={2.5} />}
      {name === 'card' && <Rect x={2.5} y={5} width={19} height={14} rx={2.5} />}
      {name === 'pin' && <Circle cx={12} cy={9.5} r={2.5} />}
      {name === 'info' && <Circle cx={12} cy={12} r={9} />}
      {(ICONS[name] ?? []).map((d, i) => <Path key={i} d={d} />)}
    </Svg>
  )
}

// ─── Boutons ─────────────────────────────────────────────────────

type BtnProps = {
  label: string
  onPress: () => void
  kind?: 'outline' | 'primary' | 'ghost'
  size?: 'md' | 'sm' | 'act'
  block?: boolean
  busy?: boolean
  disabled?: boolean
  arrow?: boolean
  style?: ViewStyle
  color?: string
}

export function Btn({ label, onPress, kind = 'outline', size = 'md', block, busy, disabled, arrow, style, color }: BtnProps) {
  const primary = kind === 'primary'
  const fg = color ?? (primary ? '#FFFFFF' : C.blue)
  return (
    <Pressable
      onPress={busy || disabled ? undefined : onPress}
      accessibilityRole="button"
      accessibilityState={{ busy: !!busy, disabled: !!disabled }}
      style={({ pressed }) => [
        s.btn,
        size === 'sm' && s.btnSm,
        size === 'act' && s.btnAct,
        primary && s.btnPrimary,
        kind === 'ghost' && s.btnGhost,
        block && { alignSelf: 'stretch' },
        disabled && { opacity: 0.4 },
        pressed && kind !== 'ghost' && { transform: [{ scale: 0.98 }] },
        pressed && kind === 'ghost' && { opacity: 0.6 },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : (
        <>
          <Text style={[s.btnText, size === 'sm' && { fontSize: 14 }, kind === 'ghost' && { fontFamily: F.semiBold }, { color: fg }]} numberOfLines={2}>
            {label}
          </Text>
          {arrow && <Icon name="arrow" size={16} color={fg} width={2} />}
        </>
      )}
    </Pressable>
  )
}

// ─── Textes et blocs ─────────────────────────────────────────────

export const Label = ({ children, style }: { children: ReactNode; style?: TextStyle }) => (
  <Text style={[s.label, style]}>{typeof children === 'string' ? children.toLocaleUpperCase() : children}</Text>
)

export const Card = ({ children, style }: { children: ReactNode; style?: ViewStyle }) => <View style={[s.card, style]}>{children}</View>

export function SectionHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <View style={{ gap: 2, paddingHorizontal: 2 }}>
      <Text style={s.h2} accessibilityRole="header">{title}</Text>
      {sub ? <Text style={s.small}>{sub}</Text> : null}
    </View>
  )
}

export function Pill({ text, tone = 'grey' }: { text: string; tone?: 'grey' | 'blue' | 'pause' }) {
  return (
    <View style={[s.pill, tone === 'blue' && { backgroundColor: C.blue }, tone === 'pause' && { backgroundColor: '#FFF1D6', paddingLeft: 9, paddingRight: 12 }]}>
      {tone === 'pause' && <Icon name="pause" size={14} color="#7A4A05" width={2.6} />}
      <Text style={[s.pillText, tone === 'blue' && { color: '#FFFFFF' }, tone === 'pause' && { color: '#7A4A05', fontSize: 13 }]}>{text}</Text>
    </View>
  )
}

/** Pastilles « CODE −20 % » des réductions posées sur l'abonnement. */
export function DiscountTags({ sub }: { sub: Sub }) {
  if (!sub.discounts.length) return null
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {sub.discounts.map((d) => <Pill key={d.id} tone="blue" text={[d.title || tr('disc_code'), d.pct != null ? `−${d.pct}%` : ''].filter(Boolean).join(' ')} />)}
    </View>
  )
}

export const subImg = (u: string | null | undefined) => (u ? { uri: u } : require('../../assets/products/tap-system.png'))

/** Rappel de l'abonnement en haut des fenêtres : vignette, formule, prochaine date, prix. */
export function SubLine({ sub, names }: { sub: Sub; names?: string }) {
  const multi = sub.lines.length > 1
  return (
    <View style={s.subline}>
      <Image source={subImg(sub.img)} style={s.sublineImg} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.sublineName}>{names ?? (multi ? multiName(sub) : planLines(sub).join('\n'))}</Text>
        <Text style={s.sublineDate}>{tr('next_refill_on', { date: fd(sub.next) })}</Text>
      </View>
      {names ? null : (
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text style={s.slpPrice}>{money(sub.net, sub.currency)}</Text>
          {sub.oneOff > sub.net && <Text style={s.strike}>{money(sub.oneOff, sub.currency)}</Text>}
          <View style={s.slpTag}><Text style={s.slpTagText}>{tr(sub.off > 0 ? 'with_code' : 'member_price').toLocaleUpperCase()}</Text></View>
        </View>
      )}
    </View>
  )
}

export function SavedBar({ sub }: { sub: Sub }) {
  const v = (sub.oneOff - sub.price) * Math.max(1, sub.orders)
  if (v <= 0) return null
  return (
    <View style={s.saved}>
      <Icon name="check" size={18} width={2.2} />
      <Text style={s.savedText}>{tr('saved_bar', { amount: money(v, sub.currency) })}</Text>
    </View>
  )
}

/** Option radio (fond gris, cerclée de bleu une fois choisie). */
export function Opt({ label, tag, tagMuted, on, onPress }: { label: string; tag?: string; tagMuted?: boolean; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[s.opt, on && s.optOn]}>
      <View style={[s.radio, on && s.radioOn]} />
      <Text style={s.optText}>{label}</Text>
      {tag ? <Text style={[s.optTag, tagMuted && { color: C.muted, fontFamily: F.regular }]}>{tag}</Text> : null}
    </Pressable>
  )
}

/** Option avec titre et précision (portée « tous / un seul », adresse). */
export function OptCard({ title, sub, tag, on, onPress }: { title: string; sub?: string; tag?: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[s.opt, { alignItems: 'flex-start' }, on && s.optOn]}>
      <View style={[s.radio, on && s.radioOn, { marginTop: 1 }]} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.optText}>{title}</Text>
        {sub ? <Text style={s.small}>{sub}</Text> : null}
      </View>
      {tag ? <Text style={s.optTag}>{tag}</Text> : null}
    </Pressable>
  )
}

export function InfoLine({ icon = 'box', text }: { icon?: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      <Icon name={icon} size={18} />
      <Text style={[s.body, { flex: 1, fontSize: 14 }]}>{text}</Text>
    </View>
  )
}

// ─── Carte bancaire ──────────────────────────────────────────────

export function CreditCard({ card, tag, status, onPress, holder }: { card: CardT; tag: string; status: { text: string; tone: 'ok' | 'soon' | 'expired' }; onPress: () => void; holder?: string }) {
  const b = card.brand || ''
  const bg = /visa/i.test(b) ? '#1A1F71' : /amex|american/i.test(b) ? '#2E77BC' : '#16171B'
  const exp = card.month && card.year ? `${String(card.month).padStart(2, '0')}/${String(card.year).slice(-2)}` : ''
  const st = { ok: ['rgba(47,191,113,0.18)', '#7BE0A8'], soon: ['#FFF4E0', '#A4670A'], expired: ['#FDECEC', '#C8272D'] }[status.tone]
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[s.ccard, { backgroundColor: bg }]}>
      <View style={s.ccRow}>
        <View style={s.ccTag}><Text style={s.ccTagText}>{tag.toLocaleUpperCase()}</Text></View>
        <View style={[s.ccSt, { backgroundColor: st[0] }]}><Text style={[s.ccStText, { color: st[1] }]}>{status.text}</Text></View>
      </View>
      <View style={s.chip} />
      <Text style={s.ccNum}>•••• •••• •••• {card.last4}</Text>
      <View style={[s.ccRow, { alignItems: 'flex-end' }]}>
        <View style={{ gap: 2 }}>
          <Text style={s.ccName}>{(card.name || holder || '').toLocaleUpperCase()}</Text>
          <Text style={s.ccExp}>{exp}</Text>
        </View>
        <Text style={s.ccBrand}>{/visa/i.test(b) ? 'VISA' : /amex|american/i.test(b) ? 'AMEX' : b}</Text>
      </View>
    </Pressable>
  )
}

// ─── Fenêtre du bas ──────────────────────────────────────────────

type SheetProps = {
  title?: string
  onClose: () => void
  onBack?: () => void
  children: ReactNode
  /** Deux boutons côte à côte, toujours visibles en bas. */
  foot?: ReactNode
}

export function PortalSheet({ title, onClose, onBack, children, foot }: SheetProps) {
  const insets = useSafeAreaInsets()
  const slide = useRef(new Animated.Value(700)).current
  const fade = useRef(new Animated.Value(0)).current
  useEffect(() => {
    const easing = Easing.bezier(0.16, 1, 0.3, 1)
    Animated.parallel([
      Animated.timing(slide, { toValue: 0, duration: 340, easing, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 1, duration: 200, useNativeDriver: true }),
    ]).start()
  }, [])
  return (
    <Modal visible transparent animationType="none" onRequestClose={onBack ?? onClose} statusBarTranslucent navigationBarTranslucent>
      <Animated.View style={[s.scrim, { opacity: fade }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={tr('close')} accessibilityRole="button" />
      </Animated.View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }} pointerEvents="box-none">
        <Animated.View accessibilityViewIsModal style={[s.sheet, { paddingBottom: insets.bottom + 20, transform: [{ translateY: slide }] }]}>
          <View style={s.sheetHead}>
            {onBack ? (
              <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button">
                <Text style={s.back}>← {tr('back')}</Text>
              </Pressable>
            ) : <View />}
            <Pressable onPress={onClose} style={s.x} accessibilityRole="button" accessibilityLabel={tr('close')} hitSlop={6}>
              <Text style={s.xText}>×</Text>
            </Pressable>
          </View>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 14, paddingBottom: 4 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {title ? <Text style={s.h3} accessibilityRole="header">{title}</Text> : null}
            {children}
          </ScrollView>
          {foot ? <View style={s.foot}>{foot}</View> : null}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

/** Confirmation dans la fenêtre après une action : le client voit que c'est fait. */
export function DoneView({ h, p, icon = 'check', tone = 'blue' }: { h: string; p?: string; icon?: string; tone?: 'blue' | 'amber' }) {
  return (
    <View style={s.cmSent} accessibilityRole="summary" accessibilityLiveRegion="polite">
      <View style={[s.cmIc, tone === 'amber' && { backgroundColor: C.amberSoft }]}>
        <Icon name={icon} size={28} color={tone === 'amber' ? C.amber : C.blue} width={2.2} />
      </View>
      <Text style={[s.h3, { textAlign: 'center' }]}>{h}</Text>
      {p ? <Text style={[s.body, { textAlign: 'center' }]}>{p}</Text> : null}
    </View>
  )
}

export const s = StyleSheet.create({
  h1: { fontFamily: F.medium, fontSize: 32, lineHeight: 35, letterSpacing: -0.96, color: C.ink },
  h2: { fontFamily: F.medium, fontSize: 20, lineHeight: 25, letterSpacing: -0.4, color: C.ink },
  h3: { fontFamily: F.medium, fontSize: 20, lineHeight: 25, letterSpacing: -0.4, color: C.ink },
  body: { fontFamily: F.regular, fontSize: 16, lineHeight: 23, color: C.body },
  small: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.muted },
  muted: { fontFamily: F.regular, fontSize: 15, lineHeight: 21, color: C.muted },
  strong: { fontFamily: F.medium, color: C.ink },
  label: { fontFamily: F.semiBold, fontSize: 12, letterSpacing: 0.96, color: C.muted },
  link: { fontFamily: F.semiBold, fontSize: 15, color: C.blue },
  strike: { fontFamily: F.regular, fontSize: 13, color: C.muted, textDecorationLine: 'line-through' },

  card: { backgroundColor: C.raised, borderWidth: 1, borderColor: C.line, borderRadius: 24, padding: 20, gap: 14 },
  btn: {
    minHeight: 48, paddingHorizontal: 20, borderRadius: 999, backgroundColor: C.raised,
    borderWidth: 1.5, borderColor: C.blue, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  btnSm: { minHeight: 40, paddingHorizontal: 16 },
  btnAct: { minHeight: 44, paddingHorizontal: 8 },
  btnPrimary: { backgroundColor: C.blue, borderColor: C.blue },
  btnGhost: { minHeight: 0, paddingHorizontal: 0, paddingVertical: 4, backgroundColor: 'transparent', borderWidth: 0, alignSelf: 'flex-start' },
  btnText: { fontFamily: F.medium, fontSize: 15, textAlign: 'center' },

  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, backgroundColor: C.surface },
  pillText: { fontFamily: F.semiBold, fontSize: 12, color: C.ink },

  subline: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.surface, borderRadius: 16, padding: 12 },
  sublineImg: { width: 48, height: 48, borderRadius: 12, backgroundColor: C.raised },
  sublineName: { fontFamily: F.medium, fontSize: 15, lineHeight: 20, color: C.ink },
  sublineDate: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.blue },
  slpPrice: { fontFamily: F.semiBold, fontSize: 17, color: C.blue },
  slpTag: { backgroundColor: C.blue, borderRadius: 999, paddingVertical: 2, paddingHorizontal: 7 },
  slpTagText: { fontFamily: F.semiBold, fontSize: 10, letterSpacing: 0.6, color: '#FFFFFF' },

  saved: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.surface, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14 },
  savedText: { flex: 1, fontFamily: F.medium, fontSize: 14, color: C.ink },

  opt: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 14, paddingHorizontal: 16, backgroundColor: C.surface, borderRadius: 16, borderWidth: 1.5, borderColor: C.surface },
  optOn: { backgroundColor: C.raised, borderColor: C.blue },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: '#C9CFDB', backgroundColor: C.raised },
  radioOn: { borderWidth: 6, borderColor: C.blue },
  optText: { flex: 1, fontFamily: F.medium, fontSize: 15, lineHeight: 20, color: C.ink },
  optTag: { fontFamily: F.semiBold, fontSize: 12, color: C.blue },

  ccard: { aspectRatio: 1.586, maxHeight: 220, borderRadius: 20, paddingVertical: 18, paddingHorizontal: 20, justifyContent: 'space-between' },
  ccRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  ccTag: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', borderRadius: 999, paddingVertical: 3, paddingHorizontal: 9 },
  ccTagText: { fontFamily: F.semiBold, fontSize: 11, letterSpacing: 0.9, color: C.onNavy },
  ccSt: { borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 },
  ccStText: { fontFamily: F.semiBold, fontSize: 12 },
  chip: { width: 38, height: 28, borderRadius: 6, backgroundColor: '#D6BE85' },
  ccNum: { fontFamily: F.regular, fontSize: 18, letterSpacing: 1.8, color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  ccName: { fontFamily: F.regular, fontSize: 12, letterSpacing: 1, color: '#FFFFFF', opacity: 0.9 },
  ccExp: { fontFamily: F.regular, fontSize: 13, color: C.onNavy },
  ccBrand: { fontFamily: F.bold, fontSize: 17, color: '#FFFFFF', fontStyle: 'italic' },

  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(12,22,57,0.4)' },
  sheet: { backgroundColor: C.raised, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 16, paddingHorizontal: 20, maxHeight: '92%', gap: 14 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 36 },
  back: { fontFamily: F.semiBold, fontSize: 15, color: C.blue },
  x: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  xText: { fontSize: 20, lineHeight: 22, color: C.ink },
  foot: { flexDirection: 'row', gap: 10, paddingTop: 10 },

  cmSent: { alignItems: 'center', gap: 10, paddingVertical: 8 },
  cmIc: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.blueSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
})
