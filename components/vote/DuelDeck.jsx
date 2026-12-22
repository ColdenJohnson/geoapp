// Split Reveal vote deck (docs/DESIGN_V2.md "Vote"). Two cover-cropped halves split by a draggable divider.
// One swipe anywhere on the split moves the divider; the photo that grows wins when you let go past the
// threshold (distance or a quick flick). Thumbs under the split show both photos whole; tap for a preview.
// Used by the Vote tab and /vote_now.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Image } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import * as haptics from '@/lib/haptics';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';
import {
  clampOffset,
  commitProgress,
  pairPrompts,
  resolveSplitVote,
} from './splitVote';

// On-photo colors do not follow the theme (photos are the same in both modes).
const ON_PHOTO = '#FFFFFF';
const PHOTO_INK = '#1A1A1A';

const EXPAND_MS = 100;
const SWAP_MS = 190;
// The pan only activates after a clear horizontal move, and gives up on vertical ones (scrolling, diagonal slips).
const ACTIVE_X = 12;
const FAIL_Y = 15;
const HANDLE_SIZE = 44;
const PROMPT_INSET = 10;
const THUMB_W = 54;
const THUMB_H = 72;
const LABELS = ['A', 'B'];
const SPRING_BACK = { damping: 20, stiffness: 260, mass: 0.8 };

