// A heading that arrives word by word and leaves the same way (SPEC 7.1). All words are laid out from the first frame, so
// nothing reflows. VoiceOver reads it as one sentence. Inside a step it leaves by itself when the host moves on.
import React, { useContext, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  interpolateColor, useAnimatedStyle, useSharedValue, withDelay, withTiming,
} from 'react-native-reanimated';

import { StepContext } from '@/components/onboarding/stepContext';
import { usePalette } from '@/hooks/usePalette';
import { motion, outExpo, soft, tick } from '@/lib/onboarding/feel';

const bare = (word) => word.toLowerCase().replace(/[^\p{L}\p{N}’']/gu, '');
const LONG = 6; // words
const MAX_SCALE = 1.3; // headings are large already: with larger text they'd push the rest off the screen

export const staggerFor = (text, stagger = motion.wordStagger) => (
  text.trim().split(/\s+/).length > LONG ? Math.min(stagger, motion.wordStaggerLong) : stagger
);
// When the last word has landed.
export const wordsDuration = (text, stagger) => (text.trim().split(/\s+/).length - 1) * staggerFor(text, stagger) + motion.wordIn;

function Word({ word, index, count, style, fixedSize, accent, delay, stagger, exiting, reduceMotion }) {
  const colors = usePalette();
  const shown = useSharedValue(0); // 0 -> 1 in
  const gone = useSharedValue(0); // 0 -> 1 out
  const heat = useSharedValue(accent ? 1 : 0); // 1 = accent color
  const color = StyleSheet.flatten(style)?.color ?? colors.text;

  useEffect(() => {
    if (reduceMotion) {
      shown.value = withDelay(delay, withTiming(1, { duration: motion.reduced }));
      heat.value = 0;
      return;
    }
    const at = delay + index * stagger;
    shown.value = withDelay(at, withTiming(1, { duration: motion.wordIn, easing: outExpo }));
    if (accent) heat.value = withDelay(at + motion.wordIn, withTiming(0, { duration: motion.accentFade }));
    // Plays once: a word arrives when it mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!exiting) {
      gone.value = 0;
      return;
    }
    if (reduceMotion) {
      gone.value = withTiming(1, { duration: motion.reduced });
      return;
    }
    const at = index * Math.min(motion.wordOutStagger, motion.wordOut / Math.max(count - 1, 1)); // all gone within LEAVE_MS
    heat.value = withDelay(at, withTiming(1, { duration: motion.wordOut / 2 }));
    gone.value = withDelay(at, withTiming(1, { duration: motion.wordOut }));
  }, [count, exiting, gone, heat, index, reduceMotion]);

  const animated = useAnimatedStyle(() => ({
    opacity: shown.value * (1 - gone.value),
    color: interpolateColor(heat.value, [0, 1], [color, colors.accent]),
    transform: [{ translateY: reduceMotion ? 0 : (1 - shown.value) * motion.wordRise + gone.value * motion.wordOutRise }],
  }));

  return <Animated.Text allowFontScaling={!fixedSize} maxFontSizeMultiplier={MAX_SCALE} style={[style, styles.word, animated]}>{index < count - 1 ? `${word} ` : word}</Animated.Text>;
}

function Words({
  text, style, accentWord, delay = 0, stagger = motion.wordStagger, exiting = false, haptic = 'ends', onDone, containerStyle,
  fixedSize = false, // for text already sized to the screen
  accessibilityRole = 'header',
}) {
  const { active, leaving, reduceMotion } = useContext(StepContext);
  const words = useMemo(() => text.trim().split(/\s+/), [text]);
  const step = staggerFor(text, stagger);
  const accentIndex = accentWord ? words.findIndex((word) => bare(word) === bare(accentWord)) : -1;
  const latest = useRef({});
  latest.current = { active, onDone };

  useEffect(() => {
    const timers = [];
    const at = (ms, run) => timers.push(globalThis.setTimeout(run, ms));
    const last = words.length - 1;
    if (haptic !== 'none' && !reduceMotion) {
      words.forEach((_, i) => {
        const isEnd = i === 0 || i === last;
        if (haptic === 'ends' && !isEnd) return;
        at(delay + i * step, () => { if (latest.current.active) (i === last ? soft : tick)(); });
      });
    }
    at(reduceMotion ? delay + motion.reduced : delay + last * step + motion.wordIn, () => latest.current.onDone?.());
    return () => timers.forEach((timer) => globalThis.clearTimeout(timer));
    // Plays once per text; `Words` is remounted when the text changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const centered = StyleSheet.flatten(style)?.textAlign === 'center';
  return (
    <View
      accessible
      accessibilityRole={accessibilityRole}
      accessibilityLabel={text}
      style={[styles.row, centered && styles.centered, containerStyle]}
    >
      {words.map((word, index) => (
        <Word
          // Words repeat ("the ... the"), so the position is part of the key.
          key={`${index}-${word}`}
          word={word}
          index={index}
          count={words.length}
          style={style}
          fixedSize={fixedSize}
          accent={index === accentIndex}
          delay={delay}
          stagger={step}
          exiting={exiting || leaving}
          reduceMotion={reduceMotion}
        />
      ))}
    </View>
  );
}

export default function WordsIn(props) {
  return <Words key={props.text} {...props} />;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap' },
  centered: { justifyContent: 'center' },
  // The row does the centering. Centered inside its own box, a word shifts by half of the space after it, and the last one doesn't.
  word: { textAlign: 'left' },
});
