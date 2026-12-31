// components/feed/FeedPhoto.jsx
// The photo of a feed card. Gestures (plain Pressable + a timer, no gesture-handler needed):
//   single tap  -> onOpen after DOUBLE_TAP_MS (the short wait is what lets a double tap be told apart)
//   double tap  -> onDoubleTap, with a duck-style pop over the photo (the single tap is cancelled)
//   long press  -> onLongPress (opens the reaction picker)
// `children` render on top of the photo (the reaction pills); they take their own touches.
import { useCallback, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { usePalette } from '@/hooks/usePalette';
import { press } from '@/lib/haptics';
import { DUCK } from '@/lib/social';
import { countPhotoLoad } from '@/lib/photoLoads';
import { radii } from '@/theme/tokens';

export const DOUBLE_TAP_MS = 220;

export default function FeedPhoto({ photo, itemId, width, height, onOpen, onDoubleTap, onLongPress, disabled, children }) {
  const colors = usePalette();
  const uri = photo?.file_url || photo?.thumb_url;
  const timer = useRef(null);
  const pop = useSharedValue(0);
  const popStyle = useAnimatedStyle(() => ({
    opacity: pop.value,
    transform: [{ scale: 0.6 + pop.value * 0.6 }],
  }));

  useEffect(() => () => globalThis.clearTimeout(timer.current), []);

  const handlePress = useCallback(() => {
    if (timer.current) {
      globalThis.clearTimeout(timer.current);
      timer.current = null;
      press();
      pop.value = withSequence(withSpring(1, { damping: 9, stiffness: 400 }), withTiming(1, { duration: 280 }), withTiming(0, { duration: 180 }));
      onDoubleTap?.();
      return;
    }
    timer.current = globalThis.setTimeout(() => {
      timer.current = null;
      onOpen?.();
    }, DOUBLE_TAP_MS);
  }, [onDoubleTap, onOpen, pop]);

  return (
    <Pressable
      onPress={handlePress}
      onLongPress={onLongPress}
      delayLongPress={350}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel="Open photo"
      testID={`feed-photo-${itemId}`}
      style={[styles.frame, { width, height, backgroundColor: colors.surfaceRaised }]}
    >
      <Image
        source={{ uri }}
        placeholder={photo?.thumb_url && photo.thumb_url !== uri ? { uri: photo.thumb_url } : undefined}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        cachePolicy="memory-disk"
        onLoad={countPhotoLoad}
        recyclingKey={String(photo?._id || itemId)}
        transition={120}
      />
      <Animated.View pointerEvents="none" style={[styles.pop, popStyle]}>
        <Text style={styles.popEmoji}>{DUCK}</Text>
      </Animated.View>
      <View pointerEvents="box-none" style={styles.overlay}>{children}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: radii.media, overflow: 'hidden' },
  pop: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  popEmoji: { fontSize: 96 },
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', alignItems: 'flex-end' },
});
