import { useState } from 'react'
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import Svg, { Path } from 'react-native-svg'
import { ds, shadows, typography } from '../../lib/theme'

// Sélecteur des filtres de « Mon eau » : la pastille suit le défilement du
// pager au doigt près et un toucher y amène. Point ambre = cartouche à changer
// bientôt sur ce filtre. Le « + » final ajoute un filtre (avec son libellé
// tant qu'il n'y a qu'un filtre, en rond seul ensuite).
// Si les noms tiennent, ils se partagent la capsule ; sinon chacun garde sa
// largeur, la rangée glisse pour garder l'actif au centre et les bords qui
// cachent encore des filtres s'estompent.

const PAD = 4
const FADE = 28
const ADD = '__add'

type Item = { id: string; label: string; warn?: boolean }

export default function FilterSwitcher({ items, selected, scrollX, pageWidth, onSelect, addLabel, onAdd }: {
  items: Item[]
  selected: number
  scrollX: Animated.Value
  pageWidth: number
  onSelect: (index: number) => void
  addLabel: string
  onAdd: () => void
}) {
  const [trackWidth, setTrackWidth] = useState(0)
  const [natural, setNatural] = useState<Record<string, number>>({})
  const n = items.length
  const compactAdd = n > 1
  const inner = trackWidth - PAD * 2
  const measured = trackWidth > 0 && natural[ADD] > 0 && items.every((it) => natural[it.id] > 0)

  // Largeurs : parts égales si tout tient, sinon largeur naturelle de chaque nom.
  const addWidth = natural[ADD] ?? 0
  const avail = inner - addWidth - PAD
  const raw = items.map((it) => natural[it.id] ?? 0)
  const total = raw.reduce((a, b) => a + b, 0)
  const fits = total <= avail
  const widths = !fits ? raw : Math.max(...raw) <= avail / n ? raw.map(() => avail / n) : raw.map((w) => w + (avail - total) / n)
  const offsets = widths.map((_, i) => widths.slice(0, i).reduce((a, b) => a + b, 0))
  const rowWidth = fits ? avail : total
  const minShift = avail - rowWidth
  const shifts = offsets.map((o, i) => fits ? 0 : Math.min(0, Math.max(minShift, avail / 2 - (o + widths[i] / 2))))

  const along = (values: number[]) => n > 1
    ? scrollX.interpolate({ inputRange: items.map((_, i) => i * pageWidth), outputRange: values, extrapolate: 'clamp' })
    : values[0]

  const measureChip = (id: string) => (e: { nativeEvent: { layout: { width: number } } }) => {
    // +2 : Android arrondit la largeur du texte au rendu et couperait le nom (« Kitch… »).
    const w = Math.ceil(e.nativeEvent.layout.width) + 2
    setNatural((m) => (m[id] === w ? m : { ...m, [id]: w }))
  }

  return (
    <View style={styles.track} onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)} accessibilityRole="tablist">
      {/* Mesure hors écran de la largeur naturelle de chaque élément. */}
      <View style={styles.measure} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {items.map((it) => (
          <View key={it.id} style={[styles.chip, { maxWidth: 180 }]} onLayout={measureChip(it.id)}>
            <Label item={it} />
          </View>
        ))}
        <View style={compactAdd ? styles.addCompact : styles.addWide} onLayout={measureChip(ADD)}>
          <AddContent label={compactAdd ? null : addLabel} />
        </View>
      </View>

      {measured && (
        <View style={styles.bar}>
          {/* Les noms défilent dans leur fenêtre ; le « + » reste épinglé à droite. */}
          <View style={[styles.viewport, { width: avail }, !fits && { overflow: 'hidden' }]}>
            <Animated.View style={[styles.row, { width: rowWidth, transform: [{ translateX: along(shifts) }] }]}>
              <Animated.View pointerEvents="none" style={[styles.thumb, { width: along(widths), transform: [{ translateX: along(offsets) }] }]} />
              {items.map((item, i) => {
                const at = i * pageWidth
                // Le libellé actif passe de muted à ink en fondu, au rythme du doigt.
                const active = scrollX.interpolate({
                  inputRange: [at - pageWidth, at, at + pageWidth],
                  outputRange: [0, 1, 0],
                  extrapolate: 'clamp',
                })
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => onSelect(i)}
                    style={[styles.chip, { width: widths[i] }]}
                    hitSlop={{ top: 6, bottom: 6 }}
                    accessibilityRole="tab"
                    accessibilityLabel={item.label}
                    accessibilityState={{ selected: i === selected }}
                  >
                    <Label item={item} active={active} />
                  </Pressable>
                )
              })}
            </Animated.View>

            {/* Un bord ne s'estompe que s'il cache encore des filtres. */}
            {!fits && (
              <>
                <Animated.View pointerEvents="none" style={[styles.fade, { left: 0, opacity: along(shifts.map((s) => (s < 0 ? 1 : 0))) }]}>
                  <LinearGradient colors={[ds.tint, 'rgba(237, 241, 250, 0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
                </Animated.View>
                <Animated.View pointerEvents="none" style={[styles.fade, { right: 0, opacity: along(shifts.map((s) => (s > minShift ? 1 : 0))) }]}>
                  <LinearGradient colors={['rgba(237, 241, 250, 0)', ds.tint]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
                </Animated.View>
              </>
            )}
          </View>

          <Pressable
            onPress={onAdd}
            style={({ pressed }) => [compactAdd ? styles.addCompact : styles.addWide, { width: addWidth }, pressed && { opacity: 0.6 }]}
            hitSlop={{ top: 6, bottom: 6, right: 4 }}
            accessibilityRole="button"
            accessibilityLabel={addLabel}
          >
            <AddContent label={compactAdd ? null : addLabel} />
          </Pressable>
        </View>
      )}
    </View>
  )
}

