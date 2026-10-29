import { createContext, ReactNode, useContext, useEffect, useRef } from 'react'
import { Animated, DimensionValue, Easing, StyleSheet, useWindowDimensions, View, ViewStyle } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { ds } from '../../lib/theme'

// Squelettes de chargement du Puure DS : blocs gris clair balayés par un
// reflet. Tous les blocs d'un <SkeletonGroup> partagent la même animation et
// le reflet est calé sur l'écran : il traverse la page d'un seul geste.

const SHINE = 160
const Progress = createContext<Animated.Value | null>(null)

export function SkeletonGroup({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const progress = useRef(new Animated.Value(0)).current
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: 1300, easing: Easing.bezier(0.4, 0, 0.2, 1), useNativeDriver: true }),
      Animated.delay(250),
    ]))
    loop.start()
    return () => loop.stop()
  }, [progress])
  return (
    <Progress.Provider value={progress}>
      <View style={style} accessibilityRole="progressbar" accessibilityState={{ busy: true }}>{children}</View>
    </Progress.Provider>
  )
}

export function Bone({ w = '100%', h = 14, r = 8, style }: { w?: DimensionValue; h?: number; r?: number; style?: ViewStyle }) {
  const progress = useContext(Progress)
  const { width } = useWindowDimensions()
  const x = useRef(0)
  const ref = useRef<View>(null)
  // Position du bloc dans l'écran, pour que le reflet soit continu d'un bloc à l'autre.
  const offset = useRef(new Animated.Value(0)).current
  const translateX = progress
    ? Animated.subtract(progress.interpolate({ inputRange: [0, 1], outputRange: [-SHINE, width + SHINE] }), offset)
    : -SHINE
  return (
    <View
      ref={ref}
      onLayout={() => ref.current?.measureInWindow((px) => { if (px !== x.current) { x.current = px; offset.setValue(px) } })}
      style={[{ width: w, height: h, borderRadius: r, backgroundColor: ds.fill, overflow: 'hidden' }, style]}
    >
      <Animated.View style={[styles.shine, { transform: [{ translateX }] }]}>
        <LinearGradient
          colors={['rgba(255, 255, 255, 0)', 'rgba(255, 255, 255, 0.85)', 'rgba(255, 255, 255, 0)']}
          start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  shine: { position: 'absolute', top: 0, bottom: 0, left: 0, width: SHINE },
})
