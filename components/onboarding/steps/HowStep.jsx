// "How it works" in three gestures, all about one quest: join it, send it to a friend, then vote between your photo and theirs. You do each
// thing instead of reading about it. "Next" comes up when it's done, or after a moment for whoever doesn't want to play.
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import Arrive from '@/components/onboarding/Arrive';
import JoinDeck from '@/components/onboarding/how/JoinDeck';
import SendAndVote, { useVotePhotos } from '@/components/onboarding/how/SendAndVote';
import QuietButton from '@/components/onboarding/profile/QuietButton';
import StepTitle from '@/components/onboarding/profile/StepTitle';
import StepScreen from '@/components/onboarding/StepScreen';
import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { pop } from '@/lib/onboarding/feel';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const CARDS = [
  { heading: 'Join a quest', accentWord: 'Join', prompt: 'Swipe right', done: 'You’re on it.' },
  { heading: 'Challenge your friends', accentWord: 'Challenge', prompt: 'Tap to send', done: 'Now it’s their problem.' },
  // In the real vote the photo you make bigger wins, so swiping "toward" a photo would pick the other one.
  { heading: 'Pick your favorite', accentWord: 'favorite', prompt: 'Swipe to make the best one bigger', done: 'Every photo has a score.\nWin votes to climb!' },
];
const NEXT_AFTER_MS = 2500;
const SKIP_AFTER_MS = 2000;
const DECK_OUT_MS = 180;
const SHORT = 700; // points: on an iPhone SE everything moves closer together, or the line under the cards is behind the button

function Dot({ isOn, reduceMotion }) {
  const colors = usePalette();
  const on = useSharedValue(isOn ? 1 : 0);
  useEffect(() => { on.value = reduceMotion ? withTiming(isOn ? 1 : 0) : withSpring(isOn ? 1 : 0, pop); }, [isOn, on, reduceMotion]);
  const animated = useAnimatedStyle(() => ({ width: 6 + on.value * 14 }));
  return <Animated.View style={[styles.dot, { backgroundColor: isOn ? colors.text : colors.chip }, animated]} />;
}

export default function HowStep({ active, onNext, onSkip, reduceMotion }) {
  const colors = usePalette();
  const { fontScale, height: screenHeight } = useWindowDimensions();
  const isShort = screenHeight < SHORT;
  const [index, setIndex] = useState(0);
  const [isDone, setIsDone] = useState(false);
  const [canPass, setCanPass] = useState(false); // "Next" without doing it
  const [canSkip, setCanSkip] = useState(false);
  const [hasDeck, setHasDeck] = useState(true); // stays for a moment under the next card, on its way out
  const [stage, setStage] = useState(null);
  const [round, setRound] = useState(0); // going back starts the card over
  const moving = useRef(false);
  const photos = useVotePhotos();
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
    moving.current = false;
  };
  const back = () => {
    setRound(round + 1);
    if (index === 1) setHasDeck(true);
    show(index - 1);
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
    show(index + 1);
  };

  const deck = useSharedValue(1);
  const isDeckLeaving = index > 0;
  useEffect(() => {
    if (!isDeckLeaving) {
      deck.value = 1;
      return undefined;
    }
    deck.value = withTiming(0, { duration: DECK_OUT_MS });
    const timer = globalThis.setTimeout(() => setHasDeck(false), DECK_OUT_MS + 50);
    return () => globalThis.clearTimeout(timer);
  }, [deck, isDeckLeaving]);
  const deckStyle = useAnimatedStyle(() => ({ opacity: deck.value, transform: [{ scale: reduceMotion ? 1 : 0.9 + deck.value * 0.1 }] }));

  const line = isDone ? card.done : card.prompt;
  const isNextUp = isDone || canPass;
  const nextLabel = isLast ? 'Got it' : 'Next';

  return (
    <StepScreen
      testID="step-how"
      onBack={index > 0 ? back : undefined}
      footer={(
        <View style={styles.footer}>
          <View style={styles.next}>
            {isNextUp ? (
              <Arrive key={`${index}-${isDone}`} rise={10} duration={220}>
                <PillButton label={nextLabel} variant={isDone ? 'primary' : 'secondary'} haptic="tap" onPress={next} testID="how-next" />
              </Arrive>
            ) : null}
          </View>
          <View style={styles.skip}>
            {canSkip && !(isLast && isDone) ? <Arrive><QuietButton label="Skip" onPress={() => onSkip({ card: index + 1 })} testID="how-skip" /></Arrive> : null}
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
      <StepTitle heading={card.heading} accentWord={card.accentWord} align="center" style={[styles.title, isShort && styles.closer, { minHeight: 88 * fontScale }]} />
      <View
        style={[styles.stage, isShort && styles.stageShort]}
        testID="how-stage"
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          setStage((now) => now ?? { width, height });
        }}
      >
        {stage && hasDeck ? (
          <Animated.View pointerEvents={isDeckLeaving ? 'none' : 'auto'} style={[StyleSheet.absoluteFill, deckStyle]}>
            <JoinDeck key={round} {...stage} active={active && !isDeckLeaving} onDone={finish} reduceMotion={reduceMotion} />
          </Animated.View>
        ) : null}
        {stage && index > 0 ? (
          <SendAndVote key={round} {...stage} photos={photos} isVote={index === 2} active={active} onDone={finish} reduceMotion={reduceMotion} />
        ) : null}
      </View>
      <View style={[styles.line, isShort && styles.lineShort]}>
        <Arrive key={line} rise={8} duration={220}>
          <Text style={[isDone ? type.title : type.body, styles.lineText, { color: isDone ? colors.text : colors.textMuted }]}>{line}</Text>
        </Arrive>
      </View>
    </StepScreen>
  );
}

const styles = StyleSheet.create({
  top: { alignItems: 'center', gap: space.s2, marginTop: -(space.s6 + space.s4) }, // takes back StepScreen's space, for the cards,
  dots: { flexDirection: 'row', gap: 6 },
  dot: { height: 6, borderRadius: 3 },
  title: { marginTop: space.s4, justifyContent: 'center' }, // always two lines tall, so the stage keeps its size
  stage: { flex: 1, minHeight: 260, marginTop: space.s5, marginHorizontal: -space.s2 },
  line: { minHeight: 48, marginTop: space.s5, alignItems: 'center', justifyContent: 'center' },
  lineText: { textAlign: 'center' },
  // The last also takes back StepScreen's space around the content.
  closer: { marginTop: space.s1 },
  stageShort: { minHeight: 220, marginTop: space.s2 },
  lineShort: { marginTop: space.s2, marginBottom: -space.s6 },
  footer: { gap: space.s1 },
  next: { minHeight: 60, justifyContent: 'flex-end' },
  skip: { minHeight: 44 },
});
