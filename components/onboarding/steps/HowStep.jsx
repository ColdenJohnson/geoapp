// "How it works" in three gestures, all about one quest: join it, send it to a friend, then vote between your photo and theirs. You do each
// thing instead of reading about it. "Next" comes up when it's done, or after a moment for whoever doesn't want to play.
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import Arrive from '@/components/onboarding/Arrive';
import JoinDeck from '@/components/onboarding/how/JoinDeck';
import SendAndVote from '@/components/onboarding/how/SendAndVote';
import QuietButton from '@/components/onboarding/profile/QuietButton';
import StepTitle from '@/components/onboarding/profile/StepTitle';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';
import { usePalette } from '@/hooks/usePalette';
import { motion, pop } from '@/lib/onboarding/feel';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const CARDS = [
  { heading: 'Join a quest', accentWord: 'Join', prompt: 'Swipe right', done: 'You’re on it.' },
  { heading: 'Challenge your friends', accentWord: 'Challenge', prompt: 'Tap to send', done: 'Now it’s their problem.' },
  // In the real vote the photo you make bigger wins, so swiping "toward" a photo would pick the other one.
  { heading: 'Pick your favorite', accentWord: 'favorite', prompt: 'Swipe to make the best one bigger', done: 'Votes decide who’s on top.' },
];
const NEXT_AFTER_MS = 2500;
const SKIP_AFTER_MS = 2000;

function Dot({ isOn, reduceMotion }) {
  const colors = usePalette();
  const on = useSharedValue(isOn ? 1 : 0);
  useEffect(() => { on.value = reduceMotion ? withTiming(isOn ? 1 : 0) : withSpring(isOn ? 1 : 0, pop); }, [isOn, on, reduceMotion]);
  const animated = useAnimatedStyle(() => ({ width: 6 + on.value * 14 }));
  return <Animated.View style={[styles.dot, { backgroundColor: isOn ? colors.text : colors.chip }, animated]} />;
}

export default function HowStep({ active, onNext, onSkip, reduceMotion }) {
  const colors = usePalette();
  const [index, setIndex] = useState(0);
  const [isDone, setIsDone] = useState(false);
  const [canPass, setCanPass] = useState(false); // "Next" without doing it
  const [canSkip, setCanSkip] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false); // the deck is on its way out
  const [stage, setStage] = useState(null);
  const moving = useRef(false);
  const card = CARDS[index];
  const isLast = index === CARDS.length - 1;

  useEffect(() => {
    const timer = globalThis.setTimeout(() => setCanSkip(true), SKIP_AFTER_MS);
    return () => globalThis.clearTimeout(timer);
  }, []);
  useEffect(() => {
    const timer = globalThis.setTimeout(() => setCanPass(true), NEXT_AFTER_MS);
    return () => globalThis.clearTimeout(timer);
  }, [index]);

  const show = (i) => {
    setIndex(i);
    setIsDone(false);
    setCanPass(false);
    setIsLeaving(false);
    moving.current = false;
  };
  const finish = () => {
    setIsDone(true);
    AccessibilityInfo.announceForAccessibility?.(card.done);
  };
  const next = () => {
    if (moving.current) return;
    moving.current = true;
    if (isLast) {
      onNext('finished');
      return;
    }
    if (index > 0) {
      show(index + 1);
      return;
    }
    setIsLeaving(true);
    globalThis.setTimeout(() => show(1), reduceMotion ? motion.reduced : 200);
  };

  const deck = useSharedValue(1);
  useEffect(() => { if (isLeaving) deck.value = withTiming(0, { duration: reduceMotion ? motion.reduced : 200 }); }, [deck, isLeaving, reduceMotion]);
  const deckStyle = useAnimatedStyle(() => ({ opacity: deck.value, transform: [{ scale: reduceMotion ? 1 : 0.92 + deck.value * 0.08 }] }));

  const line = isDone ? card.done : card.prompt;
  const isNextUp = isDone || canPass;

  return (
    <StepScreen
      testID="step-how"
      footer={(
        <View style={styles.footer}>
          <View style={styles.next}>
            {isNextUp ? (
              <Arrive key={index} rise={10} duration={220}>
                <RingButton label={isLast ? 'Got it' : 'Next'} ring={isDone} onPress={next} haptic="tap" testID="how-next" />
              </Arrive>
            ) : null}
          </View>
          <View style={styles.skip}>
            {canSkip && !(isLast && isDone) ? <Arrive><QuietButton label="Skip" onPress={() => onSkip()} testID="how-skip" /></Arrive> : null}
          </View>
        </View>
      )}
    >
      <View style={styles.top}>
        <Text style={[type.label, { color: colors.textMuted }]}>How it works</Text>
        <View style={styles.dots} accessibilityElementsHidden>
          {CARDS.map((item, i) => <Dot key={item.heading} isOn={i === index} reduceMotion={reduceMotion} />)}
        </View>
      </View>
      <StepTitle heading={card.heading} accentWord={card.accentWord} align="center" style={styles.title} />
      <View
        style={styles.stage}
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          setStage((now) => now ?? { width, height });
        }}
      >
        {stage && index === 0 ? (
          <Animated.View style={[StyleSheet.absoluteFill, deckStyle]}>
            <JoinDeck {...stage} active={active} onDone={finish} reduceMotion={reduceMotion} />
          </Animated.View>
        ) : null}
        {stage && index > 0 ? (
          <SendAndVote {...stage} isVote={index === 2} active={active} onDone={finish} reduceMotion={reduceMotion} />
        ) : null}
      </View>
      <View style={styles.line}>
        <Arrive key={line} rise={8} duration={220}>
          <Text style={[isDone ? type.title : type.body, styles.lineText, { color: isDone ? colors.text : colors.textMuted }]}>{line}</Text>
        </Arrive>
      </View>
    </StepScreen>
  );
}

const styles = StyleSheet.create({
  top: { alignItems: 'center', gap: space.s2 },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { height: 6, borderRadius: 3 },
  title: { minHeight: 88, marginTop: space.s4, justifyContent: 'center' }, // two lines, so the stage keeps its size
  stage: { flex: 1, minHeight: 260, marginTop: space.s5 },
  line: { minHeight: 28, marginTop: space.s5, alignItems: 'center', justifyContent: 'center' },
  lineText: { textAlign: 'center' },
  footer: { gap: space.s1 },
  next: { minHeight: 60, justifyContent: 'flex-end' },
  skip: { minHeight: 44 },
});
