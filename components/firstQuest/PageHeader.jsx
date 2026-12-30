// The quest page's top row for the first quest. It has no save or share, so while the tour is on, the space beside Back says
// where to go next and a ring glows round the button.
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import WordsIn from '@/components/onboarding/WordsIn';
import IconButton from '@/components/ui/IconButton';
import { usePalette } from '@/hooks/usePalette';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { COPY } from '@/lib/firstQuest/guide';
import { goBackOrHome } from '@/lib/navigation';
import { sizes, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const PULSE_MS = 1600;

function Ring({ color, still }) {
  const pulse = useSharedValue(0);
  useEffect(() => {
    if (still) return undefined;
    pulse.value = withRepeat(withTiming(1, { duration: PULSE_MS, easing: Easing.out(Easing.quad) }), -1);
    return () => cancelAnimation(pulse);
  }, [pulse, still]);
  const spreading = useAnimatedStyle(() => ({ opacity: still ? 0 : 1 - pulse.value, transform: [{ scale: 1 + pulse.value * 0.45 }] }));
  return (
    <>
      <View pointerEvents="none" style={[styles.ring, { borderColor: color }]} testID="first-quest-back-ring" />
      <Animated.View pointerEvents="none" style={[styles.ring, { borderColor: color }, spreading]} />
    </>
  );
}

export default function PageHeader({ isPointing }) {
  const colors = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const goBack = () => goBackOrHome(router);
  return (
    <View style={[styles.row, { paddingTop: insets.top + space.s2 }]}>
      <View>
        {isPointing ? <Ring color={colors.accent} still={reduceMotion} /> : null}
        <IconButton name="chevron.left" onPress={goBack} accessibilityLabel="Back" testID="screen-header-back" />
      </View>
      {isPointing ? (
        <Pressable onPress={goBack} style={styles.text} accessibilityLabel={`${COPY.exit} Go back`} testID="first-quest-exit">
          <WordsIn text={COPY.exit} haptic="none" accentWord="interesting" accessibilityRole="text" style={[type.label, { color: colors.text }]} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: space.s4, minHeight: sizes.iconButton,
    paddingHorizontal: space.s5, paddingBottom: space.s4,
  },
  ring: { position: 'absolute', top: -4, left: -4, right: -4, bottom: -4, borderRadius: 30, borderWidth: 2 },
  text: { flex: 1, minHeight: sizes.iconButton, justifyContent: 'center' },
});
