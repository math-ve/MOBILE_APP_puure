import { Pressable, StyleSheet, Text, View } from 'react-native'
import { ds, typography } from '../../lib/theme'

// Sélecteur à segments (Puure DS) : fond gris, segment actif en carte blanche.

export default function Segmented<K extends string>({ items, value, onChange }: {
  items: { key: K; label: string }[]
  value: K
  onChange: (key: K) => void
}) {
  return (
    <View style={styles.row} accessibilityRole="tablist">
      {items.map((it) => {
        const on = it.key === value
        return (
          <Pressable
            key={it.key}
            onPress={() => onChange(it.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.item, on && styles.itemOn]}
          >
            <Text style={[styles.label, on && styles.labelOn]} numberOfLines={1}>{it.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: ds.radius.pill, backgroundColor: ds.fill },
  item: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', height: 40, borderRadius: ds.radius.pill },
  itemOn: {
    backgroundColor: ds.raised,
    shadowColor: '#0C1639', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  label: { fontFamily: typography.fontFamily.medium, fontSize: 15, color: ds.muted },
  labelOn: { color: ds.ink },
})
