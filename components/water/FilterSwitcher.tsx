import { useState } from 'react'
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native'
import { ds, shadows, typography } from '../../lib/theme'

// Sélecteur des filtres de « Mon eau » (dès 2 filtres) : la pastille suit le
// défilement du pager au pixel près (scrollX natif) et un toucher y amène.
// Point ambre = cartouche à changer bientôt sur ce filtre.

const PAD = 4

type Item = { id: string; label: string; warn?: boolean }

export default function FilterSwitcher({ items, selected, scrollX, pageWidth, onSelect }: {
  items: Item[]
  selected: number
  scrollX: Animated.Value
  pageWidth: number
  onSelect: (index: number) => void
}) {
  const [trackWidth, setTrackWidth] = useState(0)
  const n = items.length
  const segment = trackWidth > 0 ? (trackWidth - PAD * 2) / n : 0
  const last = Math.max(1, n - 1)
  const translateX = scrollX.interpolate({
    inputRange: [0, last * pageWidth],
    outputRange: [0, last * segment],
    extrapolate: 'clamp',
  })

  return (
    <View style={styles.track} onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)} accessibilityRole="tablist">
      {segment > 0 && (
        <Animated.View pointerEvents="none" style={[styles.thumb, { width: segment, transform: [{ translateX }] }]} />
      )}
      {items.map((item, i) => {
        // Le libellé actif passe de muted à ink en fondu, au rythme du doigt.
        const at = i * pageWidth
        const active = scrollX.interpolate({
          inputRange: [at - pageWidth, at, at + pageWidth],
          outputRange: [0, 1, 0],
          extrapolate: 'clamp',
        })
        return (
          <Pressable
            key={item.id}
            onPress={() => onSelect(i)}
            style={styles.segment}
            hitSlop={{ top: 6, bottom: 6 }}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: i === selected }}
          >
            <View style={styles.labelRow}>
              {item.warn && <View style={styles.warnDot} />}
              <View>
                <Text style={[styles.label, styles.labelIdle]} numberOfLines={1}>{item.label}</Text>
                <Animated.Text style={[styles.label, styles.labelOn, { opacity: active }]} numberOfLines={1}>
                  {item.label}
                </Animated.Text>
              </View>
            </View>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row', padding: PAD, borderRadius: ds.radius.pill,
    backgroundColor: ds.tint,
  },
  thumb: {
    position: 'absolute', top: PAD, bottom: PAD, left: PAD,
    borderRadius: ds.radius.pill, backgroundColor: ds.raised, ...shadows.light,
  },
  segment: { flex: 1, minWidth: 0, height: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
  label: { fontFamily: typography.fontFamily.medium, fontSize: 14 },
  labelIdle: { color: ds.muted },
  labelOn: { position: 'absolute', left: 0, right: 0, color: ds.ink },
  warnDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: ds.amber },
})
