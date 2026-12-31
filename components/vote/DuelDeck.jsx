// Split Reveal vote deck (docs/DESIGN_V2.md "Vote"). Two cover-cropped halves split by a draggable divider.
// One swipe anywhere on the split moves the divider; the photo that grows wins when you let go past the
// threshold (distance or a quick flick). Thumbs under the split show both photos whole; press and hold one to
// animate the split to that photo (same shared values as a full swipe), release to spring back (no vote) --
// unless the same finger keeps going toward the other side: hold left + swipe right votes left (and vice versa).
// Used by the Vote tab and /vote_now.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Image } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
import Animated, {
  runOnJS,
  runOnUI,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import * as haptics from '@/lib/haptics';
import { countPhotoLoad } from '@/lib/photoLoads';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';
import {
  clampOffset,
  commitProgress,
  isHoldSwipe,
  pairPrompts,
  resolveSplitVote,
} from './splitVote';

// On-photo colors do not follow the theme (photos are the same in both modes).
const ON_PHOTO = '#FFFFFF';
const PHOTO_INK = '#1A1A1A';

const EXPAND_MS = 100;
const SWAP_MS = 260; // short beat on the chosen photo before the next pair
const HOLD_MS = 150;
const REVEAL_MS = 180;
// The pan only activates after a clear horizontal move, and gives up on vertical ones (scrolling, diagonal slips).
const ACTIVE_X = 12;
const FAIL_Y = 15;
const HANDLE_SIZE = 44;
const PROMPT_INSET = 10;
const THUMB_W = 54;
const THUMB_H = 72;
const BADGE_SIZE = 64;
const SPRING_BACK = { damping: 20, stiffness: 260, mass: 0.8 };

export default function DuelDeck({ pair, onVote, disabled = false, holdResult = false, style }) {
  const incoming = useMemo(() => (Array.isArray(pair) ? pair.slice(0, 2) : []), [pair]);
  const { width: windowWidth } = useWindowDimensions();
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [photos, setPhotos] = useState(incoming);
  // After a hold-swipe vote the next pair is mounted at rest on top of the split: hidden ('loading') while the check
  // shows, then 'shown' in the same commit as the swap. It covers the frames in which the split under it still has the
  // old position or the old photos, and goes away once the split has settled.
  const [cover, setCover] = useState(null); // null | 'loading' | 'shown'
  const [overlay, setOverlay] = useState(null); // { index } of the prompt shown in full
  const photosRef = useRef(photos);
  const pendingRef = useRef(null);
  const dismissingRef = useRef(false);
  const votedRef = useRef(false);

  const dividerX = useSharedValue(0);
  const committing = useSharedValue(false);
  const progress = useSharedValue(0);
  const armed = useSharedValue(false);
  const winnerSide = useSharedValue(-1);
  const preview = useSharedValue(-1); // side whose check shows while a hold-swipe is past the threshold (vote on release)
  const holding = useSharedValue(false); // a thumb is held: the pan must not fight it
  const suppressed = useSharedValue(false); // a pan that began during a hold is ignored until it ends, even after release
  const restDivider = useSharedValue(0); // fixed values for the cover's halves
  const restSide = useSharedValue(-1);
  const panning = useSharedValue(false); // the pan is live: a thumb hold must not fight it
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
    winnerSide.value = -1;
    preview.value = -1;
    dismissingRef.current = false;
    votedRef.current = false;
  }, [dividerX, progress, committing, armed, winnerSide, preview]);

  // Reset before the next pair paints so the old pair never flashes back at rest.
  useLayoutEffect(() => {
    reset();
  }, [photos, reset]);

  // The reset above lands on the UI thread a frame later; the cover can go after that.
  const removeCover = useCallback(() => setCover(null), []);
  useEffect(() => {
    if (cover !== 'shown') return;
    runOnUI(() => {
      'worklet';
      requestAnimationFrame(() => runOnJS(removeCover)());
    })();
  }, [cover, removeCover]);

  const finalize = useCallback((held) => {
    const next = pendingRef.current || incoming;
    pendingRef.current = null;
    setPhotos(next);
    setCover(held && next !== photosRef.current ? 'shown' : null);
    // `holdResult`: with no next pair (vote_now closes right after) stay on the result instead of snapping back to center.
    if (next === photosRef.current && !holdResult) reset();
  }, [holdResult, incoming, reset]);

  const submit = useCallback(
    (index, held) => {
      if (disabled || votedRef.current || photos.length < 2) return;
      votedRef.current = true;
      dismissingRef.current = true;
      haptics.primary();
      if (held) setCover('loading');
      onVote?.(index, photos.slice(0, 2));
    },
    [disabled, onVote, photos]
  );

  const armTick = useCallback(() => haptics.tap(), []);

  const canVote = photos.length >= 2 && !disabled;

  // Check-mark commit animation + vote, shared by the split swipe and the hold-then-swipe (UI thread).
  const commit = (winner, held = false) => {
    'worklet';
    const half = deckW.value / 2;
    committing.value = true;
    winnerSide.value = winner;
    dividerX.value = withTiming(winner === 0 ? half : -half, { duration: EXPAND_MS });
    progress.value = withTiming(1, { duration: SWAP_MS }, (finished) => {
      if (finished) runOnJS(finalize)(held);
    });
    runOnJS(submit)(winner, held);
  };

  const pan = Gesture.Pan()
    .enabled(canVote)
    .activeOffsetX([-ACTIVE_X, ACTIVE_X])
    .failOffsetY([-FAIL_Y, FAIL_Y])
    .onStart(() => {
      suppressed.value = holding.value;
      if (!holding.value) panning.value = true;
    })
    .onUpdate((event) => {
      if (committing.value || holding.value || suppressed.value) return;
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
      if (committing.value || holding.value || suppressed.value) return;
      const half = deckW.value / 2;
      const winner = resolveSplitVote(dividerX.value, event.velocityX, half);
      if (winner === null) {
        dividerX.value = withSpring(0, SPRING_BACK);
        armed.value = false;
        return;
      }
      commit(winner);
    })
    .onFinalize((_event, success) => {
      panning.value = false;
      const wasSuppressed = suppressed.value;
      suppressed.value = false;
      if (!wasSuppressed && !success && !committing.value && !holding.value) dividerX.value = withSpring(0, SPRING_BACK);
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
  const coverPhotos = cover && incoming.length === 2 && (cover === 'shown' || incoming !== photos) ? incoming : null;
  const coverPrompts = coverPhotos ? pairPrompts(coverPhotos) : null;

  return (
    <View style={[styles.root, style]} testID="duel-deck">
      {shared ? (
        <PressableScale
          style={styles.sharedChip}
          onPress={() => setOverlay({ index: 0 })}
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
              winnerSide={winnerSide}
              preview={preview}
              progress={progress}
              transition={cover ? 0 : 120}
              colors={colors}
              styles={styles}
              onPromptPress={() => setOverlay({ index })}
            />
          ))}
          <Animated.View style={[styles.divider, dividerStyle]} pointerEvents="none">
            <Animated.View style={[styles.handle, handleStyle]}>
              <MaterialIcons name="chevron-left" size={18} color={PHOTO_INK} />
              <MaterialIcons name="chevron-right" size={18} color={PHOTO_INK} style={styles.handleRight} />
            </Animated.View>
          </Animated.View>
          {coverPhotos ? (
            <View
              style={[StyleSheet.absoluteFill, styles.cover, { opacity: cover === 'shown' ? 1 : 0 }]}
              pointerEvents="none"
              accessibilityElementsHidden
              testID="duel-cover"
            >
              {[0, 1].map((index) => (
                <Half
                  key={index}
                  index={index}
                  photo={coverPhotos[index]}
                  prompt={coverPrompts.shared ? '' : index === 0 ? coverPrompts.left : coverPrompts.right}
                  dividerX={restDivider}
                  deckW={deckW}
                  winnerSide={restSide}
                  preview={restSide}
                  progress={restDivider}
                  transition={0}
                  colors={colors}
                  styles={styles}
                />
              ))}
              <View style={[styles.divider, styles.dividerRest]}>
                <View style={styles.handle}>
                  <MaterialIcons name="chevron-left" size={18} color={PHOTO_INK} />
                  <MaterialIcons name="chevron-right" size={18} color={PHOTO_INK} style={styles.handleRight} />
                </View>
              </View>
            </View>
          ) : null}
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
            enabled={canVote}
            holding={holding}
            preview={preview}
            panning={panning}
            committing={committing}
            commit={commit}
            armTick={armTick}
            colors={colors}
            styles={styles}
          />
        ))}
      </View>

      <Modal visible={!!overlay} transparent animationType="fade" onRequestClose={() => setOverlay(null)}>
        <Pressable style={styles.overlay} onPress={() => setOverlay(null)} testID="duel-preview">
          {overlay ? (
            <Text style={[type.displayM, styles.previewPrompt]} testID="duel-preview-prompt">
              {shared || prompts[overlay.index]}
            </Text>
          ) : null}
        </Pressable>
      </Modal>
    </View>
  );
}

