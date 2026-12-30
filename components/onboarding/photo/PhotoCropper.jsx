// A photo behind a round window: drag to move it, pinch to zoom. While a finger is down the rest of the photo shows faintly, so you
// can see what there is to bring in. `ref.getRect()` gives the square to keep. `locked`: it's chosen, so it pops and stays put.
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated';

import { usePalette } from '@/hooks/usePalette';
import { heavy, outExpo, pop, rigid } from '@/lib/onboarding/feel';
import {
  clampTo, clampZoom, cropRect, fitPhoto, reach, rubber, zoomAround,
} from './cropMath';

const SETTLE = { damping: 24, stiffness: 260, mass: 0.8 };
const MASK = 900; // wide enough to cover everything outside the circle
const FADE_MS = 150;

const PhotoCropper = forwardRef(function PhotoCropper({
  photo, size, width, height, dragging, locked = false, reduceMotion = false, onError,
}, ref) {
  const colors = usePalette();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const zoom = useSharedValue(1);
  const panning = useSharedValue(false);
  const pinching = useSharedValue(false);
  const atLimit = useSharedValue(false);
  const shown = useSharedValue(0);
  const popped = useSharedValue(1);
  const burst = useSharedValue(0);
  const fitted = useMemo(() => fitPhoto(photo, size), [photo, size]);

  useImperativeHandle(ref, () => ({
    getRect: () => cropRect({ photo, size, x: x.value, y: y.value, zoom: zoom.value }),
  }), [photo, size, x, y, zoom]);

  useEffect(() => {
    if (!locked) return;
    heavy();
    if (reduceMotion) return;
    popped.value = 0.86;
    popped.value = withSpring(1, pop);
    burst.value = 0;
    burst.value = withTiming(1, { duration: 620, easing: outExpo });
  }, [burst, locked, popped, reduceMotion]);

  const bump = useCallback(() => rigid(), []);

  const gesture = useMemo(() => {
    const feelLimit = () => {
      'worklet';
      const past = Math.abs(x.value) > reach(fitted.width, zoom.value, size) + 1
        || Math.abs(y.value) > reach(fitted.height, zoom.value, size) + 1;
      if (past && !atLimit.value) runOnJS(bump)();
      atLimit.value = past;
    };
    const begin = () => {
      'worklet';
      dragging.value = withTiming(1, { duration: FADE_MS });
    };
    const settle = () => {
      'worklet';
      if (panning.value || pinching.value) return;
      dragging.value = withTiming(0, { duration: FADE_MS });
      const z = clampZoom(zoom.value);
      const limitX = reach(fitted.width, z, size);
      const limitY = reach(fitted.height, z, size);
      // Start from what is on screen: past the limit the photo lags behind the finger.
      x.value = rubber(x.value, reach(fitted.width, zoom.value, size));
      y.value = rubber(y.value, reach(fitted.height, zoom.value, size));
      zoom.value = withSpring(z, SETTLE);
      x.value = withSpring(clampTo(x.value, limitX), SETTLE);
      y.value = withSpring(clampTo(y.value, limitY), SETTLE);
      atLimit.value = false;
    };
    const pan = Gesture.Pan()
      .enabled(!locked)
      .averageTouches(true)
      .onStart(() => { panning.value = true; begin(); })
      .onChange((event) => {
        x.value += event.changeX;
        y.value += event.changeY;
        feelLimit();
      })
      .onFinalize(() => {
        if (!panning.value) return;
        panning.value = false;
        settle();
      });
    const pinch = Gesture.Pinch()
      .enabled(!locked)
      .onStart(() => { pinching.value = true; begin(); })
      .onChange((event) => {
        const next = Math.max(0.7, Math.min(5, zoom.value * event.scaleChange));
        const factor = next / zoom.value;
        x.value = zoomAround(x.value, event.focalX - width / 2, factor);
        y.value = zoomAround(y.value, event.focalY - height / 2, factor);
        zoom.value = next;
      })
      .onFinalize(() => {
        if (!pinching.value) return;
        pinching.value = false;
        settle();
      });
    return Gesture.Simultaneous(pan, pinch);
  }, [atLimit, bump, dragging, fitted, height, locked, panning, pinching, size, width, x, y, zoom]);

  const photoStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: rubber(x.value, reach(fitted.width, zoom.value, size)) },
      { translateY: rubber(y.value, reach(fitted.height, zoom.value, size)) },
      { scale: zoom.value },
    ],
  }));
  const maskStyle = useAnimatedStyle(() => ({ opacity: 1 - dragging.value * 0.28 }));
  const guideStyle = useAnimatedStyle(() => ({ opacity: dragging.value }));
  const stageStyle = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ scale: (reduceMotion ? 1 : 0.92 + shown.value * 0.08) * popped.value }],
  }));
  const burstStyle = useAnimatedStyle(() => ({
    opacity: burst.value === 0 ? 0 : 1 - burst.value,
    transform: [{ scale: 1 + burst.value * 0.26 }],
  }));
  const circle = { width: size, height: size, borderRadius: size / 2 };

  return (
    <GestureDetector gesture={gesture}>
      <View style={[styles.stage, { width, height }]} collapsable={false} testID="photo-cropper">
        <View pointerEvents="none" style={[styles.center, circle, { backgroundColor: colors.chip }]} />
        <Animated.View pointerEvents="none" style={[styles.center, circle, { borderWidth: 3, borderColor: colors.accent }, burstStyle]} />
        <Animated.View
          accessible
          accessibilityRole="image"
          accessibilityLabel={locked ? 'Your photo' : 'Your photo. Drag and pinch to fit.'}
          style={[StyleSheet.absoluteFill, styles.stage, stageStyle]}
        >
          <Animated.View style={[styles.center, { width: fitted.width, height: fitted.height }, photoStyle]}>
            <Image
              source={{ uri: photo.uri }}
              style={StyleSheet.absoluteFill}
              contentFit="fill"
              allowDownscaling={false} // stays sharp when zoomed in
              onLoad={() => { shown.value = withTiming(1, { duration: reduceMotion ? FADE_MS : 260, easing: outExpo }); }}
              onError={onError}
            />
          </Animated.View>
          <Animated.View
            pointerEvents="none"
            style={[styles.center, maskStyle, {
              width: size + MASK * 2, height: size + MASK * 2, borderRadius: size / 2 + MASK, borderWidth: MASK, borderColor: colors.canvas,
            }]}
          />
          <Animated.View pointerEvents="none" style={[styles.center, circle, styles.guide, { borderColor: colors.onMedia }, guideStyle]} />
        </Animated.View>
      </View>
    </GestureDetector>
  );
});

export default PhotoCropper;

const styles = StyleSheet.create({
  stage: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  center: { position: 'absolute' },
  guide: { borderWidth: 1.5, borderStyle: 'dashed' },
});
