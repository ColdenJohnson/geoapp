// The user's photo in a circle, or their initial. `pop` plays when it changes to true.
import React, { useContext, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { StepContext } from '@/components/onboarding/stepContext';
import { usePalette } from '@/hooks/usePalette';
import { heavy, pop as popSpring } from '@/lib/onboarding/feel';
import { displayFonts } from '@/theme/typography';

export default function PhotoCircle({ uri, name, size, pop = false, children }) {
  const colors = usePalette();
  const { reduceMotion } = useContext(StepContext);
  const scale = useSharedValue(1);

  useEffect(() => {
    if (!pop) return;
    heavy();
    if (reduceMotion) return;
    scale.value = 0.86;
    scale.value = withSpring(1, popSpring);
  }, [pop, reduceMotion, scale]);

  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const circle = { width: size, height: size, borderRadius: size / 2 };
  const initial = (name || '').trim().charAt(0).toUpperCase();

  return (
    <Animated.View style={[circle, animated]}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={uri ? 'Your photo' : 'No photo yet'}
        style={[circle, styles.clip, { backgroundColor: colors.chip }]}
      >
        {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : (
          <Text allowFontScaling={false} style={{ fontFamily: displayFonts.black, fontSize: size * 0.42, color: colors.text }}>
            {initial}
          </Text>
        )}
      </View>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