// One half of the split. The photo frame is always full width and slides so the visible crop stays centered
// on the pane as it resizes; the prompt plate is a fixed half-width block so text never reflows mid-drag.
function Half({ index, photo, prompt, dividerX, deckW, winnerSide, preview, progress, transition, colors, styles, onPromptPress }) {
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
  // Chosen beat (or hold-swipe preview): the winner gets a check badge that pops in while the loser has slid away.
  const badgeStyle = useAnimatedStyle(() => {
    const chosen = winnerSide.value === index ? Math.min(1, progress.value * 2.5) : 0;
    const p = preview.value === index ? 1 : chosen;
    return { opacity: p, transform: [{ scale: 0.6 + 0.4 * p }] };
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
          transition={transition}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          onLoad={countPhotoLoad}
        />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.shade, shadeStyle]} pointerEvents="none" />
      <Animated.View style={[StyleSheet.absoluteFill, styles.edge, edgeStyle]} pointerEvents="none" />
      <Animated.View style={[styles.badge, badgeStyle]} pointerEvents="none" testID={`duel-chosen-${index}`}>
        <MaterialIcons name="check" size={BADGE_SIZE * 0.6} color={colors.accentTextOn} />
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
            accessibilityLabel={`${isLeft ? 'Left' : 'Right'} photo quest: ${prompt}`}
            testID={`duel-prompt-${index}`}
          >
            <Text style={styles.plateText} numberOfLines={3}>{prompt}</Text>
          </Pressable>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

// Press and hold: the split animates to this photo on the UI thread, release springs it back (no vote).
// One continuous Pan (active after the hold): the same finger sliding clearly toward the other side votes for this photo.
function Thumb({ index, photo, dividerX, deckW, enabled, holding, preview, panning, committing, commit, armTick, colors, styles }) {
  const growSign = index === 0 ? 1 : -1;
  const hold = Gesture.Pan()
    .enabled(enabled)
    .activateAfterLongPress(HOLD_MS)
    .onStart(() => {
      if (committing.value || panning.value) return;
      holding.value = true;
      dividerX.value = withTiming(growSign * (deckW.value / 2), { duration: REVEAL_MS });
      runOnJS(armTick)();
    })
    .onUpdate((event) => {
      if (!holding.value || committing.value) return;
      // Preview only: slide back and forth to change your mind; nothing commits until the finger lifts.
      const next = isHoldSwipe(index, event.translationX, event.translationY) ? index : -1;
      if (next !== preview.value) {
        preview.value = next;
        runOnJS(armTick)();
      }
    })
    .onEnd((event, success) => {
      if (!holding.value || committing.value || !success) return;
      if (isHoldSwipe(index, event.translationX, event.translationY)) commit(index, true);
    })
    .onFinalize(() => {
      // On a vote the check stays up until the next pair; clearing it here made it blink out and fade back in.
      if (!committing.value) preview.value = -1;
      if (!holding.value) return;
      holding.value = false;
      if (!committing.value) dividerX.value = withSpring(0, SPRING_BACK);
    });
  const thumbStyle = useAnimatedStyle(() => {
    const grow = Math.max(0, dividerX.value * growSign);
    return { transform: [{ scale: 1 + 0.1 * commitProgress(grow, deckW.value / 2) }] };
  });
  const ringStyle = useAnimatedStyle(() => ({
    opacity: dividerX.value * growSign > 6 ? 1 : 0,
  }));
  return (
    <GestureDetector gesture={hold}>
      <Animated.View
        style={[styles.thumb, thumbStyle]}
        accessibilityLabel={`Hold to preview ${index === 0 ? 'left' : 'right'} photo`}
        testID={`duel-thumb-${index}`}
      >
        <Image
          source={{ uri: photo?.file_url }}
          placeholder={photo?.thumb_url ? { uri: photo.thumb_url } : undefined}
          recyclingKey={photo?._id ? String(photo._id) : undefined}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          cachePolicy="memory-disk"
          onLoad={countPhotoLoad}
        />
        <Animated.View style={[StyleSheet.absoluteFill, styles.thumbRing, { borderColor: colors.accent }, ringStyle]} />
      </Animated.View>
    </GestureDetector>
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
    cover: { backgroundColor: colors.surface },
    pane: { position: 'absolute', top: 0, bottom: 0, overflow: 'hidden' },
    paneLeft: { left: 0 },
    paneRight: { right: 0 },
    frame: { position: 'absolute', top: 0, bottom: 0 },
    shade: { backgroundColor: colors.scrim },
    edge: { borderWidth: 3, borderColor: colors.accent },
    badge: {
      position: 'absolute',
      alignSelf: 'center',
      top: '50%',
      marginTop: -BADGE_SIZE / 2,
      width: BADGE_SIZE,
      height: BADGE_SIZE,
      borderRadius: BADGE_SIZE / 2,
      backgroundColor: colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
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
    dividerRest: { left: '50%', marginLeft: -1.5 },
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
    previewPrompt: { color: colors.text, textAlign: 'center' },
  });
}
