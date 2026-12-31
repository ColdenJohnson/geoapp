// Cards 2 and 3 of "How it works", told with the quest from card 1. Your photo comes back, a tap sends the challenge to a friend and
// their card turns over to show their photo. Then the same two photos slide together into the vote.
import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image, useImage } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation, Easing, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';

import { MediaPill } from '@/components/quests/MediaChrome';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PressableScale from '@/components/ui/PressableScale';
import { clampOffset, commitProgress, resolveSplitVote } from '@/components/vote/splitVote';
import { usePalette } from '@/hooks/usePalette';
import { heavy, light, medium, outExpo, pop, soft, tick } from '@/lib/onboarding/feel';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const MINE = require('@/assets/onboarding/how/summit-mine.jpg');
const FRIENDS = require('@/assets/onboarding/how/summit-friend.jpg');
const FRIEND = require('@/assets/onboarding/how/friend-camera.jpg');

// Both photos, decoded before the cards that show them. A decoded image is drawn at once and never loaded again, so there is no moment
// without it. Until then (null) the file itself does.
export const useVotePhotos = () => [useImage(MINE), useImage(FRIENDS)];

const FLIGHT_MS = 420;
const FLIP_MS = 380;
const JOIN_MS = 460; // the two cards becoming one split
const PLANE = 60;
const HINT_PX = 26;
const INK = '#1A1A1A'; // on white, over photos: the same in both themes

function WhoPill({ label, style }) {
  const colors = usePalette();
  return (
    <Animated.View style={[styles.who, style]}>
      <MediaPill style={styles.whoPill}>
        <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[type.meta, { color: colors.onMedia, fontWeight: '700' }]}>{label}</Text>
      </MediaPill>
    </Animated.View>
  );
}

// At rest the split's inner corners are square. A winner that fills the stage (`rest`: what is left of the other) gets round ones.
function corners(isLeft, split, rest) {
  'worklet';
  const inner = radii.media * (1 - split) + split * Math.max(0, radii.card - rest);
  const outer = radii.media + (radii.card - radii.media) * split;
  const [left, right] = isLeft ? [outer, inner] : [inner, outer];
  return { borderTopLeftRadius: left, borderBottomLeftRadius: left, borderTopRightRadius: right, borderBottomRightRadius: right };
}

