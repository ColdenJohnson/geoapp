// "Add a photo" that splits in two: the library on top, the camera under it. The room for both is there from the start, so nothing moves.
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import RingButton from '@/components/onboarding/RingButton';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { outExpo } from '@/lib/onboarding/feel';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const SPLIT_MS = 270;
const HALF_GAP = 32; // how far each half travels: half a button and half the gap

function Option({ icon, label, onPress, disabled, open, from, main, testID }) {
  const colors = usePalette();
  const animated = useAnimatedStyle(() => ({ opacity: Math.min(1, open.value * 2), transform: [{ translateY: (1 - open.value) * from }] }));
  const ink = main ? colors.accentTextOn : colors.text;
  return (
    <Animated.View style={animated}>
      <PressableScale
        accessibilityLabel={label}
        onPress={onPress}
        disabled={disabled}
        testID={testID}
        style={[styles.option, { backgroundColor: main ? colors.accent : colors.chip }]}
      >
        <IconSymbol name={icon} size={18} color={ink} weight="semibold" />
        <Text style={[type.label, styles.label, { color: ink }]}>{label}</Text>
      </PressableScale>
    </Animated.View>
  );
}

export default function SourceButton({ isOpen, onOpen, onPick, busy, reduceMotion }) {
  const open = useSharedValue(isOpen ? 1 : 0);
  useEffect(() => {
    open.value = withTiming(isOpen ? 1 : 0, { duration: SPLIT_MS, easing: outExpo });
  }, [isOpen, open]);

  if (!isOpen) {
    return (
      <View style={styles.slot}>
        <RingButton label="Add a photo" onPress={onOpen} haptic={null} testID="photo-add" />
      </View>
    );
  }
  const from = reduceMotion ? 0 : HALF_GAP;
  return (
    <View style={styles.slot}>
      <Option main icon="photo.on.rectangle" label="Choose from library" onPress={() => onPick('library')} disabled={busy} open={open} from={from} testID="photo-library" />
      <Option icon="camera.fill" label="Take a selfie" onPress={() => onPick('camera')} disabled={busy} open={open} from={-from} testID="photo-camera" />
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { minHeight: 120, justifyContent: 'flex-end', gap: space.s2 },
  option: {
    minHeight: 56, borderRadius: radii.full, paddingHorizontal: space.s5, paddingVertical: space.s2,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s2,
  },
  label: { fontSize: 16, flexShrink: 1, textAlign: 'center' },
});
