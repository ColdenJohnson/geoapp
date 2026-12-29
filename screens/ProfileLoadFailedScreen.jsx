// Shown after sign-in when the profile couldn't be loaded and none is cached (hooks/AuthContext.js).
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function ProfileLoadFailedScreen({ retrying, onRetry }) {
  const colors = usePalette();
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.canvas }]}>
      <View style={styles.content}>
        <Text style={[type.displayL, styles.centered, { color: colors.text }]}>Can’t connect</Text>
        <Text style={[type.body, styles.centered, { color: colors.textMuted }]}>Check your connection and try again.</Text>
      </View>
      <View style={styles.actions}>
        <PillButton label="Try again" loading={retrying} onPress={onRetry} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.s4, paddingHorizontal: space.s8 },
  centered: { textAlign: 'center' },
  actions: { paddingHorizontal: space.s6, paddingBottom: space.s4 },
});
