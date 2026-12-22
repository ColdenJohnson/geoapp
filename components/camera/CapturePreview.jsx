// components/camera/CapturePreview.jsx
// A just-captured photo in a big rounded card with a round blurred close (discard) button.
// Used by every capture flow (quick capture, upload, new quest, daily prompt) so they match.
// Tap the photo to blow it up full screen, tap again to shrink it back to the card (same screen:
// a transparent overlay animates from the card's on-screen rect, nothing is pushed).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import BlurIconButton from '@/components/camera/BlurIconButton';
import { usePalette } from '@/hooks/usePalette';
import { tap as tapHaptic } from '@/lib/haptics';
import { radii, space } from '@/theme/tokens';

export const PHOTO_ASPECT_RATIO = 3 / 4;
export const EXPAND_MS = 260;
const EXPAND_EASING = Easing.out(Easing.cubic);

// The photo fitted (contain) into the window, centered.
function fullScreenRect({ width, height }) {
  const fitWidth = Math.min(width, height * PHOTO_ASPECT_RATIO);
  const fitHeight = fitWidth / PHOTO_ASPECT_RATIO;
  return { x: (width - fitWidth) / 2, y: (height - fitHeight) / 2, w: fitWidth, h: fitHeight };
}

function ExpandedPhoto({ uri, from, closing, onRequestClose, onClosed }) {
  const window = useWindowDimensions();
  const progress = useSharedValue(0);
  const to = fullScreenRect(window);

  useEffect(() => {
    progress.value = withTiming(closing ? 0 : 1, { duration: EXPAND_MS, easing: EXPAND_EASING });
    if (!closing) return undefined;
    const timer = globalThis.setTimeout(onClosed, EXPAND_MS);
    return () => globalThis.clearTimeout(timer);
  }, [closing, onClosed, progress]);

  const photoStyle = useAnimatedStyle(() => ({
    position: 'absolute',
    left: interpolate(progress.value, [0, 1], [from.x, to.x]),
    top: interpolate(progress.value, [0, 1], [from.y, to.y]),
    width: interpolate(progress.value, [0, 1], [from.w, to.w]),
    height: interpolate(progress.value, [0, 1], [from.h, to.h]),
    borderRadius: interpolate(progress.value, [0, 1], [radii.card, 0]),
    overflow: 'hidden',
  }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  return (
    <Modal transparent animationType="none" visible statusBarTranslucent onRequestClose={onRequestClose}>
      <Pressable
        style={{ flex: 1 }}
        onPress={onRequestClose}
        accessibilityRole="button"
        accessibilityLabel="Shrink photo"
        testID="capture-preview-expanded"
      >
        <Animated.View style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#000000' }, scrimStyle]} />
        <Animated.View style={photoStyle}>
          <Image source={{ uri }} style={{ flex: 1 }} contentFit="cover" cachePolicy="memory" />
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

export default function CapturePreview({ uri, onDiscard, discardTestID, discardLabel = 'Discard photo', disabled = false, style }) {
  const colors = usePalette();
  const cardRef = useRef(null);
  // null = collapsed; otherwise the card's window rect the overlay grows from / returns to.
  const [from, setFrom] = useState(null);
  const [closing, setClosing] = useState(false);

  const expand = useCallback(() => {
    tapHaptic();
    cardRef.current?.measureInWindow((x, y, w, h) => {
      if (w > 0 && h > 0) {
        setClosing(false);
        setFrom({ x, y, w, h });
      }
    });
  }, []);
  const collapse = useCallback(() => setClosing(true), []);
  const closed = useCallback(() => { setFrom(null); setClosing(false); }, []);

  return (
    <View
      ref={cardRef}
      collapsable={false}
      style={[
        { aspectRatio: PHOTO_ASPECT_RATIO, borderRadius: radii.card, overflow: 'hidden', backgroundColor: colors.surface },
        style,
      ]}
    >
      {/* Full-size local capture: memory-only so it is never written into the disk image cache. */}
      <Pressable
        style={{ flex: 1, opacity: from ? 0 : 1 }}
        onPress={expand}
        accessibilityRole="imagebutton"
        accessibilityLabel="Enlarge photo"
        testID="capture-preview-image"
      >
        <Image source={{ uri }} style={{ flex: 1 }} contentFit="cover" cachePolicy="memory" />
      </Pressable>
      {from ? <ExpandedPhoto uri={uri} from={from} closing={closing} onRequestClose={collapse} onClosed={closed} /> : null}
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
