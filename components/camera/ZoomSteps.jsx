// components/camera/ZoomSteps.jsx
// The zoom buttons on the viewfinder. The active one doubles as the readout: it shows the current zoom ("2.4x")
// while pinching. Its state lives here so a pinch re-renders only these buttons, not the camera.
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { runOnJS, useAnimatedReaction } from 'react-native-reanimated';

import { ON_MEDIA_ICON } from '@/components/camera/BlurIconButton';
import { formatZoom, getActiveStep, roundZoom } from '@/components/camera/zoom';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function ZoomSteps({ zoom, steps, disabled = false, onSelect }) {
  const colors = usePalette();
  const [shownZoom, setShownZoom] = useState(1);
  useAnimatedReaction(
    () => roundZoom(zoom.value),
    (current, previous) => {
      if (current !== previous) runOnJS(setShownZoom)(current);
    }
  );
  const activeStep = getActiveStep(steps, shownZoom);

  return (
    <View testID="camera-lens-toggle" style={[styles.group, disabled && { opacity: 0.4 }]}>
      {steps.map((step) => {
        const selected = step === activeStep;
        return (
          <PressableScale
            key={step}
            testID={`camera-zoom-${roundZoom(step)}`}
            accessibilityLabel={`Zoom ${formatZoom(step)}`}
            accessibilityState={{ selected, disabled }}
            accessibilityValue={selected ? { text: formatZoom(shownZoom) } : undefined}
            onPress={() => onSelect(step)}
            disabled={disabled}
            hitSlop={{ top: space.s2, bottom: space.s2 }}
            style={[styles.step, selected && styles.stepActive]}
          >
            <Text style={[styles.stepText, selected && { color: colors.accent }]}>
              {formatZoom(selected ? shownZoom : step)}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

// Same look as the timer options at the top of the viewfinder.
const styles = StyleSheet.create({
  group: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 40,
    borderRadius: radii.full,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: space.s1,
  },
  step: { minWidth: 52, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  stepActive: { backgroundColor: 'rgba(255,255,255,0.14)' },
  stepText: { ...type.label, color: ON_MEDIA_ICON, fontVariant: ['tabular-nums'] },
});
