// The track beside the camera button on the first quest's card: a line of text and three chevrons lighting up to the right.
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';

import WordsIn from '@/components/onboarding/WordsIn';
import { HINT_HEIGHT } from '@/components/firstQuest/CardSkeleton';
import { MediaPill } from '@/components/quests/MediaChrome';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { COPY } from '@/lib/firstQuest/guide';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const WAVE_MS = 1500;

function Chevron({ index, wave, color, still }) {
  const animated = useAnimatedStyle(() => {
    if (still) return { opacity: 0.8 };
    const distance = Math.abs(wave.value - (index + 1)); // the light passes one chevron after another
    return { opacity: 0.25 + 0.75 * Math.max(0, 1 - distance) };
  });
  return (
    <Animated.View style={[styles.chevron, animated]}>
      <IconSymbol name="chevron.right" size={15} color={color} weight="bold" />
    </Animated.View>
  );
}

export default function SwipeHint({ hint, children }) {
  const colors = usePalette();
  const reduceMotion = useReduceMotion();
  const wave = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) return undefined;
    wave.value = 0;
    wave.value = withRepeat(withTiming(5, { duration: WAVE_MS, easing: Easing.linear }), -1);
    return () => cancelAnimation(wave);
  }, [reduceMotion, wave]);

  return (
    <MediaPill style={styles.track} testID="first-quest-hint">
      {children}
      <View
        style={styles.text}
        accessible
        accessibilityLabel={hint === 'wrong' ? COPY.wrongWay : 'Swipe right, or use the Join quest button'}
        accessibilityLiveRegion="polite"
      >
        <WordsIn
          text={hint === 'wrong' ? COPY.wrongWay : COPY.hint}
          haptic="none"
          accessibilityRole="text"
          style={[type.label, styles.label, { color: colors.onMedia }]}
        />
      </View>
      <View style={styles.chevrons} pointerEvents="none" accessibilityElementsHidden>
        {[0, 1, 2].map((index) => <Chevron key={index} index={index} wave={wave} color={colors.onMedia} still={reduceMotion} />)}
      </View>
    </MediaPill>
  );
}

const styles = StyleSheet.create({
  track: { flex: 1, height: HINT_HEIGHT, paddingHorizontal: space.s1, flexDirection: 'row', alignItems: 'center' },
  text: { flex: 1, paddingLeft: space.s3 },
  label: { fontSize: 16 },
  chevrons: { flexDirection: 'row', paddingRight: space.s4, paddingLeft: space.s1 },
  chevron: { width: 11, alignItems: 'center' },
});
