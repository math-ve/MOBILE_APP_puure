import { useState } from 'react'
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { ds, shadows, typography } from '../../lib/theme'

// Sélecteur des filtres de « Mon eau » (dès 2 filtres) : la pastille suit le
// défilement du pager au doigt près et un toucher y amène. Point ambre =
// cartouche à changer bientôt sur ce filtre.
// Si les noms tiennent, ils se partagent la capsule ; sinon chacun garde sa
// largeur, la rangée glisse pour garder l'actif au centre et les bords
// s'estompent pour montrer qu'il y en a d'autres.

const PAD = 4
const FADE = 28

type Item = { id: string; label: string; warn?: boolean }

export default function FilterSwitcher({ items, selected, scrollX, pageWidth, onSelect }: {
  items: Item[]
  selected: number
  scrollX: Animated.Value
  pageWidth: number
  onSelect: (index: number) => void
}) {
  const [trackWidth, setTrackWidth] = useState(0)
  const [natural, setNatural] = useState<Record<string, number>>({})
  const n = items.length
  const inner = trackWidth - PAD * 2
  const measured = trackWidth > 0 && items.every((it) => natural[it.id] > 0)

  // Largeurs : parts égales si tout tient, sinon largeur naturelle de chaque nom.
  const raw = items.map((it) => natural[it.id] ?? 0)
  const total = raw.reduce((a, b) => a + b, 0)
  const fits = total <= inner
  const widths = !fits ? raw : Math.max(...raw) <= inner / n ? raw.map(() => inner / n) : raw.map((w) => w + (inner - total) / n)
  const offsets = widths.map((_, i) => widths.slice(0, i).reduce((a, b) => a + b, 0))
  const rowWidth = fits ? inner : total
  const shifts = offsets.map((o, i) => fits ? 0 : Math.min(0, Math.max(inner - total, inner / 2 - (o + widths[i] / 2))))

  const pages = items.map((_, i) => i * pageWidth)
  const along = (values: number[]) => scrollX.interpolate({ inputRange: pages, outputRange: values, extrapolate: 'clamp' })

  return (
    <View style={styles.track} onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)} accessibilityRole="tablist">
      {/* Mesure hors écran de la largeur naturelle de chaque nom. */}
      <View style={styles.measure} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {items.map((it) => (
          <View
            key={it.id}
            style={[styles.chip, { maxWidth: 180 }]}
            onLayout={(e) => {
              const w = Math.ceil(e.nativeEvent.layout.width)
              setNatural((m) => (m[it.id] === w ? m : { ...m, [it.id]: w }))
            }}
          >
            <Label item={it} />
          </View>
        ))}
      </View>

      {measured && (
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
      )}

      {measured && !fits && (
        <>
          {/* Un bord ne s'estompe que s'il cache encore des filtres. */}
          <Animated.View pointerEvents="none" style={[styles.fade, { left: 0, opacity: along(shifts.map((s) => (s < 0 ? 1 : 0))) }]}>
            <LinearGradient colors={[ds.tint, 'rgba(237, 241, 250, 0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[styles.fade, { right: 0, opacity: along(shifts.map((s) => (s > inner - total ? 1 : 0))) }]}>
            <LinearGradient colors={['rgba(237, 241, 250, 0)', ds.tint]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
          </Animated.View>
        </>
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

const styles = StyleSheet.create({
  track: {
    height: 38 + PAD * 2, padding: PAD, borderRadius: ds.radius.pill,
    backgroundColor: ds.tint, overflow: 'hidden',
  },
  measure: { position: 'absolute', top: 0, left: 0, flexDirection: 'row', opacity: 0 },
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
  fade: { position: 'absolute', top: 0, bottom: 0, width: FADE },
})
