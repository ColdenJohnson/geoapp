// The big photo of the viewer: pinch to zoom (springs back on release), double tap = duck reaction with a
// pop, long press = open the reaction picker. `children` (the reaction pills) sit on the photo's bottom
// edge and do not zoom with it. `instant` = the opener already showed this image, so draw it on the first
// frame instead of fading in.
import React, { useCallback, useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { usePalette } from '@/hooks/usePalette';
import { press } from '@/lib/haptics';
import { DUCK } from '@/lib/social';
import { countPhotoLoad } from '@/lib/photoLoads';
import { radii } from '@/theme/tokens';

const DETAIL_IMAGE_MAX_SCALE = 4;
const DETAIL_IMAGE_RESET_SPRING = {
  damping: 26,
  stiffness: 210,
};

function clamp(value, min, max) {
  'worklet';
  return Math.max(min, Math.min(max, value));
}

export default function ZoomableDetailImage({
  uri,
  placeholderUri,
  instant,
  onInteractionChange,
  onDoubleTap,
  onLongPress,
  children,
}) {
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const frameWidth = useSharedValue(0);
  const frameHeight = useSharedValue(0);
  const scale = useSharedValue(1);
  const baseScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const panStartX = useSharedValue(0);
  const panStartY = useSharedValue(0);
  const panTouchStartX = useSharedValue(0);
  const panTouchStartY = useSharedValue(0);
  const originX = useSharedValue(0);
  const originY = useSharedValue(0);
  const activeTouchCount = useSharedValue(0);
  const zoomLockActive = useSharedValue(false);
  const pop = useSharedValue(0);

  const emitInteractionChange = useCallback((nextValue) => {
    if (typeof onInteractionChange === 'function') {
      onInteractionChange(nextValue);
    }
  }, [onInteractionChange]);

  const resetZoom = () => {
    'worklet';
    scale.value = withSpring(1, DETAIL_IMAGE_RESET_SPRING);
    baseScale.value = 1;
    translateX.value = withSpring(0, DETAIL_IMAGE_RESET_SPRING);
    translateY.value = withSpring(0, DETAIL_IMAGE_RESET_SPRING);
    panStartX.value = 0;
    panStartY.value = 0;
    panTouchStartX.value = 0;
    panTouchStartY.value = 0;
  };

  const syncInteractionState = (nextTouchCount) => {
    'worklet';
    const normalizedTouchCount = Math.max(0, nextTouchCount);
    activeTouchCount.value = normalizedTouchCount;

    const nextLockActive = normalizedTouchCount > 1;
    if (zoomLockActive.value !== nextLockActive) {
      zoomLockActive.value = nextLockActive;
      runOnJS(emitInteractionChange)(nextLockActive);
    }

    if (normalizedTouchCount < 2) {
      resetZoom();
    }
  };

  useEffect(() => {
    scale.value = 1;
    baseScale.value = 1;
    translateX.value = 0;
    translateY.value = 0;
    panStartX.value = 0;
    panStartY.value = 0;
    panTouchStartX.value = 0;
    panTouchStartY.value = 0;
    activeTouchCount.value = 0;
    zoomLockActive.value = false;
    emitInteractionChange(false);
  }, [
    activeTouchCount,
    baseScale,
    emitInteractionChange,
    panStartX,
    panStartY,
    panTouchStartX,
    panTouchStartY,
    scale,
    translateX,
    translateY,
    uri,
    zoomLockActive,
  ]);

  useEffect(() => () => {
    emitInteractionChange(false);
  }, [emitInteractionChange]);

  const handleLayout = useCallback((event) => {
    const nextWidth = event?.nativeEvent?.layout?.width;
    const nextHeight = event?.nativeEvent?.layout?.height;
    if (!Number.isFinite(nextWidth) || !Number.isFinite(nextHeight)) return;
    frameWidth.value = nextWidth;
    frameHeight.value = nextHeight;
    originX.value = nextWidth / 2;
    originY.value = nextHeight / 2;
  }, [frameHeight, frameWidth, originX, originY]);

  const pinchGesture = Gesture.Pinch()
    .shouldCancelWhenOutside(false)
    .onTouchesDown((event) => {
      syncInteractionState(event.numberOfTouches);
    })
    .onTouchesUp((event) => {
      syncInteractionState(event.numberOfTouches);
    })
    .onTouchesCancelled(() => {
      syncInteractionState(0);
    })
    .onStart((event) => {
      baseScale.value = scale.value;
      originX.value = clamp(event.focalX, 0, frameWidth.value || event.focalX);
      originY.value = clamp(event.focalY, 0, frameHeight.value || event.focalY);
      panStartX.value = translateX.value;
      panStartY.value = translateY.value;
      panTouchStartX.value = event.focalX;
      panTouchStartY.value = event.focalY;
    })
    .onUpdate((event) => {
      scale.value = clamp(baseScale.value * event.scale, 1, DETAIL_IMAGE_MAX_SCALE);
      translateX.value = panStartX.value + (event.focalX - panTouchStartX.value);
      translateY.value = panStartY.value + (event.focalY - panTouchStartY.value);
    })
    .onEnd(() => {
      baseScale.value = scale.value;
      panStartX.value = translateX.value;
      panStartY.value = translateY.value;
    });

  const handleDoubleTap = () => {
    press();
    pop.value = withSequence(
      withSpring(1, { damping: 9, stiffness: 400 }),
      withTiming(1, { duration: 280 }),
      withTiming(0, { duration: 180 })
    );
    onDoubleTap?.();
  };

  const doubleTapGesture = Gesture.Tap()
    .numberOfTaps(2)
    .maxDuration(250)
    .runOnJS(true)
    .onEnd((_event, success) => {
      if (success) handleDoubleTap();
    });

  const longPressGesture = Gesture.LongPress()
    .minDuration(350)
    .runOnJS(true)
    .onStart(() => {
      onLongPress?.();
    });

  const composedGesture = Gesture.Simultaneous(pinchGesture, Gesture.Race(doubleTapGesture, longPressGesture));

  const animatedZoomStyle = useAnimatedStyle(() => {
    return {
      transformOrigin: [originX.value, originY.value, 0],
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value },
        { scale: scale.value },
      ],
    };
  });

  const popStyle = useAnimatedStyle(() => ({
    opacity: pop.value,
    transform: [{ scale: 0.6 + pop.value * 0.6 }],
  }));

  return (
    <View style={styles.stage}>
      <View style={styles.viewport}>
        <GestureDetector gesture={composedGesture}>
          <Animated.View
            collapsable={false}
            onLayout={handleLayout}
            style={[styles.zoomSurface, animatedZoomStyle]}
          >
            {/* TODO: For optimistic local file:// uploads, this memory-disk cache can persist the full-size queued image in SDImageCache. */}
            <Image
              source={uri ? { uri } : undefined}
              placeholder={placeholderUri ? { uri: placeholderUri } : undefined}
              placeholderContentFit="cover"
              style={styles.image}
              contentFit="cover"
              cachePolicy="memory-disk"
              onLoad={countPhotoLoad}
              // Instant opens come from a screen that already showed this image (memory cache): draw it
              // on the first frame instead of fading in from blank.
              transition={instant ? 0 : 120}
            />
          </Animated.View>
        </GestureDetector>
        <Animated.View pointerEvents="none" style={[styles.pop, popStyle]}>
          <Text style={styles.popEmoji}>{DUCK}</Text>
        </Animated.View>
      </View>
      <View pointerEvents="box-none" style={styles.overlay}>{children}</View>
    </View>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    stage: {
      width: '100%',
      aspectRatio: 4 / 5,
      borderRadius: radii.media,
      backgroundColor: colors.surfaceRaised,
    },
    viewport: {
      width: '100%',
      height: '100%',
      borderRadius: radii.media,
      overflow: 'hidden',
    },
    zoomSurface: {
      width: '100%',
      height: '100%',
    },
    image: {
      width: '100%',
      height: '100%',
    },
    pop: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
    popEmoji: { fontSize: 96 },
    overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', alignItems: 'flex-start', padding: 10 },
  });
}
