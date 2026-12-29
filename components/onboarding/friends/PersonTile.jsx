// One suggested person: a photo, a name and why we suggest them. Tap to pick.
import React, { memo, useContext, useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { userLabel } from '@/components/friends/Avatar';
import Arrive from '@/components/onboarding/Arrive';
import { reasonText } from '@/components/onboarding/friends/people';
import { StepContext } from '@/components/onboarding/stepContext';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { pop } from '@/lib/onboarding/feel';
import { radii, space } from '@/theme/tokens';
import { displayFonts, type } from '@/theme/typography';

const TICK = 28;

function PersonTile({ person, width, selected, onToggle, index }) {
  const colors = usePalette();
  const { reduceMotion } = useContext(StepContext);
  const scale = useSharedValue(1);
  const isFirst = useRef(true);

  useEffect(() => {
    if (isFirst.current) { isFirst.current = false; return; }
    if (reduceMotion || !selected) return;
    scale.value = withSequence(withTiming(0.6, { duration: 60 }), withSpring(1, pop));
  }, [reduceMotion, scale, selected]);
  const tick = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const name = userLabel(person);
  const reason = reasonText(person);
  return (
    <Arrive delay={index < 9 ? index * 35 : 0} rise={index < 9 ? 12 : 0} duration={260} style={{ width }}>
      <PressableScale
        onPress={() => onToggle(person.uid)}
        haptic={null}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={`${name}. ${reason}`}
        testID={`person-${person.uid}`}
      >
        <View style={[styles.frame, { borderColor: selected ? colors.accent : 'transparent' }]}>
          <View style={[styles.photo, { backgroundColor: colors.chip }]}>
            <Text allowFontScaling={false} style={{ fontFamily: displayFonts.black, fontSize: width * 0.4, color: selected ? colors.text : colors.textMuted }}>
              {name.replace(/^@/, '').charAt(0).toUpperCase()}
            </Text>
            {person.photo_url ? (
              <Image source={{ uri: person.photo_url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} recyclingKey={person.uid} />
            ) : null}
          </View>
          <Animated.View style={[styles.tick, { borderColor: colors.canvas, backgroundColor: selected ? colors.accent : colors.chip }, tick]}>
            <IconSymbol name={selected ? 'checkmark' : 'plus'} size={13} weight="bold" color={selected ? colors.accentTextOn : colors.text} />
          </Animated.View>
        </View>
        <Text style={[type.label, styles.name, { color: colors.text }]} numberOfLines={1}>{name}</Text>
        <Text style={[type.meta, styles.reason, { color: colors.textMuted }]} numberOfLines={2}>{reason}</Text>
      </PressableScale>
    </Arrive>
  );
}

export default memo(PersonTile);

const styles = StyleSheet.create({
  frame: { borderWidth: 2.5, borderRadius: radii.media + 5, padding: 2.5 },
  photo: { width: '100%', aspectRatio: 1, borderRadius: radii.media, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  tick: {
    position: 'absolute', right: -4, bottom: -4, width: TICK, height: TICK, borderRadius: TICK / 2, borderWidth: 2.5,
    alignItems: 'center', justifyContent: 'center',
  },
  name: { marginTop: space.s2, textAlign: 'center' },
  reason: { textAlign: 'center' },
});
