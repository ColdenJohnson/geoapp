// The first quest's grid. Nobody seeds it with photos, so early on most of it is empty tiles: dashed outlines with a small
// camera that breathe slowly. Never sample photos: they would look like other people's posts.
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';

import PhotoTile from '@/components/quests/PhotoTile';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { medium, pop } from '@/lib/onboarding/feel';
import { radii } from '@/theme/tokens';

const STAGGER_MS = 60;
const BREATH_MS = 1800;
const RIPPLE_MS = 220; // each tile breathes a little after the one before

export function EmptyTile({ index, width, height }) {
  const colors = usePalette();
  const reduceMotion = useReduceMotion();
  const shown = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) {
      shown.value = 0.8;
      return undefined;
    }
    shown.value = withDelay(250 + index * STAGGER_MS, withSequence(
      withTiming(1, { duration: 260 }),
      withDelay(index * RIPPLE_MS, withRepeat(withTiming(0.45, { duration: BREATH_MS }), -1, true)),
    ));
    return () => cancelAnimation(shown);
  }, [index, reduceMotion, shown]);
  const animated = useAnimatedStyle(() => ({ opacity: shown.value }));
  return (
    <Animated.View
      testID="first-quest-empty-tile"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.empty, { width, height, borderColor: colors.textMuted }, animated]}
    >
      <IconSymbol name="camera" size={20} color={colors.textMuted} />
    </Animated.View>
  );
}

// `popIn`: true once the page is in view after posting. Undefined: just there.
export function OwnTile({ popIn, ...props }) {
  const reduceMotion = useReduceMotion();
  const scale = useSharedValue(popIn === false && !reduceMotion ? 0.86 : 1);
  useEffect(() => {
    if (popIn === undefined) scale.value = 1; // the tour ended before it was seen
    if (!popIn) return;
    medium();
    scale.value = withSpring(1, pop);
  }, [popIn, scale]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={animated} testID="first-quest-own-tile"><PhotoTile {...props} /></Animated.View>;
}

// Only the viewer's photo so far: theirs large, the empty tiles around it.
export function AloneMosaic({ photo, width, gap, popIn, onPress }) {
  const small = Math.floor((width - gap * 2) / 3);
  const smallHeight = Math.round((small * 4) / 3);
  const size = { width: small, height: smallHeight };
  return (
    <View style={{ gap }} testID="first-quest-alone">
      <View style={{ flexDirection: 'row', gap }}>
        <OwnTile photo={photo} width={small * 2 + gap} height={smallHeight * 2 + gap} onPress={onPress} popIn={popIn} />
        <View style={{ gap }}>
          <EmptyTile index={0} {...size} />
          <EmptyTile index={1} {...size} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap }}>
        {[2, 3, 4].map((index) => <EmptyTile key={index} index={index} {...size} />)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { borderRadius: radii.media, borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
});
