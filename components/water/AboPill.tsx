import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { ds, typography } from '../../lib/theme'

// Pastille « ABO » : filtre créé depuis un abonnement (filters.source = subscription).

export default function AboPill() {
  const { t } = useTranslation()
  return (
    <View style={styles.pill} accessible accessibilityLabel={t('water:sync.aboA11y')}>
      <Text style={styles.text}>{t('water:sync.abo')}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  pill: { backgroundColor: ds.blueSoft, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  text: { fontFamily: typography.fontFamily.semiBold, fontSize: 10.5, letterSpacing: 0.8, color: ds.blue },
})