// side 0 = your photo, on the left. The card moves from its place in the challenge to its half of the split as `split` goes 0 -> 1.
function Side({ side, image, isVote, box, split, divider, enter, flip, bump, winner, whoStyle }) {
  const colors = usePalette();
  const { width, height, cardWidth, cardHeight, centers } = box;
  const isLeft = side === 0;
  const place = useAnimatedStyle(() => {
    const s = split.value;
    const paneWidth = width / 2 + (isLeft ? divider.value : -divider.value);
    const w = interpolate(s, [0, 1], [cardWidth, paneWidth]);
    const h = interpolate(s, [0, 1], [cardHeight, height]);
    const left = interpolate(s, [0, 1], [centers[side].x - cardWidth / 2, isLeft ? 0 : width - paneWidth]);
    const top = interpolate(s, [0, 1], [centers[side].y - cardHeight / 2, 0]);
    return {
      width: w, height: h, left, top,
      ...corners(isLeft, s, width - paneWidth),
      opacity: Math.min(1, enter.value * 2),
      transform: [
        { translateX: (1 - enter.value) * width * 0.9 },
        { perspective: 900 },
        { rotate: `${(1 - s) * (isLeft ? -5 : 5)}deg` },
        // Turns over: first the back of the card, from the middle on the photo.
        { rotateY: `${isLeft ? 0 : interpolate(flip.value, [0, 0.5, 0.5001, 1], [0, 90, -90, 0])}deg` },
        { scale: isLeft ? 1 : 1 + bump.value * 0.08 },
      ],
    };
  });
  // As in the real vote (components/vote/DuelDeck.jsx) the photo itself never changes size, only the window onto it does: expo-image
  // loads again on every resize, and drops the picture if that ends while it has no width. The scale fits it to the small card.
  const photo = useAnimatedStyle(() => {
    const s = split.value;
    const paneWidth = width / 2 + (isLeft ? divider.value : -divider.value);
    const w = interpolate(s, [0, 1], [cardWidth, paneWidth]);
    const h = interpolate(s, [0, 1], [cardHeight, height]);
    return { transform: [{ translateX: (w - width) / 2 }, { translateY: (h - height) / 2 }, { scale: Math.max(w / width, h / height) }] };
  });
  const back = useAnimatedStyle(() => ({ opacity: isLeft || flip.value >= 0.5 ? 0 : 1 }));
  const edge = useAnimatedStyle(() => {
    const grow = Math.max(0, isLeft ? divider.value : -divider.value);
    return { opacity: split.value * commitProgress(grow, width / 2), ...corners(isLeft, split.value, width / 2 - grow) };
  });
  const check = useAnimatedStyle(() => ({
    opacity: winner.value === side ? 1 : 0,
    transform: [{ scale: winner.value === side ? withSpring(1, pop) : 0.5 }],
  }));

  return (
    <Animated.View style={[styles.side, { backgroundColor: colors.surface }, place]}>
      <Animated.View style={[styles.photo, { width, height }, photo]}>
        <Image source={image || (isLeft ? MINE : FRIENDS)} style={StyleSheet.absoluteFill} contentFit="cover" />
      </Animated.View>
      <WhoPill label={isLeft ? 'You' : 'Your friend'} style={whoStyle} />
      {/* Gone in the vote: nothing plain may lie over a photo there. */}
      {isLeft || isVote ? null : (
        <Animated.View style={[StyleSheet.absoluteFill, styles.back, { backgroundColor: colors.surfaceRaised }, back]}>
          <Image source={FRIEND} style={styles.friend} contentFit="cover" />
          <Text maxFontSizeMultiplier={1.2} style={[type.label, { color: colors.text }]}>Your friend</Text>
        </Animated.View>
      )}
      <Animated.View style={[StyleSheet.absoluteFill, styles.edge, { borderColor: colors.accent }, edge]} />
      <Animated.View style={[styles.check, { backgroundColor: colors.accent }, check]}>
        <IconSymbol name="checkmark" size={30} color={colors.accentTextOn} weight="bold" />
      </Animated.View>
    </Animated.View>
  );
}

