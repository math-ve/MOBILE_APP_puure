import { useEffect, useRef, useState } from 'react'
import { Animated, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import { FlowScreen, InfoCard } from '../components/ds/Flow'
import { FieldLabel } from '../components/ds/Field'
import PillButton from '../components/ds/PillButton'
import Sheet from '../components/ds/Sheet'
import Glyph from '../components/ds/Glyph'
import { SYSTEMS, SystemImage } from '../components/water/SystemsRow'
import AboPill from '../components/water/AboPill'
import { getPendingProposals, markProposalDone, postponeProposals } from '../lib/filterSync'
import { FilterProposal, Household, subscriptionApi } from '../lib/subscriptionApi'
import { loadWater } from '../lib/water'
import { track } from '../lib/analytics'
import i18n from '../lib/i18n'
import { formatDate } from '../lib/i18n/format'
import { ds, typography } from '../lib/theme'
import { useToast } from '../hooks/useToast'

// « Vos filtres Puure » : un écran par filtre déduit des abonnements du
// client ou de ses achats ponctuels. Question posée : la date de la dernière
// cartouche (pré-remplie avec la livraison estimée). La durée de vie vient de
// l'abonnement ou de la commande, calculée côté serveur ; pour un achat
// ponctuel qui ne la donne pas, l'app demande en plus la taille du foyer.

const HOUSEHOLDS: Household[] = ['solo', 'family', 'large']

const DAY_MS = 86400000

function parseDay(value: string): Date {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d, 12)
}

function toDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function FilterSyncScreen() {
  const { t } = useTranslation()
  const { showToast } = useToast()
  const [steps] = useState<FilterProposal[]>(() => getPendingProposals())
  const [index, setIndex] = useState(0)
  const [date, setDate] = useState<Date>(() => (steps[0] ? parseDay(steps[0].suggestedDate) : new Date()))
  const [dateSheet, setDateSheet] = useState(false)
  const [busy, setBusy] = useState<'confirm' | 'dismiss' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [household, setHousehold] = useState<Household | null>(null)
  const [names, setNames] = useState<string[]>([])
  const fade = useRef(new Animated.Value(1)).current

  useEffect(() => { loadWater().then((w) => setNames((w?.filters ?? []).map((f) => f.product_name))) }, [])
  // Sortie par le geste retour (Android, balayage iOS) : comme « Plus tard », sinon l'accueil rouvre l'écran.
  useEffect(() => () => postponeProposals(), [])

  const step = steps[index]
  useEffect(() => { if (!step) router.back() }, [step])
  if (!step) return null

  const system = SYSTEMS.find((s) => s.type === step.system)
  const isOrder = step.source === 'order'
  const options = step.lifespanOptions ?? null
  const lifespanDays = options ? (household ? options[household] : null) : step.lifespanDays
  const lifespan = lifespanDays == null ? null : lifespanDays < 45
    ? t('water:sync.lifespanWeeks', { count: Math.round(lifespanDays / 7) })
    : t('water:sync.lifespanMonths', { count: Math.round(lifespanDays / 30.44) })
  const frequencyMonths = step.frequency.unit.startsWith('year') ? step.frequency.value * 12 : step.frequency.value
  const frequencyUnit = step.frequency.unit.startsWith('year') ? 'month' : step.frequency.unit.replace(/s$/, '')
  const frequency = t(`subscription:frequency_${frequencyUnit}`, { count: frequencyMonths })

  /** Nom proposé, sans doublon avec les filtres existants (« Filtre robinet 2 »). */
  const filterName = () => {
    const base = t(`water:sync.names.${step.system}`)
    if (!names.includes(base)) return base
    let n = 2
    while (names.includes(`${base} ${n}`)) n += 1
    return `${base} ${n}`
  }

  const next = () => {
    markProposalDone(step)
    const following = steps[index + 1]
    if (!following) { router.back(); return }
    Animated.timing(fade, { toValue: 0, duration: 140, useNativeDriver: true }).start(() => {
      setIndex(index + 1)
      setDate(parseDay(following.suggestedDate))
      setHousehold(null)
      setError(null)
      Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start()
    })
  }

  const confirm = async () => {
    setBusy('confirm')
    setError(null)
    try {
      const name = filterName()
      await subscriptionApi.setupFilter(step, toDay(date), name, household ?? undefined)
      setNames((list) => [...list, name])
      track('filter_added', { filter_type: step.system, source: isOrder ? 'order' : 'subscription' })
      showToast(t('water:sync.added'), 'success')
      next()
    } catch {
      setError(t('care:errors.generic'))
    } finally {
      setBusy(null)
    }
  }

  const dismiss = async () => {
    setBusy('dismiss')
    setError(null)
    try {
      await subscriptionApi.dismissFilter(step)
      track('filter_sync_dismissed', { filter_type: step.system })
      next()
    } catch {
      setError(t('care:errors.generic'))
    } finally {
      setBusy(null)
    }
  }

  const later = () => {
    postponeProposals()
    router.back()
  }

  const pickDate = () => {
    const bounds = { maximumDate: new Date(), minimumDate: new Date(Date.now() - 365 * DAY_MS) }
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: date, mode: 'date', ...bounds, onChange: (_, d) => { if (d) setDate(d) } })
    } else setDateSheet(true)
  }

  return (
    <FlowScreen
      title={t('water:sync.header')}
      onBack={later}
      actions={<>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <PillButton label={t('water:sync.confirm')} loading={busy === 'confirm'} disabled={!!busy || lifespanDays == null} onPress={confirm} />
        <PillButton variant="secondary" label={t('water:sync.notOwned')} loading={busy === 'dismiss'} disabled={!!busy} onPress={dismiss} />
        <PillButton variant="quiet" label={t('water:sync.later')} onPress={later} />
      </>}
    >
      <Animated.View style={{ gap: 22, opacity: fade }}>
        <View style={styles.head}>
          {steps.length > 1 ? <Text style={styles.step}>{t('water:sync.step', { index: index + 1, total: steps.length })}</Text> : null}
          {system ? <SystemImage image={system.image} style={styles.image} /> : null}
          <View style={styles.titleRow}>
            <Text style={styles.title} accessibilityRole="header">{t(`water:sync.names.${step.system}`)}</Text>
            {isOrder ? null : <AboPill />}
          </View>
          <Text style={styles.intro}>{t(isOrder ? 'water:sync.introOrder' : 'water:sync.intro')}</Text>
        </View>

        {options ? (
          <View style={{ gap: 8 }}>
            <FieldLabel>{t('water:sync.household')}</FieldLabel>
            <View style={styles.houses} accessibilityRole="radiogroup">
              {HOUSEHOLDS.map((h) => {
                const on = household === h
                return (
                  <Pressable
                    key={h}
                    onPress={() => setHousehold(h)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    style={[styles.house, on && styles.houseOn]}
                  >
                    <Text style={[styles.houseLabel, on && styles.houseLabelOn]} numberOfLines={1}>{t(`water:sync.houses.${h}`)}</Text>
                    <Text style={styles.houseSub} numberOfLines={1}>{t(`water:sync.houses.${h}_sub`)}</Text>
                  </Pressable>
                )
              })}
            </View>
          </View>
        ) : null}

        <InfoCard rows={[
          ...(isOrder ? [
            { label: t('water:sync.order'), value: step.orderNumber && step.orderDate
              ? t('water:sync.orderValue', { number: step.orderNumber, date: formatDate(parseDay(step.orderDate), { day: 'numeric', month: 'long' }) })
              : step.productTitle },
            { label: t('water:sync.received'), value: t('water:sync.receivedValue', { count: step.cartridgesPerDelivery }) },
          ] : [
            { label: t('water:sync.subscription'), value: step.productTitle },
            { label: t('water:sync.delivery'), value: t('water:sync.deliveryValue', { count: step.cartridgesPerDelivery, frequency: frequency.toLowerCase() }) },
          ]),
          ...(lifespan ? [{ label: t('water:sync.lifespan'), value: lifespan, strong: true }] : []),
        ]} />

        <View style={{ gap: 8 }}>
          <FieldLabel>{t('water:sync.question')}</FieldLabel>
          <Pressable onPress={pickDate} style={styles.dateBtn} accessibilityRole="button">
            <Text style={styles.dateText}>{formatDate(date, { day: 'numeric', month: 'long', year: 'numeric' })}</Text>
            <Glyph name="calendar" size={18} color={ds.blue} />
          </Pressable>
          <Text style={styles.hint}>{t(isOrder ? 'water:sync.hintOrder' : 'water:sync.hint')}</Text>
        </View>
      </Animated.View>

      {dateSheet && (
        <Sheet
          title={t('water:sync.question')}
          onClose={() => setDateSheet(false)}
          footer={<PillButton label={t('common:confirm')} onPress={() => setDateSheet(false)} />}
        >
          <DateTimePicker
            value={date}
            mode="date"
            display="inline"
            maximumDate={new Date()}
            minimumDate={new Date(Date.now() - 365 * DAY_MS)}
            accentColor={ds.blue}
            locale={i18n.language}
            onChange={(_, d) => { if (d) setDate(d) }}
          />
        </Sheet>
      )}
    </FlowScreen>
  )
}

