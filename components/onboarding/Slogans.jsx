// The slogans on the login page, on a loop: one word a beat, each as wide as the page, stacked. Then the words leave and the next
// slogan replaces them. Every slogan takes one bar of the film's music, so after the film they stay in time with it.
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { StepContext } from '@/components/onboarding/stepContext';
import WordsIn from '@/components/onboarding/WordsIn';
import { usePalette } from '@/hooks/usePalette';
import { rigid } from '@/lib/onboarding/feel';
import { displayFonts } from '@/theme/typography';

const SLOGANS = ['FORGET THE SCROLL.', 'REMEMBER THE FEELING.', 'GO OUTSIDE.', 'BRING PROOF.'].map((line) => line.split(' '));
const WORDS = [...new Set(SLOGANS.flat())];
const SPOKEN = 'Forget the scroll. Remember the feeling. Go outside. Bring proof.';
export const BEAT_MS = 60000 / 128; // the film's music is 128 BPM
const BAR_MS = BEAT_MS * 4;
const LEAVE_MS = 200; // the words go this long before the next bar
const STILL_MS = 3000; // Reduce Motion: a whole slogan at a time
const MEASURE_AT = 100; // font size used to measure
// Nunito's own line box, as shares of the font size. iOS cuts letters off at a smaller lineHeight, so the text keeps this one
// and negative margins bring the lines together: capitals (0.705 high) with a small gap.
const LINE_BOX = 1.364;
const ABOVE_CAPITALS = 0.306;
const LINE_HEIGHT = 0.8;

// What happens in one loop, and when. words: how many are there.
const MOVING = SLOGANS.flatMap((words, line) => [
  ...words.map((_, i) => ({ line, words: i + 1, at: line * BAR_MS + i * BEAT_MS })),
  { line, words: words.length, leaving: true, at: (line + 1) * BAR_MS - LEAVE_MS },
]);
const STILL = SLOGANS.map((words, line) => ({ line, words: words.length, at: line * STILL_MS }));

// startAt: when the first word lands, as a Date.now() value; null = not yet. width/height: the room it has.
export default function Slogans({ startAt, paused = false, width, height }) {
  const colors = usePalette();
  const { active, reduceMotion } = useContext(StepContext);
  const [measured, setMeasured] = useState({}); // word -> width at MEASURE_AT
  const [step, setStep] = useState(-1); // goes on counting in every loop
  const origin = useRef(null); // when step 0 was, or would have been
  const ready = WORDS.every((word) => measured[word]);
  const steps = reduceMotion ? STILL : MOVING;
  const loopMs = SLOGANS.length * (reduceMotion ? STILL_MS : BAR_MS);

  useEffect(() => {
    if (!ready || !active || paused || startAt === null) return undefined;
    const timeOf = (n) => (n < 0 ? 0 : Math.floor(n / steps.length) * loopMs + steps[n % steps.length].at);
    const next = step + 1;
    origin.current ??= startAt;
    // Each step goes by the start, not by the one before, so nothing adds up. After a pause it goes on from where it was.
    if (Date.now() - origin.current - timeOf(next) > BEAT_MS) origin.current = Date.now() - timeOf(Math.max(step, 0));
    const timer = globalThis.setTimeout(() => {
      if (!reduceMotion && next < steps.length && !steps[next].leaving) rigid(); // the first loop only
      setStep(next);
    }, Math.max(0, origin.current + timeOf(next) - Date.now()));
    return () => globalThis.clearTimeout(timer);
  }, [active, loopMs, paused, ready, reduceMotion, startAt, step, steps]);

  // As wide as the page, unless the slogan would then be too tall.
  const sizes = useMemo(() => SLOGANS.map((words) => {
    const wide = words.map((word) => (width / measured[word]) * MEASURE_AT * 0.98);
    const fit = Math.min(1, height / wide.reduce((sum, size) => sum + size * LINE_HEIGHT, 0));
    return wide.map((size) => size * fit);
  }), [height, measured, width]);

  const now = step < 0 ? null : steps[step % steps.length];
  const words = now ? SLOGANS[now.line] : [];
  return (
    <View
      // As tall as the whole slogan from its first word, so the words don't move as more come in.
      style={{ width, height: now ? sizes[now.line].reduce((sum, size) => sum + size * LINE_HEIGHT, 0) : undefined }}
      accessible
      accessibilityRole="text"
      accessibilityLabel={SPOKEN}
      testID="slogans"
    >
      {words.slice(0, now?.words).map((word, index) => {
        const fontSize = sizes[now.line][index];
        return (
          <WordsIn
            key={`${now.line}-${index}`}
            text={word}
            accentWord={index === words.length - 1 ? word : undefined}
            exiting={Boolean(now.leaving)}
            haptic="none"
            fixedSize
            accessibilityRole="text"
            containerStyle={{ marginTop: -fontSize * ABOVE_CAPITALS, marginBottom: fontSize * (ABOVE_CAPITALS + LINE_HEIGHT - LINE_BOX) }}
            style={{ fontFamily: displayFonts.black, fontSize, lineHeight: fontSize * LINE_BOX, letterSpacing: -fontSize * 0.03, color: colors.text }}
          />
        );
      })}
      {ready ? null : (
        <View style={styles.measure} pointerEvents="none">
          {WORDS.map((word) => (
            <Text
              key={word}
              allowFontScaling={false}
              onLayout={({ nativeEvent }) => {
                const wordWidth = nativeEvent.layout.width;
                setMeasured((all) => ({ ...all, [word]: wordWidth || 1 }));
              }}
              style={styles.measureText}
            >
              {word}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  measure: { position: 'absolute', opacity: 0, width: 4000, alignItems: 'flex-start' },
  measureText: { fontFamily: displayFonts.black, fontSize: MEASURE_AT, letterSpacing: -MEASURE_AT * 0.03 },
});
