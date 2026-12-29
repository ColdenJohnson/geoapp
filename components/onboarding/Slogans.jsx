// Moving slogans: one word a beat, each as wide as the screen, stacked. Then the words leave and the next line starts.
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { StepContext } from '@/components/onboarding/stepContext';
import WordsIn from '@/components/onboarding/WordsIn';
import { usePalette } from '@/hooks/usePalette';
import { motion, rigid } from '@/lib/onboarding/feel';
import { displayFonts } from '@/theme/typography';

const BEAT_MS = 500;
const HOLD_BEATS = 2; // the finished line stays this long
const LEAVE_MS = motion.leave;
const STILL_MS = 3000; // Reduce Motion
const MEASURE_AT = 100; // font size used to measure
// Nunito's own line box, as shares of the font size. iOS cuts letters off at a smaller lineHeight, so the text keeps this one
// and negative margins bring the lines together: capitals (0.705 high) with a small gap.
const LINE_BOX = 1.364;
const ABOVE_CAPITALS = 0.306;
const LINE_HEIGHT = 0.8;

// lines: ['FORGET THE SCROLL.', ...]. width/height: the room it has. onWord(index) counts words from the start.
export default function Slogans({ lines, width, height, color, onWord, haptics = true }) {
  const colors = usePalette();
  const { active, reduceMotion } = useContext(StepContext);
  const [measured, setMeasured] = useState({}); // word -> width at MEASURE_AT
  const [beat, setBeat] = useState({ line: 0, words: 1, leaving: false });
  const allWords = useMemo(() => [...new Set(lines.join(' ').split(' '))], [lines]);
  const ready = allWords.every((word) => measured[word]);
  const words = lines[beat.line].split(' ');
  const count = useRef(0); // words shown so far
  const total = useMemo(() => lines.join(' ').split(' ').length, [lines]);
  const latest = useRef({});
  latest.current = { onWord };

  // One word has just arrived.
  useEffect(() => {
    if (!ready || !active || beat.leaving) return;
    if (haptics && !reduceMotion && count.current < total) rigid(); // the first loop only
    latest.current.onWord?.(count.current);
    count.current += 1;
  }, [active, beat, haptics, ready, reduceMotion, total]);

  useEffect(() => {
    if (!ready || !active) return undefined;
    const next = () => setBeat((now) => {
      const size = lines[now.line].split(' ').length;
      const following = { line: (now.line + 1) % lines.length, words: 1, leaving: false };
      if (reduceMotion || now.leaving) return following;
      return now.words < size ? { ...now, words: now.words + 1 } : { ...now, leaving: true };
    });
    const isWhole = beat.words >= lines[beat.line].split(' ').length;
    let wait = BEAT_MS;
    if (reduceMotion) wait = STILL_MS;
    else if (beat.leaving) wait = LEAVE_MS;
    else if (isWhole) wait = BEAT_MS * HOLD_BEATS;
    const timer = globalThis.setTimeout(next, wait);
    return () => globalThis.clearTimeout(timer);
  }, [active, beat, lines, ready, reduceMotion]);

  // As wide as the screen, unless the line would then be too tall.
  const sizeOf = (word) => {
    const wide = words.map((w) => (width / measured[w]) * MEASURE_AT * 0.98);
    const cap = height / words.length / LINE_HEIGHT;
    const tall = wide.reduce((sum, size) => sum + Math.min(size, cap * 1.6) * LINE_HEIGHT, 0);
    return Math.min(wide[words.indexOf(word)], cap * 1.6) * Math.min(1, height / tall);
  };

  return (
    <View style={{ width, height }} accessible accessibilityRole="text" accessibilityLabel={lines[beat.line]}>
      {ready ? words.slice(0, reduceMotion ? words.length : beat.words).map((word, index) => {
        const fontSize = sizeOf(word);
        return (
          <WordsIn
            key={`${beat.line}-${index}`}
            text={word}
            accentWord={index === words.length - 1 ? word : undefined}
            exiting={beat.leaving}
            haptic="none"
            fixedSize
            accessibilityRole="text"
            containerStyle={{ marginTop: -fontSize * ABOVE_CAPITALS, marginBottom: fontSize * (ABOVE_CAPITALS + LINE_HEIGHT - LINE_BOX) }}
            style={{ fontFamily: displayFonts.black, fontSize, lineHeight: fontSize * LINE_BOX, letterSpacing: -fontSize * 0.03, color: color || colors.text }}
          />
        );
      }) : null}
      {ready ? null : (
        <View style={styles.measure} pointerEvents="none">
          {allWords.map((word) => (
            <Text
              key={word}
              allowFontScaling={false}
              onLayout={({ nativeEvent }) => {
                const wordWidth = nativeEvent.layout.width;
                setMeasured((now) => ({ ...now, [word]: wordWidth || 1 }));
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