const styles = StyleSheet.create({
  head: { alignItems: 'center', gap: 10 },
  step: { fontFamily: typography.fontFamily.semiBold, fontSize: 12, letterSpacing: 0.96, color: ds.muted, textTransform: 'uppercase' },
  image: { width: 132, height: 132, borderRadius: 28, backgroundColor: ds.fill, marginVertical: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: typography.fontFamily.medium, fontSize: 24, lineHeight: 30, color: ds.ink, textAlign: 'center' },
  intro: { fontFamily: typography.fontFamily.regular, fontSize: 15, lineHeight: 22, color: ds.body, textAlign: 'center', maxWidth: 320 },
  dateBtn: {
    height: 52, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, borderColor: ds.line, backgroundColor: ds.raised,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  dateText: { fontFamily: typography.fontFamily.regular, fontSize: 16, color: ds.ink },
  houses: { flexDirection: 'row', gap: 6, padding: 4, borderRadius: 18, backgroundColor: ds.fill },
  house: { flex: 1, minWidth: 0, alignItems: 'center', gap: 2, paddingVertical: 10, paddingHorizontal: 4, borderRadius: 14 },
  houseOn: { backgroundColor: ds.raised, shadowColor: '#0C1639', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  houseLabel: { fontFamily: typography.fontFamily.medium, fontSize: 14, color: ds.body },
  houseLabelOn: { color: ds.ink },
  houseSub: { fontFamily: typography.fontFamily.regular, fontSize: 12, color: ds.muted },
  hint: { fontFamily: typography.fontFamily.regular, fontSize: 13, lineHeight: 18, color: ds.muted, paddingHorizontal: 4 },
  error: { fontFamily: typography.fontFamily.regular, fontSize: 14, color: ds.red, textAlign: 'center', marginBottom: 6 },
})
