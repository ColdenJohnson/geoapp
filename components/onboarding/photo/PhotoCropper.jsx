// A photo in a round window that is always there: one finger moves the photo, two also zoom it, a double tap zooms in or starts over,
// and three small buttons change its colors. All of it runs on the UI thread. `ref.confirm()` lets the photo come to rest and gives
// { rect, bake }: the square to keep, and what draws the chosen effect (null without one). `locked`: it's chosen, so it stays put.
import React, {
  forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState,
} from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { heavy, outExpo } from '@/lib/onboarding/feel';
import { EFFECTS, layersOf, toggleEffect } from '@/lib/photoEffects';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';
import {
  cropRect, doubleTapView, fitPhoto, gripOf, moveView, restView,
} from './cropMath';
import EffectBaker from './EffectBaker';

export const EFFECTS_ROOM = 74; // under the circle, for the buttons
const SETTLE = { damping: 28, stiffness: 260, mass: 0.8 };
const FADE_MS = 150;
const DETAIL = 2; // the preview is decoded at this many times its size on screen: sharp when zoomed in, light for a huge photo

const PhotoCropper = forwardRef(function PhotoCropper({
  photo, size, width, height, locked = false, reduceMotion = false, onError,
}, ref) {
  const colors = usePalette();
  const [effect, setEffect] = useState(null);
  const [hasBaker, setHasBaker] = useState(false); // from the first effect on, so that it's ready by the time it's needed
  const baker = useRef(null);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const zoom = useSharedValue(1);
  const grip = useSharedValue(null);
  const frozen = useSharedValue(false);
  const shown = useSharedValue(0);
  const hint = useSharedValue(1);
  const burst = useSharedValue(0);
  const fitted = useMemo(() => fitPhoto(photo, size), [photo, size]);

  const { gesture, settle } = useMemo(() => {
    const springTo = (view) => {
      'worklet';
      x.value = withSpring(view.x, SETTLE);
      y.value = withSpring(view.y, SETTLE);
      zoom.value = withSpring(view.zoom, SETTLE);
    };
    const rest = () => {
      'worklet';
      const view = restView({ x: x.value, y: y.value, zoom: zoom.value }, fitted, size);
      springTo(view);
      return view;
    };
    // A finger was added or lifted: the photo goes on from where it is.
    const regrip = (touches) => {
      'worklet';
      if (frozen.value) return;
      const hadGrip = grip.value !== null;
      grip.value = gripOf(touches, width / 2, height / 2);
      if (!grip.value && hadGrip) rest();
    };
    // Touches rather than a pan and a pinch: those wait for some movement first, and hand over to each other with a jump.
    const drag = Gesture.Manual()
      .onTouchesDown((event, manager) => {
        manager.activate(); // at once, so nothing else (a scroll, the back swipe) takes the finger
        hint.value = withTiming(0, { duration: FADE_MS });
        if (frozen.value) return;
        // Catches the photo if it is still springing back.
        cancelAnimation(x);
        cancelAnimation(y);
        cancelAnimation(zoom);
        regrip(event.allTouches);
      })
      .onTouchesMove((event) => {
        const next = gripOf(event.allTouches, width / 2, height / 2);
        if (frozen.value || !grip.value || !next) return;
        const view = moveView({ x: x.value, y: y.value, zoom: zoom.value }, grip.value, next, fitted, size);
        x.value = view.x;
        y.value = view.y;
        zoom.value = view.zoom;
        grip.value = next;
      })
      .onTouchesUp((event, manager) => {
        const left = event.allTouches.filter((touch) => !event.changedTouches.some((lifted) => lifted.id === touch.id));
        regrip(left);
        if (left.length === 0) manager.end();
      })
      .onTouchesCancelled(() => regrip([]));
    const doubleTap = Gesture.Tap().numberOfTaps(2).maxDuration(250).onEnd((event, success) => {
      if (!success || frozen.value) return;
      const spot = { x: event.x - width / 2, y: event.y - height / 2 };
      springTo(doubleTapView({ x: x.value, y: y.value, zoom: zoom.value }, spot, fitted, size));
    });
    return { gesture: Gesture.Simultaneous(drag, doubleTap), settle: rest };
  }, [fitted, frozen, grip, height, hint, size, width, x, y, zoom]);

  useImperativeHandle(ref, () => ({
    confirm: () => {
      frozen.value = true;
      grip.value = null;
      const layers = layersOf(effect);
      return {
        rect: cropRect({ photo, size, ...settle() }),
        bake: effect ? (base64, quality) => baker.current.bake(base64, layers, quality) : null,
      };
    },
  }), [effect, frozen, grip, photo, settle, size]);

  useEffect(() => {
    frozen.value = locked;
    if (!locked) return;
    heavy();
    if (reduceMotion) return;
    burst.value = 0;
    burst.value = withTiming(1, { duration: 620, easing: outExpo });
  }, [burst, frozen, locked, reduceMotion]);

  const photoStyle = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: zoom.value / DETAIL }],
  }));
  const hintStyle = useAnimatedStyle(() => ({ opacity: hint.value * shown.value }));
  const burstStyle = useAnimatedStyle(() => ({
    opacity: burst.value === 0 ? 0 : 1 - burst.value,
    transform: [{ scale: 1 + burst.value * 0.26 }],
  }));
  const circle = { width: size, height: size, borderRadius: size / 2 };

  return (
    <View style={{ width, height }}>
      <GestureDetector gesture={gesture}>
        <View style={[StyleSheet.absoluteFill, styles.stage]} collapsable={false} testID="photo-cropper">
          <Animated.View pointerEvents="none" style={[styles.center, circle, { borderWidth: 3, borderColor: colors.accent }, burstStyle]} />
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={locked ? 'Your photo' : 'Your photo. Drag and pinch to fit.'}
            style={[circle, styles.stage, { backgroundColor: colors.chip }]}
          >
            <Animated.View style={[styles.center, { width: fitted.width * DETAIL, height: fitted.height * DETAIL }, photoStyle]}>
              <Image
                source={{ uri: photo.uri }}
                style={StyleSheet.absoluteFill}
                contentFit="fill"
                enforceEarlyResizing
                onLoad={() => { shown.value = withTiming(1, { duration: FADE_MS }); }}
                onError={onError}
              />
            </Animated.View>
            {layersOf(effect).map(([mode, color]) => (
              <View key={mode} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: color, mixBlendMode: mode }]} />
            ))}
            {locked ? null : (
              <Animated.View pointerEvents="none" style={[styles.hint, { backgroundColor: colors.scrim }, hintStyle]}>
                <Text maxFontSizeMultiplier={1.3} style={[type.meta, { color: colors.onMedia }]}>Drag and pinch</Text>
              </Animated.View>
            )}
          </View>
        </View>
      </GestureDetector>
      {locked ? null : (
        <View pointerEvents="box-none" style={[styles.effects, { top: (height + size) / 2 + space.s4 }]}>
          {EFFECTS.map(({ id, label }) => {
            const isOn = effect === id;
            return (
              <PressableScale
                key={id}
                testID={`photo-effect-${id}`}
                accessibilityLabel={label}
                accessibilityState={{ selected: isOn }}
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                onPress={() => { setHasBaker(true); setEffect((now) => toggleEffect(now, id)); }}
                style={[styles.effect, { backgroundColor: isOn ? colors.text : colors.chip }]}
              >
                <Text maxFontSizeMultiplier={1.3} style={[type.meta, { color: isOn ? colors.canvas : colors.text }]}>{label}</Text>
              </PressableScale>
            );
          })}
        </View>
      )}
      {hasBaker ? <EffectBaker ref={baker} /> : null}
    </View>
  );
});

export default PhotoCropper;

const styles = StyleSheet.create({
  stage: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  center: { position: 'absolute' },
  hint: { position: 'absolute', bottom: '12%', borderRadius: radii.full, paddingHorizontal: space.s3, paddingVertical: space.s1 },
  effects: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: space.s2 },
  effect: { minHeight: 30, borderRadius: radii.full, paddingHorizontal: space.s3, justifyContent: 'center' },
});
