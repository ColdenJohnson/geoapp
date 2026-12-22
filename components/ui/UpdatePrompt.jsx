import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePathname } from 'expo-router';

import PillButton from '@/components/ui/PillButton';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { APP_STORE_URL, checkForUpdate, dismissUpdatePrompt } from '@/lib/appUpdate';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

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
    Linking.openURL(APP_STORE_URL).catch(() => {});
    close();
  }, [close]);

  // Let the pressed highlight register for a beat before the prompt fades out.
  const handleLater = useCallback(() => {
    globalThis.setTimeout(close, LATER_FEEDBACK_MS);
  }, [close]);

  const visible = Boolean(storeVersion && enabled && pathname !== '/vote_now');
  if (!visible) return null;

  return (
    <Modal animationType="fade" transparent visible onRequestClose={close}>
      <View style={[styles.backdrop, { backgroundColor: colors.scrim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} />
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <View style={[styles.badge, { backgroundColor: colors.chip }]}>
            <IconSymbol name="arrow.down.circle.fill" size={30} color={colors.text} />
          </View>
          <Text style={[type.displayM, styles.title, { color: colors.text }]}>A new version of SideQuest is ready</Text>
          <PillButton label="Update" onPress={handleUpdate} style={styles.stretch} />
          <PillButton label="Later" variant="ghost" onPress={handleLater} style={styles.stretch} />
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
    padding: space.s6,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    borderRadius: radii.card,
    padding: space.s6,
    gap: space.s2,
  },
  badge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.s2,
  },
  title: {
    textAlign: 'center',
    marginBottom: space.s4,
  },
  stretch: {
    alignSelf: 'stretch',
  },
});
