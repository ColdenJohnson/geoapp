import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Haptics from 'expo-haptics';
import { usePathname } from 'expo-router';

import { usePalette } from '@/hooks/usePalette';
import { APP_STORE_URL, checkForUpdate, dismissUpdatePrompt } from '@/lib/appUpdate';
import { radii, spacing } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

const STARTUP_DELAY_MS = 4000;
const FOREGROUND_INTERVAL_MS = 24 * 60 * 60 * 1000;

// Soft "new version on the App Store" prompt. Checks a few seconds after launch and on
// foreground (at most daily). `enabled` = false defers showing (gates, other modals);
// it is also never shown over the full-screen /vote_now modal.
const LATER_FEEDBACK_MS = 140;

export default function UpdatePrompt({ enabled = true }) {
  const colors = usePalette();
  const pathname = usePathname();
  const [storeVersion, setStoreVersion] = useState(null);
  const lastCheckRef = useRef(0);

  useEffect(() => {
    let alive = true;
    const runCheck = () => {
      lastCheckRef.current = Date.now();
      checkForUpdate().then((version) => {
        if (alive && version) setStoreVersion(version);
      });
    };
    const timer = globalThis.setTimeout(runCheck, STARTUP_DELAY_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && lastCheckRef.current && Date.now() - lastCheckRef.current >= FOREGROUND_INTERVAL_MS) {
        runCheck();
      }
    });
    return () => {
      alive = false;
      globalThis.clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  const close = useCallback(() => {
    dismissUpdatePrompt(storeVersion);
    setStoreVersion(null);
  }, [storeVersion]);

  const handleUpdate = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    Linking.openURL(APP_STORE_URL).catch(() => {});
    close();
  }, [close]);

  // Let the pressed highlight register for a beat before the prompt fades out.
  const handleLater = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
    globalThis.setTimeout(close, LATER_FEEDBACK_MS);
  }, [close]);

  const visible = Boolean(storeVersion && enabled && pathname !== '/vote_now');
  if (!visible) return null;

  return (
    <Modal animationType="fade" transparent visible onRequestClose={close}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} />
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.badgeWrap, { backgroundColor: colors.primary }]}>
            <MaterialIcons name="rocket-launch" size={32} color={colors.primaryTextOn} />
          </View>
          <Text style={[styles.eyebrow, { color: colors.textMuted }]}>Update available</Text>
          <Text style={[styles.title, { color: colors.text }]}>A new version of SideQuest is ready</Text>
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [styles.button, { backgroundColor: colors.primary }, pressed && styles.pressed]}
            onPress={handleUpdate}
          >
            <Text style={[styles.buttonText, { color: colors.primaryTextOn }]}>Update</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            style={({ pressed }) => [styles.laterButton, pressed && { backgroundColor: colors.border }]}
            onPress={handleLater}
          >
            <Text style={[styles.laterText, { color: colors.textMuted }]}>Later</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    backgroundColor: 'rgba(26, 26, 26, 0.42)',
  },
  card: {
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    borderRadius: radii.lg,
    borderWidth: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing['2xl'],
    paddingBottom: spacing.md,
  },
  badgeWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  eyebrow: {
    ...textStyles.eyebrow,
    marginBottom: spacing.xs,
  },
  title: {
    ...textStyles.heading,
    textAlign: 'center',
    marginBottom: spacing.xl,
  },
  button: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.round,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  buttonText: {
    ...textStyles.button,
  },
  laterButton: {
    borderRadius: radii.pill,
    marginTop: spacing.xs,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  laterText: {
    ...textStyles.body,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.84,
  },
});