export default function DuelDeck({ pair, onVote, disabled = false, holdResult = false, style }) {
  const incoming = useMemo(() => (Array.isArray(pair) ? pair.slice(0, 2) : []), [pair]);
  const { width: windowWidth } = useWindowDimensions();
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [photos, setPhotos] = useState(incoming);
  const [overlay, setOverlay] = useState(null); // { kind: 'photo' | 'prompt', index }
  const photosRef = useRef(photos);
  const pendingRef = useRef(null);
  const dismissingRef = useRef(false);
  const votedRef = useRef(false);

  const dividerX = useSharedValue(0);
  const committing = useSharedValue(false);
  const progress = useSharedValue(0);
  const armed = useSharedValue(false);
  const deckW = useSharedValue(Math.max(1, windowWidth - space.s4 * 2));

  useEffect(() => {
    // A vote is animating out: hold the old pair on screen until the swap.
    if (dismissingRef.current) {
      pendingRef.current = incoming;
      return;
    }
    setPhotos(incoming);
  }, [incoming]);

  useLayoutEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  const reset = useCallback(() => {
    dividerX.value = 0;
    progress.value = 0;
    committing.value = false;
    armed.value = false;
    dismissingRef.current = false;
    votedRef.current = false;
  }, [dividerX, progress, committing, armed]);

  // Reset before the next pair paints so the old pair never flashes back at rest.
  useLayoutEffect(() => {
    reset();
  }, [photos, reset]);

  const finalize = useCallback(() => {
    const next = pendingRef.current || incoming;
    pendingRef.current = null;
    setPhotos(next);
    // `holdResult`: with no next pair (vote_now closes right after) stay on the result instead of snapping back to center.
    if (next === photosRef.current && !holdResult) reset();
  }, [holdResult, incoming, reset]);

  const submit = useCallback(
    (index) => {
      if (disabled || votedRef.current || photos.length < 2) return;
      votedRef.current = true;
      dismissingRef.current = true;
      haptics.primary();
      onVote?.(index, photos.slice(0, 2));
    },
    [disabled, onVote, photos]
  );

  const armTick = useCallback(() => haptics.tap(), []);

  const canVote = photos.length >= 2 && !disabled;

  const pan = Gesture.Pan()
    .enabled(canVote)
    .activeOffsetX([-ACTIVE_X, ACTIVE_X])
    .failOffsetY([-FAIL_Y, FAIL_Y])
    .onUpdate((event) => {
      if (committing.value) return;
      const half = deckW.value / 2;
      const offset = clampOffset(event.translationX, half);
      dividerX.value = offset;
      const nowArmed = commitProgress(offset, half) >= 1;
      if (nowArmed !== armed.value) {
        armed.value = nowArmed;
        if (nowArmed) runOnJS(armTick)();
      }
    })
    .onEnd((event) => {
      if (committing.value) return;
      const half = deckW.value / 2;
      const winner = resolveSplitVote(dividerX.value, event.velocityX, half);
      if (winner === null) {
        dividerX.value = withSpring(0, SPRING_BACK);
        armed.value = false;
        return;
      }
      committing.value = true;
      dividerX.value = withTiming(winner === 0 ? half : -half, { duration: EXPAND_MS });
      progress.value = withTiming(1, { duration: SWAP_MS }, (finished) => {
        if (finished) runOnJS(finalize)();
      });
      runOnJS(submit)(winner);
    })
    .onFinalize((_event, success) => {
      if (!success && !committing.value) dividerX.value = withSpring(0, SPRING_BACK);
    });

  const onSplitLayout = useCallback(
    (event) => {
      const width = event.nativeEvent.layout.width;
      if (width > 0) deckW.value = width;
    },
    [deckW]
  );

  const dividerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: deckW.value / 2 + dividerX.value - 1.5 }],
    opacity: committing.value ? 0 : 1,
  }));
  const handleStyle = useAnimatedStyle(() => {
    const p = commitProgress(dividerX.value, deckW.value / 2);
    return {
      transform: [{ scale: 1 + 0.14 * p }],
      borderColor: p >= 1 ? colors.accent : ON_PHOTO,
    };
  });

  if (photos.length < 2) return null;

  const { left, right, shared } = pairPrompts(photos);
  const prompts = [left, right];

  return (
    <View style={[styles.root, style]} testID="duel-deck">
      {shared ? (
        <PressableScale
          style={styles.sharedChip}
          onPress={() => setOverlay({ kind: 'prompt', index: 0 })}
          accessibilityLabel={`Quest: ${shared}`}
          testID="duel-prompt-shared"
        >
          <Text style={[type.title, styles.sharedText]} numberOfLines={2}>{shared}</Text>
        </PressableScale>
      ) : null}

      <GestureDetector gesture={pan}>
        <View style={styles.split} onLayout={onSplitLayout} collapsable={false}>
          {[0, 1].map((index) => (
            <Half
              key={index}
              index={index}
              photo={photos[index]}
              prompt={shared ? '' : prompts[index]}
              dividerX={dividerX}
              deckW={deckW}
              colors={colors}
              styles={styles}
              onPromptPress={() => setOverlay({ kind: 'prompt', index })}
            />
          ))}
          <Animated.View style={[styles.divider, dividerStyle]} pointerEvents="none">
            <Animated.View style={[styles.handle, handleStyle]}>
              <MaterialIcons name="chevron-left" size={18} color={PHOTO_INK} />
              <MaterialIcons name="chevron-right" size={18} color={PHOTO_INK} style={styles.handleRight} />
            </Animated.View>
          </Animated.View>
        </View>
      </GestureDetector>

      <View style={styles.thumbs}>
        {[0, 1].map((index) => (
          <Thumb
            key={index}
            index={index}
            photo={photos[index]}
            dividerX={dividerX}
            deckW={deckW}
            colors={colors}
            styles={styles}
            onPress={() => setOverlay({ kind: 'photo', index })}
          />
        ))}
      </View>

      <Modal visible={!!overlay} transparent animationType="fade" onRequestClose={() => setOverlay(null)}>
        <Pressable style={styles.overlay} onPress={() => setOverlay(null)} testID="duel-preview">
          {overlay?.kind === 'photo' ? (
            <Image
              source={{ uri: photos[overlay.index]?.file_url }}
              placeholder={photos[overlay.index]?.thumb_url ? { uri: photos[overlay.index].thumb_url } : undefined}
              placeholderContentFit="contain"
              style={styles.previewImage}
              contentFit="contain"
              cachePolicy="memory-disk"
            />
          ) : null}
          {overlay ? (
            <Text style={[overlay.kind === 'prompt' ? type.displayM : type.title, styles.previewPrompt]} testID="duel-preview-prompt">
              {(overlay.kind === 'prompt' && shared) || prompts[overlay.index]}
            </Text>
          ) : null}
        </Pressable>
      </Modal>
    </View>
  );
}

