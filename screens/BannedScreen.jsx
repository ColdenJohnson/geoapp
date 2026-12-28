// Shown instead of the app when the account is banned (lib/banned.js).
import { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import auth from '@react-native-firebase/auth';
import { SafeAreaView } from 'react-native-safe-area-context';

import PillButton from '@/components/ui/PillButton';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { setBanned } from '@/lib/banned';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export const SUPPORT_EMAIL = 'hq_sidequest@proton.me';

export default function BannedScreen({ signedIn }) {
  const colors = usePalette();
  const [isLeaving, setIsLeaving] = useState(false);

  const handleLeave = async () => {
    setIsLeaving(true);
    try {
      if (signedIn) await auth().signOut();
    } catch (error) {
      console.warn('Sign out failed from banned screen', error);
    }
    setBanned(false);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={styles.content}>
        <View style={[styles.badge, { backgroundColor: colors.chip }]}>
          <IconSymbol name="hand.raised.fill" size={34} color={colors.text} />
        </View>
        <Text style={[type.displayL, styles.centered, { color: colors.text }]}>Your account is banned</Text>
        <Text style={[type.body, styles.centered, { color: colors.textMuted }]}>
          You can’t use SideQuest or sign up again with this phone number.
        </Text>
        <Text style={[type.body, styles.centered, { color: colors.textMuted }]}>
          Think it’s a mistake? Write to{' '}
          <Text selectable style={[type.bodyStrong, { color: colors.text }]}>{SUPPORT_EMAIL}</Text>
        </Text>
      </View>
      <View style={styles.actions}>
        <PillButton label="Email us" onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => {})} />
        <PillButton label={signedIn ? 'Log out' : 'Back to sign in'} variant="ghost" loading={isLeaving} onPress={handleLeave} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.s4, paddingHorizontal: space.s8 },
  badge: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  centered: { textAlign: 'center' },
  actions: { gap: space.s2, paddingHorizontal: space.s6, paddingBottom: space.s4 },
});