// photos: what useVotePhotos() gave.
export default function SendAndVote({ photos, width, height, isVote, active, onDone, reduceMotion }) {
  const colors = usePalette();
  const cardWidth = Math.min(width * 0.55, (height - 64) * 0.7);
  const cardHeight = cardWidth * 1.4;
  const apart = Math.min(cardWidth * 0.49, (width - cardWidth) / 2); // from the middle, so they overlap rather than leave the screen
  const box = {
    width, height, cardWidth, cardHeight,
    centers: [
      { x: width / 2 - apart, y: height / 2 + 6 },
      { x: width / 2 + apart, y: height / 2 - 30 },
    ],
  };
  const from = { x: box.centers[0].x, y: box.centers[0].y + cardHeight / 2 };
  const to = box.centers[1];

  const mineIn = useSharedValue(reduceMotion ? 1 : 0);
  const friendIn = useSharedValue(reduceMotion ? 1 : 0);
  const flight = useSharedValue(0); // 0 on the button, 1 landed
  const pulse = useSharedValue(0);
  const bump = useSharedValue(0);
  const flip = useSharedValue(0);
  const split = useSharedValue(0);
  const divider = useSharedValue(0); // as in the real vote: pushed right, the left photo grows
  const armed = useSharedValue(false);
  const winner = useSharedValue(-1);
  const sent = useRef(false);
  const landedRef = useRef(false);
  const voted = useRef(false);

  useEffect(() => {
    if (reduceMotion) return;
    mineIn.value = withSpring(1, { damping: 17, stiffness: 150 });
    friendIn.value = withDelay(110, withSpring(1, { damping: 17, stiffness: 150 }));
  }, [friendIn, mineIn, reduceMotion]);

  // The plane asks to be tapped.
  useEffect(() => {
    if (isVote || !active || reduceMotion) return undefined;
    pulse.value = withDelay(900, withRepeat(withSequence(
      withTiming(1, { duration: 1100, easing: outExpo }), withDelay(500, withTiming(0, { duration: 0 })),
    ), -1));
    return () => { cancelAnimation(pulse); pulse.value = 0; };
  }, [active, isVote, pulse, reduceMotion]);

  // Both photos slide together. The divider then shows that it moves.
  useEffect(() => {
    if (!isVote) return undefined;
    cancelAnimation(bump);
    bump.value = 0;
    flight.value = 1;
    // "Next" without sending, or while the plane is still in the air.
    if (!landedRef.current) flip.value = withTiming(1, { duration: reduceMotion ? 0 : FLIP_MS });
    landedRef.current = true;
    split.value = withTiming(1, { duration: reduceMotion ? 0 : JOIN_MS, easing: outExpo });
    if (reduceMotion) return undefined;
    const snap = globalThis.setTimeout(soft, 160);
    const ease = { duration: 340, easing: Easing.inOut(Easing.ease) };
    divider.value = withDelay(1100, withRepeat(withSequence(
      withTiming(HINT_PX, ease), withTiming(-HINT_PX, { ...ease, duration: 560 }), withTiming(0, ease), withDelay(1300, withTiming(0, { duration: 0 })),
    ), -1));
    return () => globalThis.clearTimeout(snap);
  }, [bump, divider, flight, flip, isVote, reduceMotion, split]);

  const landed = () => {
    if (landedRef.current) return;
    landedRef.current = true;
    heavy();
    if (!reduceMotion) bump.value = withSequence(withTiming(1, { duration: 70 }), withSpring(0, pop));
    flip.value = withDelay(reduceMotion ? 0 : 160, withTiming(1, { duration: reduceMotion ? 0 : FLIP_MS, easing: Easing.inOut(Easing.ease) }));
    onDone();
  };
  const send = () => {
    if (sent.current || isVote) return;
    sent.current = true;
    light();
    if (reduceMotion) {
      flight.value = 1;
      landed();
      return;
    }
    flight.value = withTiming(1, { duration: FLIGHT_MS, easing: Easing.inOut(Easing.quad) }, (isDone) => {
      if (isDone) runOnJS(landed)();
    });
  };

  const vote = (side) => {
    if (voted.current || !isVote) return;
    voted.current = true;
    medium();
    cancelAnimation(divider);
    divider.value = withTiming(side === 0 ? width / 2 : -width / 2, { duration: reduceMotion ? 0 : 160 });
    winner.value = side;
    onDone();
  };
  const pan = Gesture.Pan()
    .enabled(isVote)
    .activeOffsetX([-8, 8])
    .failOffsetY([-16, 16])
    .onStart(() => { if (winner.value < 0) cancelAnimation(divider); })
    .onUpdate((event) => {
      if (winner.value >= 0) return;
      divider.value = clampOffset(event.translationX, width / 2);
      const isArmed = commitProgress(divider.value, width / 2) >= 1;
      if (isArmed && !armed.value) runOnJS(tick)();
      armed.value = isArmed;
    })
    .onEnd((event) => {
      if (winner.value >= 0) return;
      const side = resolveSplitVote(divider.value, event.velocityX, width / 2);
      if (side === null) divider.value = withSpring(0, { damping: 17, stiffness: 220 });
      else runOnJS(vote)(side);
    });

  const whoStyle = useAnimatedStyle(() => ({ opacity: 1 - split.value }));
  const button = useAnimatedStyle(() => ({
    opacity: mineIn.value * (1 - Math.min(1, flight.value * 6)),
    transform: [{ scale: 1 - flight.value * 0.4 }],
  }));
  const ripple = useAnimatedStyle(() => ({ opacity: pulse.value === 0 ? 0 : (1 - pulse.value) * 0.7, transform: [{ scale: 1 + pulse.value * 0.7 }] }));
  const plane = useAnimatedStyle(() => {
    const t = flight.value;
    return {
      opacity: t <= 0 || t >= 1 ? 0 : 1,
      transform: [
        { translateX: from.x + (to.x - from.x) * t },
        { translateY: from.y + (to.y - from.y) * t - Math.sin(Math.PI * t) * height * 0.28 },
        { rotate: `${-35 + t * 95}deg` },
        { scale: 1 + Math.sin(Math.PI * t) * 0.35 },
      ],
    };
  });
  const handle = useAnimatedStyle(() => ({
    opacity: winner.value >= 0 ? 0 : interpolate(split.value, [0.8, 1], [0, 1], 'clamp'),
    transform: [{ translateX: width / 2 + divider.value - 1.5 }],
  }));

  return (
    <GestureDetector gesture={pan}>
      <View style={StyleSheet.absoluteFill} collapsable={false} testID="how-send-and-vote">
        {[0, 1].map((side) => (
          <Side
            key={side}
            side={side}
            image={photos[side]}
            isVote={isVote}
            box={box}
            split={split}
            divider={divider}
            enter={side === 0 ? mineIn : friendIn}
            flip={flip}
            bump={bump}
            winner={winner}
            whoStyle={whoStyle}
          />
        ))}
        {isVote ? (
          <>
            {/* The halves are also buttons, for VoiceOver and for people who tap. */}
            <View style={styles.halves}>
              {['Vote for the left photo', 'Vote for the right photo'].map((label, side) => (
                <Pressable key={label} style={styles.half} accessibilityRole="button" accessibilityLabel={label} onPress={() => vote(side)} testID={`how-vote-${side}`} />
              ))}
            </View>
            <Animated.View pointerEvents="none" style={[styles.divider, handle]}>
              <View style={styles.handle}>
                <IconSymbol name="chevron.left.chevron.right" size={20} color={INK} weight="bold" />
              </View>
            </Animated.View>
          </>
        ) : (
          <>
            <Animated.View style={[styles.send, { left: from.x - PLANE / 2, top: from.y - PLANE / 2 }, button]}>
              <Animated.View pointerEvents="none" style={[styles.round, StyleSheet.absoluteFill, { backgroundColor: colors.accent }, ripple]} />
              <PressableScale
                accessibilityLabel="Send the challenge to your friend"
                hitSlop={24}
                haptic={null}
                onPress={send}
                testID="how-send"
                style={[styles.round, styles.plane, { backgroundColor: colors.accent }]}
              >
                <IconSymbol name="paperplane.fill" size={26} color={colors.accentTextOn} weight="semibold" />
              </PressableScale>
            </Animated.View>
            <Animated.View pointerEvents="none" style={[styles.flying, plane]}>
              <IconSymbol name="paperplane.fill" size={34} color={colors.accent} weight="semibold" />
            </Animated.View>
          </>
        )}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  side: { position: 'absolute', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  photo: { position: 'absolute', top: 0, left: 0 },
  back: { alignItems: 'center', justifyContent: 'center', gap: space.s3 },
  friend: { width: 80, height: 80, borderRadius: 40 },
  who: { position: 'absolute', top: space.s3, left: space.s3, right: space.s3, alignItems: 'flex-start' },
  whoPill: { height: 28, paddingHorizontal: space.s3, justifyContent: 'center' },
  edge: { borderWidth: 3 },
  check: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  halves: { ...StyleSheet.absoluteFillObject, flexDirection: 'row' },
  half: { flex: 1 },
  divider: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 3, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  handle: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  send: { position: 'absolute', width: PLANE, height: PLANE },
  round: { borderRadius: PLANE / 2 },
  plane: { width: PLANE, height: PLANE, alignItems: 'center', justifyContent: 'center' },
  flying: { position: 'absolute', left: -17, top: -17 },
});