// One half of the split. The photo frame is always full width and slides so the visible crop stays centered
// on the pane as it resizes; the prompt plate is a fixed half-width block so text never reflows mid-drag.
function Half({ index, photo, prompt, dividerX, deckW, colors, styles, onPromptPress }) {
  const isLeft = index === 0;
  const growSign = isLeft ? 1 : -1;

  const paneStyle = useAnimatedStyle(() => {
    const p = deckW.value / 2 + dividerX.value; // left pane width
    return { width: isLeft ? p : deckW.value - p };
  });
  const frameStyle = useAnimatedStyle(() => {
    const p = deckW.value / 2 + dividerX.value;
    return { width: deckW.value, left: isLeft ? (p - deckW.value) / 2 : -p / 2 };
  });
  const shadeStyle = useAnimatedStyle(() => {
    const shrink = Math.max(0, -dividerX.value * growSign) / (deckW.value / 2);
    return { opacity: Math.min(1, shrink * 1.2) };
  });
  const edgeStyle = useAnimatedStyle(() => {
    const grow = Math.max(0, dividerX.value * growSign);
    return { opacity: commitProgress(grow, deckW.value / 2) };
  });
  const labelStyle = useAnimatedStyle(() => {
    const grow = Math.max(0, dividerX.value * growSign);
    const p = commitProgress(grow, deckW.value / 2);
    return {
      transform: [{ scale: 1 + 0.2 * p }],
      backgroundColor: p >= 1 ? colors.accent : colors.overlay,
    };
  });
  const plateStyle = useAnimatedStyle(() => ({
    opacity: 1 - Math.min(1, Math.abs(dividerX.value) / (deckW.value / 2)),
  }));
  const plateWidthStyle = useAnimatedStyle(() => ({ width: deckW.value / 2 - PROMPT_INSET * 2 }));

  return (
    <Animated.View style={[styles.pane, isLeft ? styles.paneLeft : styles.paneRight, paneStyle]}>
      <Animated.View style={[styles.frame, frameStyle]}>
        <Image
          source={{ uri: photo?.file_url }}
          placeholder={photo?.thumb_url ? { uri: photo.thumb_url } : undefined}
          recyclingKey={photo?._id ? String(photo._id) : undefined}
          transition={120}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
        />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.shade, shadeStyle]} pointerEvents="none" />
      <Animated.View style={[StyleSheet.absoluteFill, styles.edge, edgeStyle]} pointerEvents="none" />
      <Animated.View
        style={[styles.label, isLeft ? styles.labelLeft : styles.labelRight, labelStyle]}
        pointerEvents="none"
      >
        <Text style={styles.labelText}>{LABELS[index]}</Text>
      </Animated.View>
      {prompt ? (
        <Animated.View
          style={[styles.plateSlot, isLeft ? styles.plateLeft : styles.plateRight, plateWidthStyle, plateStyle]}
          pointerEvents="box-none"
        >
          <Pressable
            style={styles.plate}
            onPress={onPromptPress}
            accessibilityRole="button"
            accessibilityLabel={`Photo ${LABELS[index]} quest: ${prompt}`}
            testID={`duel-prompt-${index}`}
          >
            <Text style={styles.plateText} numberOfLines={3}>{prompt}</Text>
          </Pressable>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

function Thumb({ index, photo, dividerX, deckW, colors, styles, onPress }) {
  const growSign = index === 0 ? 1 : -1;
  const thumbStyle = useAnimatedStyle(() => {
    const grow = Math.max(0, dividerX.value * growSign);
    return { transform: [{ scale: 1 + 0.1 * commitProgress(grow, deckW.value / 2) }] };
  });
  const ringStyle = useAnimatedStyle(() => ({
    opacity: dividerX.value * growSign > 6 ? 1 : 0,
  }));
  return (
    <PressableScale
      onPress={onPress}
      accessibilityLabel={`Preview photo ${LABELS[index]}`}
      testID={`duel-thumb-${index}`}
      scaleTo={0.94}
    >
      <Animated.View style={[styles.thumb, thumbStyle]}>
        <Image
          source={{ uri: photo?.file_url }}
          placeholder={photo?.thumb_url ? { uri: photo.thumb_url } : undefined}
          recyclingKey={photo?._id ? String(photo._id) : undefined}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          cachePolicy="memory-disk"
        />
        <Animated.View style={[StyleSheet.absoluteFill, styles.thumbRing, { borderColor: colors.accent }, ringStyle]} />
      </Animated.View>
    </PressableScale>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    root: { flex: 1, paddingHorizontal: space.s4, gap: space.s3 },
    sharedChip: {
      alignSelf: 'center',
      maxWidth: '100%',
      paddingHorizontal: space.s4,
      paddingVertical: space.s2,
      borderRadius: radii.card,
      backgroundColor: colors.chip,
    },
    sharedText: { color: colors.text, textAlign: 'center' },
    split: {
      flex: 1,
      borderRadius: radii.card,
      overflow: 'hidden',
      backgroundColor: colors.surface,
    },
    pane: { position: 'absolute', top: 0, bottom: 0, overflow: 'hidden' },
    paneLeft: { left: 0 },
    paneRight: { right: 0 },
    frame: { position: 'absolute', top: 0, bottom: 0 },
    shade: { backgroundColor: colors.scrim },
    edge: { borderWidth: 3, borderColor: colors.accent },
    label: {
      position: 'absolute',
      top: space.s3,
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    labelLeft: { left: PROMPT_INSET },
    labelRight: { right: PROMPT_INSET },
    labelText: { ...type.label, fontSize: 13, color: ON_PHOTO },
    plateSlot: { position: 'absolute', bottom: space.s3 },
    plateLeft: { left: PROMPT_INSET },
    plateRight: { right: PROMPT_INSET },
    plate: {
      paddingHorizontal: space.s2,
      paddingVertical: 6,
      borderRadius: radii.media - 6,
      backgroundColor: colors.overlay,
    },
    plateText: { ...type.meta, color: ON_PHOTO, fontWeight: '700' },
    divider: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      width: 3,
      backgroundColor: ON_PHOTO,
      alignItems: 'center',
      justifyContent: 'center',
    },
    handle: {
      width: HANDLE_SIZE,
      height: HANDLE_SIZE,
      borderRadius: HANDLE_SIZE / 2,
      backgroundColor: ON_PHOTO,
      borderWidth: 3,
      borderColor: ON_PHOTO,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: PHOTO_INK,
      shadowOpacity: 0.3,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 },
    },
    handleRight: { marginLeft: -6 },
    thumbs: { flexDirection: 'row', justifyContent: 'center', gap: space.s8, paddingVertical: space.s1 },
    thumb: {
      width: THUMB_W,
      height: THUMB_H,
      borderRadius: 14,
      overflow: 'hidden',
      backgroundColor: colors.surfaceRaised,
    },
    thumbRing: { borderWidth: 3, borderRadius: 14 },
    overlay: {
      flex: 1,
      backgroundColor: colors.canvas,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: space.s6,
      gap: space.s4,
    },
    previewImage: { width: '100%', flex: 1, maxHeight: '80%' },
    previewPrompt: { color: colors.text, textAlign: 'center' },
  });
}
