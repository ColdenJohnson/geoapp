// The user's photo in the middle, with places for friends around it. A ring grows out of the photo and the places pop up as it
// passes. Silhouettes at first; `people` who were found take their places; `early`: the places stay open.
import React, { useContext, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';

import Avatar from '@/components/friends/Avatar';
import PhotoCircle from '@/components/onboarding/PhotoCircle';
import { StepContext } from '@/components/onboarding/stepContext';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { pop, soft } from '@/lib/onboarding/feel';

const RING_MS = 1200;
const RING_R = 210;
const START_MS = 300;
// Around the photo: angle in degrees (0 = right, clockwise), distance, size. In the order they fill up.
const SEATS = [
  { angle: -128, r: 138, size: 66 },
  { angle: -38, r: 146, size: 56 },
  { angle: 152, r: 146, size: 58 },
  { angle: 34, r: 142, size: 70 },
  { angle: -84, r: 158, size: 40 },
  { angle: 92, r: 152, size: 44 },
];
const DOTS = [{ angle: -10, r: 118 }, { angle: 118, r: 118 }, { angle: 215, r: 178 }, { angle: 330, r: 178 }];
const at = ({ angle, r }, size, scale) => ({
  position: 'absolute',
  width: size,
  height: size,
  left: '50%',
  top: '50%',
  marginLeft: Math.cos((angle * Math.PI) / 180) * r * scale - size / 2,
  marginTop: Math.sin((angle * Math.PI) / 180) * r * scale - size / 2,
});
// When the ring's edge reaches a distance: it eases out, so it covers most of the way early.
const reaches = (r) => START_MS + RING_MS * (1 - Math.sqrt(Math.max(0, 1 - r / RING_R)));

function Ring({ running, repeat, scale }) {
  const colors = usePalette();
  const grown = useSharedValue(0);
  useEffect(() => {
    if (!running) return undefined;
    const grow = withTiming(1, { duration: RING_MS, easing: Easing.out(Easing.quad) });
    grown.value = 0;
    grown.value = repeat
      ? withRepeat(withSequence(grow, withTiming(0, { duration: 0 })), -1)
      : withDelay(START_MS, grow);
    return () => cancelAnimation(grown);
  }, [grown, repeat, running]);
  const size = RING_R * 2 * scale;
  const animated = useAnimatedStyle(() => ({
    opacity: grown.value === 0 ? 0 : 0.9 * (1 - grown.value),
    transform: [{ scale: 0.25 + 0.75 * grown.value }],
  }));
  return (
    <Animated.View
      style={[at({ angle: 0, r: 0 }, size, 1), { borderRadius: size / 2, borderWidth: 2, borderColor: colors.accent }, animated]}
    />
  );
}

function Seat({ seat, index, scale, person, open, still }) {
  const colors = usePalette();
  const { active, reduceMotion } = useContext(StepContext);
  const size = seat.size * scale;
  const shown = useSharedValue(reduceMotion ? 1 : 0);
  const filled = useSharedValue(1);
  const bob = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) shown.value = 1;
    else shown.value = withDelay(reaches(seat.r), withSpring(1, pop));
    // Pops up once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!active || reduceMotion || still) return undefined;
    const half = 1500 + index * 170; // never in step with each other
    bob.value = withRepeat(withSequence(
      withTiming(1, { duration: half, easing: Easing.inOut(Easing.sin) }),
      withTiming(-1, { duration: half, easing: Easing.inOut(Easing.sin) }),
    ), -1, true);
    return () => cancelAnimation(bob);
  }, [active, bob, index, reduceMotion, still]);
  const uid = person?.uid;
  useEffect(() => {
    if (!uid || reduceMotion) return;
    filled.value = 0.5;
    filled.value = withDelay(index * 110, withSpring(1, pop));
  }, [filled, index, reduceMotion, uid]);

  const animated = useAnimatedStyle(() => ({
    opacity: Math.min(1, shown.value * 1.5),
    transform: [{ translateY: bob.value * 5 }, { scale: shown.value * filled.value }],
  }));
  const circle = { width: size, height: size, borderRadius: size / 2 };
  let content = (
    <View style={[circle, styles.center, { backgroundColor: index % 2 ? colors.surfaceRaised : colors.chip }]}>
      <IconSymbol name="person.fill" size={size * 0.5} color={colors.textMuted} />
    </View>
  );
  if (open) content = <View style={[circle, styles.open, { borderColor: colors.textMuted }]} />;
  if (person) content = <Avatar user={person} size={size} style={{ borderWidth: 2, borderColor: colors.accent }} />;
  return <Animated.View style={[at(seat, size, scale), animated]}>{content}</Animated.View>;
}

export default function Orbit({ uri, name, stage = 'idle', people = [], photoSize = 132, scale = 1 }) {
  const colors = usePalette();
  const { active, reduceMotion } = useContext(StepContext);
  const turn = useSharedValue(0);
  const early = stage === 'early';

  useEffect(() => {
    if (!active || reduceMotion) return undefined;
    turn.value = 0;
    turn.value = withRepeat(withTiming(360, { duration: 40000, easing: Easing.linear }), -1);
    return () => cancelAnimation(turn);
  }, [active, reduceMotion, turn]);
  useEffect(() => {
    if (!active || reduceMotion) return undefined;
    const times = SEATS.map((seat) => reaches(seat.r)).sort((a, b) => a - b).slice(0, 4);
    const timers = times.map((ms, i) => globalThis.setTimeout(soft, ms + i * 70));
    return () => timers.forEach((timer) => globalThis.clearTimeout(timer));
    // With the entrance only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const turning = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  const orbit = (r) => <View style={[at({ angle: 0, r: 0 }, r * 2 * scale, 1), styles.orbit, { borderRadius: r * scale, borderColor: colors.divider }]} />;

  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      {orbit(118)}
      {orbit(178)}
      <Animated.View style={[StyleSheet.absoluteFill, turning]}>
        {DOTS.map((dot) => <View key={dot.angle} style={[at(dot, 6, scale), { borderRadius: 3, backgroundColor: colors.accent }]} />)}
      </Animated.View>
      {reduceMotion ? null : <Ring key={stage} running={active && !early && stage !== 'found'} repeat={stage === 'looking'} scale={scale} />}
      {SEATS.map((seat, index) => (
        <Seat key={seat.angle} seat={seat} index={index} scale={scale} person={stage === 'found' ? people[index] : null} open={early || (stage === 'found' && !people[index])} />
      ))}
      <View style={[StyleSheet.absoluteFill, styles.center]}>
        <PhotoCircle uri={uri} name={name || '?'} size={photoSize} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  orbit: { borderWidth: 1 },
  open: { borderWidth: 1.5, borderStyle: 'dashed', opacity: 0.6 },
});
