// Card 1 of "How it works": the quest deck. Swipe the top card right (or tap it) and it's joined, as on the Quests tab.
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation, Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';

import { MediaPill } from '@/components/quests/MediaChrome';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { medium, pop, rigid } from '@/lib/onboarding/feel';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const QUESTS = [
  { prompt: 'Walk to the top of a mountain', photo: require('@/assets/onboarding/how/summit-card.jpg') }, // the same photo, cropped so the words don't cover the face
  { prompt: 'Land a bottle flip', photo: require('@/assets/onboarding/how/bottle.jpg') },
  { prompt: 'Touch grass', photo: require('@/assets/onboarding/how/grass.jpg') },
];
const COMMIT_PX = 80;
const FLICK = 450; // px/s
const BACK = { damping: 17, stiffness: 220 };
const NUDGE_PX = 28;
const SMALL_CARD = 220; // points wide, on a small phone: the large words don't fit

function Card({ index, x, gone, enter, width, height, stageWidth, reduceMotion }) {
  const colors = usePalette();
  const quest = QUESTS[index];
  const isTop = index === 0;
  const animated = useAnimatedStyle(() => {
    if (isTop) {
      return {
        opacity: reduceMotion ? 1 - gone.value : 1,
        transform: [
          { translateX: x.value + (reduceMotion ? 0 : gone.value * stageWidth * 1.3) },
          { translateY: (1 - enter.value) * 40 },
          { rotate: `${(Math.max(-1, Math.min(1, x.value / width)) + (reduceMotion ? 0 : gone.value)) * 12}deg` },
        ],
      };
    }
    // The cards behind move up as the top one leaves.
    const place = index - Math.min(1, Math.max(gone.value, Math.abs(x.value) / width));
    return {
      opacity: enter.value,
      transform: [
        { translateX: place * (index % 2 ? 16 : -20) },
        { translateY: place * 8 + (1 - enter.value) * (40 + index * 30) },
        { rotate: `${place * (index % 2 ? 6 : -4)}deg` },
        { scale: 1 - place * 0.05 },
      ],
    };
  });
  const shade = useAnimatedStyle(() => ({ opacity: isTop ? 0 : gone.value * 0.6 })); // joined: the others can wait
  const badge = useAnimatedStyle(() => ({ opacity: Math.max(gone.value, Math.min(1, Math.max(0, (x.value - 20) / 50))) }));

  return (
    <Animated.View style={[styles.card, { width, height, zIndex: QUESTS.length - index, backgroundColor: colors.surface }, animated]}>
      <Image source={quest.photo} style={StyleSheet.absoluteFill} contentFit="cover" />
      <LinearGradient colors={['transparent', 'rgba(0,0,0,0.65)']} locations={[0.4, 1]} style={StyleSheet.absoluteFill} />
      {isTop ? (
        <Animated.View style={[styles.badge, badge]}>
          <MediaPill style={styles.pill}><Text style={[type.label, { color: colors.onMedia }]}>Join</Text></MediaPill>
        </Animated.View>
      ) : null}
      <View style={styles.face}>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={3} style={[width < SMALL_CARD ? type.title : type.displayL, { color: colors.onMedia }]}>{quest.prompt}</Text>
        <View style={[styles.camera, { backgroundColor: colors.accent }]}>
          <IconSymbol name="camera.fill" size={20} color={colors.accentTextOn} weight="semibold" />
        </View>
      </View>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.canvas }, shade]} />
    </Animated.View>
  );
}

export default function JoinDeck({ width, height, active, onDone, reduceMotion }) {
  const colors = usePalette();
  const x = useSharedValue(0);
  const gone = useSharedValue(0);
  const enter = useSharedValue(reduceMotion ? 1 : 0);
  const touched = useSharedValue(false);
  const cardHeight = Math.min(height - 24, width * 1.04);
  const cardWidth = Math.min(width * 0.82, cardHeight * 0.8);

  useEffect(() => {
    enter.value = withSpring(1, { damping: 16, stiffness: 170 });
  }, [enter]);

  // Shows the way until it's touched.
  useEffect(() => {
    if (!active || reduceMotion) return undefined;
    const ease = { duration: 380, easing: Easing.inOut(Easing.ease) };
    x.value = withDelay(1000, withRepeat(withSequence(
      withTiming(NUDGE_PX, ease), withTiming(0, ease), withDelay(1640, withTiming(0, { duration: 0 })),
    ), -1));
    return () => { if (!touched.value) x.value = withTiming(0, { duration: 150 }); };
  }, [active, reduceMotion, touched, x]);

  const joined = () => { medium(); onDone(); };
  const wrongWay = () => rigid();
  const join = () => {
    'worklet';
    if (gone.value > 0) return;
    cancelAnimation(x);
    touched.value = true;
    gone.value = 0.001; // from now on it's going
    gone.value = withTiming(1, { duration: 320, easing: Easing.out(Easing.quad) });
    runOnJS(joined)();
  };
  const pan = Gesture.Pan()
    .activeOffsetX([-8, 8])
    .failOffsetY([-16, 16])
    .onStart(() => { touched.value = true; cancelAnimation(x); })
    .onChange((event) => {
      if (gone.value === 0) x.value += event.changeX * (x.value < 0 ? 0.5 : 1); // heavier the wrong way
    })
    .onEnd((event) => {
      if (gone.value > 0) return;
      if (x.value > COMMIT_PX || (x.value > 16 && event.velocityX > FLICK)) {
        join();
        return;
      }
      if (x.value < -30) runOnJS(wrongWay)();
      x.value = withSpring(0, BACK);
    });
  const tap = Gesture.Tap().onEnd((_event, isDone) => { if (isDone) join(); });

  const check = useAnimatedStyle(() => ({
    opacity: gone.value > 0.4 ? 1 : 0,
    transform: [{ scale: gone.value > 0.4 && !reduceMotion ? withSpring(1, pop) : 0.5 + (reduceMotion ? 0.5 : 0) }],
  }));

  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <View
        style={styles.stage}
        collapsable={false}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`Quest: ${QUESTS[0].prompt}. Join`}
        onAccessibilityTap={join}
        testID="how-join"
      >
        {QUESTS.map((quest, index) => (
          <Card
            key={quest.prompt}
            index={index}
            x={x}
            gone={gone}
            enter={enter}
            width={cardWidth}
            height={cardHeight}
            stageWidth={width}
            reduceMotion={reduceMotion}
          />
        ))}
        <Animated.View style={[styles.check, { backgroundColor: colors.accent }, check]}>
          <IconSymbol name="checkmark" size={30} color={colors.accentTextOn} weight="bold" />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  stage: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  card: { position: 'absolute', borderRadius: radii.card, overflow: 'hidden' },
  badge: { position: 'absolute', top: space.s4, left: space.s4 },
  pill: { height: 36, paddingHorizontal: space.s4, justifyContent: 'center' },
  face: { position: 'absolute', left: space.s5, right: space.s5, bottom: space.s5, gap: space.s3 },
  check: { zIndex: 9, width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  camera: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
