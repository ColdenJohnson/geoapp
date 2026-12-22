// components/camera/CapturePreview.jsx
// A just-captured photo in a big rounded card with a round blurred close (discard) button.
// Used by every capture flow (quick capture, upload, new quest, daily prompt) so they match.
import React from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';

import BlurIconButton from '@/components/camera/BlurIconButton';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';

export const PHOTO_ASPECT_RATIO = 3 / 4;

export default function CapturePreview({ uri, onDiscard, discardTestID, discardLabel = 'Discard photo', disabled = false, style }) {
  const colors = usePalette();
  return (
    <View
      style={[
        { aspectRatio: PHOTO_ASPECT_RATIO, borderRadius: radii.card, overflow: 'hidden', backgroundColor: colors.surface },
        style,
      ]}
    >
      {/* Full-size local capture: memory-only so it is never written into the disk image cache. */}
      <Image source={{ uri }} style={{ flex: 1 }} contentFit="cover" cachePolicy="memory" />
      <BlurIconButton
        name="xmark"
        onPress={onDiscard}
        disabled={disabled}
        accessibilityLabel={discardLabel}
        testID={discardTestID}
        style={{ position: 'absolute', top: space.s3, right: space.s3 }}
      />
    </View>
  );
}
