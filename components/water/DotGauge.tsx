import { useLayoutEffect, useRef, useState } from 'react'
import { Animated, Easing, StyleSheet, Text, View } from 'react-native'
import { ds, typography } from '../../lib/theme'

// Jauge en 12 pastilles (maquette P04 / P05) : les pastilles pleines
// représentent la part de cartouche restante, dans le sens horaire depuis
// le haut. Ambre quand la cartouche arrive au bout.
// À chaque `playKey`, la jauge se remplit de 0 à sa valeur : les pastilles
// éclosent une à une (animation native) et le chiffre compte en même temps ;
// une onde s'échappe de chaque pastille au moment où elle s'allume.

// Centres des 12 pastilles dans un repère 220 × 220 (repris de la maquette).
const DOTS: [number, number][] = [
  [110, 24], [153, 35.5], [184.5, 67], [196, 110], [184.5, 153], [153, 184.5],
  [110, 196], [67, 184.5], [35.5, 153], [24, 110], [35.5, 67], [67, 35.5],
]
const R = 16

export const AMBER = '#E9A23B'

type Props = {
  /** Part restante, 0–100. */
  remaining: number
  /** Libellé sous le chiffre (« restant »). */
  caption: string
  warning?: boolean
  size?: number
  /** Changer la clé relance le remplissage (ex. à chaque arrivée sur l'écran). */
  playKey?: number
  accessibilityLabel: string
}

export default function DotGauge({ remaining, caption, warning, size = 240, playKey = 0, accessibilityLabel }: Props) {
  const value = Math.max(0, Math.min(100, Math.round(remaining)))
  const target = value <= 0 ? 0 : Math.max(1, Math.ceil((value / 100) * DOTS.length))
  // progress : nombre de pastilles allumées, de 0 à target (fractionnaire en route).
  const progress = useRef(new Animated.Value(0)).current
  const [shown, setShown] = useState(0)
  // Une onde par pastille, déclenchée quand le remplissage la franchit.
  const ripples = useRef(DOTS.map(() => new Animated.Value(0))).current

  // Avant l'affichage : jamais d'image de l'ancien état au retour sur l'écran.
  useLayoutEffect(() => {
    progress.stopAnimation()
    progress.setValue(0)
    setShown(0)
    ripples.forEach((r) => { r.stopAnimation(); r.setValue(0) })
    if (target === 0) return
    let fired = -1
    const id = progress.addListener(({ value: v }) => {
      setShown(Math.round((v / target) * value))
      while (fired < target - 1 && v >= fired + 1.5) {
        fired += 1
        Animated.timing(ripples[fired], { toValue: 1, duration: 750, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start()
      }
    })
    const anim = Animated.timing(progress, {
      toValue: target,
      duration: 900 + target * 100,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    })
    anim.start(() => setShown(value))
    return () => { anim.stop(); progress.removeListener(id) }
  }, [playKey, target, value, progress, ripples])

  const k = size / 220
  const fill = warning ? AMBER : ds.blue
  return (
    <View style={{ width: size, height: size, alignSelf: 'center' }} accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
      {/* Ondes, sous les pastilles */}
      {DOTS.map(([cx, cy], i) => {
        if (i >= target) return null
        const d = R * 2 * k
        return (
          <Animated.View
            key={`r${i}`}
            pointerEvents="none"
            style={{
              position: 'absolute', left: (cx - R) * k, top: (cy - R) * k, width: d, height: d, borderRadius: d / 2,
              borderWidth: 1.5, borderColor: fill,
              opacity: ripples[i].interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.4, 0] }),
              transform: [{ scale: ripples[i].interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) }],
            }}
          />
        )
      })}
      {DOTS.map(([cx, cy], i) => {
        const d = R * 2 * k
        const at = { position: 'absolute' as const, left: (cx - R) * k, top: (cy - R) * k, width: d, height: d, borderRadius: d / 2 }
        const scale = progress.interpolate({ inputRange: [i, i + 0.6, i + 1], outputRange: [0.3, 1.08, 1], extrapolate: 'clamp' })
        const opacity = progress.interpolate({ inputRange: [i, i + 0.4], outputRange: [0, 1], extrapolate: 'clamp' })
        return (
          <View key={i} style={[at, { backgroundColor: ds.line }]}>
            {i < target && (
              <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: d / 2, backgroundColor: fill, opacity, transform: [{ scale }] }]} />
            )}
          </View>
        )
      })}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={styles.center}>
          <Text style={styles.value}>{shown} %</Text>
          <Text style={styles.caption}>{caption}</Text>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  value: { fontFamily: typography.fontFamily.medium, fontSize: 40, lineHeight: 44, letterSpacing: -0.8, color: ds.ink, fontVariant: ['tabular-nums'] },
  caption: { fontFamily: typography.fontFamily.regular, fontSize: 14, color: ds.body },
})