function Label({ item, active }: { item: Item; active?: Animated.AnimatedInterpolation<number> }) {
  return (
    <View style={styles.labelRow}>
      {item.warn && <View style={styles.warnDot} />}
      <View style={{ flexShrink: 1 }}>
        <Text style={[styles.label, styles.labelIdle]} numberOfLines={1}>{item.label}</Text>
        {active && (
          <Animated.Text style={[styles.label, styles.labelOn, { opacity: active }]} numberOfLines={1}>
            {item.label}
          </Animated.Text>
        )}
      </View>
    </View>
  )
}

function AddContent({ label }: { label: string | null }) {
  return (
    <View style={styles.labelRow}>
      <View style={styles.addDisc}>
        <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
          <Path d="M12 5v14M5 12h14" stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" />
        </Svg>
      </View>
      {label ? <Text style={[styles.label, styles.addLabel]} numberOfLines={1}>{label}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  track: {
    height: 38 + PAD * 2, padding: PAD, borderRadius: ds.radius.pill,
    backgroundColor: ds.tint, overflow: 'hidden',
  },
  measure: { position: 'absolute', top: 0, left: 0, flexDirection: 'row', opacity: 0 },
  bar: { flexDirection: 'row', height: 38, gap: PAD },
  viewport: { height: 38 },
  row: { flexDirection: 'row', height: 38 },
  thumb: {
    position: 'absolute', top: 0, bottom: 0, left: 0,
    borderRadius: ds.radius.pill, backgroundColor: ds.raised, ...shadows.light,
  },
  chip: { flexShrink: 0, height: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
  label: { fontFamily: typography.fontFamily.medium, fontSize: 14 },
  labelIdle: { color: ds.muted },
  labelOn: { position: 'absolute', left: 0, right: 0, color: ds.ink },
  warnDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: ds.amber },
  addCompact: { flexShrink: 0, width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  addWide: { flexShrink: 0, height: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  addDisc: { width: 26, height: 26, borderRadius: 13, backgroundColor: ds.blue, alignItems: 'center', justifyContent: 'center' },
  addLabel: { color: ds.blue },
  fade: { position: 'absolute', top: 0, bottom: 0, width: FADE },
})
