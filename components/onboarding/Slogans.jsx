// The words on the login page: a poster of lines as wide as the page, which come in one by one, each at its own moment (after the
// film: with the notes of its music). The first statement steps back when the second one starts. The last line stays red.
import React, { useContext, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { StepContext } from '@/components/onboarding/stepContext';
import { usePalette } from '@/hooks/usePalette';
import { motion, outExpo, soft } from '@/lib/onboarding/feel';
import { displayFonts } from '@/theme/typography';

const LINES = ['FORGET', 'THE SCROLL.', 'REMEMBER', 'THE FEELING.', 'GO OUTSIDE.', 'BRING PROOF.'];
export const LINE_COUNT = LINES.length;
const SPOKEN = 'Forget the scroll. Remember the feeling. Go outside. Bring proof.';
const FORGOTTEN = 2; // lines that step back once the next one is there
const FORGOTTEN_OPACITY = 0.42;
const IN_MS = 420; // as soft as a plucked note
const RED_MS = 520;
const RISE = 18;
const MEASURE_AT = 100; // font size used to measure
// Nunito's own line box, as shares of the font size. iOS cuts letters off at a smaller lineHeight, so the text keeps this one
// and negative margins bring the lines together: capitals (0.705 high) with a small gap.
const LINE_BOX = 1.364;
const ABOVE_CAPITALS = 0.306;
const LINE_HEIGHT = 0.8;

function Line({ text, fontSize, at, backAt, staysRed }) {
  const colors = usePalette();
  const { leaving, reduceMotion } = useContext(StepContext);
  const shown = useSharedValue(0);
  const red = useSharedValue(1);
  const back = useSharedValue(1); // opacity
  useEffect(() => {
    if (reduceMotion) {
      shown.value = withTiming(1, { duration: motion.reduced });
      red.value = staysRed ? 1 : 0;
      back.value = backAt ? FORGOTTEN_OPACITY : 1;
      return;
    }
    const wait = (moment) => Math.max(0, moment - Date.now());
    shown.value = withDelay(wait(at), withTiming(1, { duration: IN_MS, easing: outExpo }));
    if (!staysRed) red.value = withDelay(wait(at) + IN_MS / 2, withTiming(0, { duration: RED_MS }));
    if (backAt) back.value = withDelay(wait(backAt), withTiming(FORGOTTEN_OPACITY, { duration: RED_MS }));
    // Plays once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (leaving) shown.value = withTiming(0, { duration: motion.leave });
  }, [leaving, shown]);
  const animated = useAnimatedStyle(() => ({
    opacity: shown.value * back.value,
    color: interpolateColor(red.value, [0, 1], [colors.text, colors.accent]),
    transform: [{ translateY: reduceMotion ? 0 : (1 - shown.value) * RISE }],
  }));
  return (
    <Animated.Text
      allowFontScaling={false} // already as wide as the page
      numberOfLines={1}
      style={[styles.line, {
        fontSize, lineHeight: fontSize * LINE_BOX, letterSpacing: -fontSize * 0.03,
        marginTop: -fontSize * ABOVE_CAPITALS, marginBottom: fontSize * (ABOVE_CAPITALS + LINE_HEIGHT - LINE_BOX),
      }, animated]}
    >
      {text}
    </Animated.Text>
  );
}

// times: when each line comes in, as Date.now() values. width/height: the room it has.
export default function Slogans({ times, width, height }) {
  const { active, reduceMotion } = useContext(StepContext);
  const [measured, setMeasured] = useState({}); // line -> width at MEASURE_AT
  const ready = LINES.every((line) => measured[line]);

  useEffect(() => {
    if (!active || reduceMotion) return undefined;
    const timers = times.filter((time) => time > Date.now()).map((time) => globalThis.setTimeout(soft, time - Date.now()));
    return () => timers.forEach((timer) => globalThis.clearTimeout(timer));
  }, [active, reduceMotion, times]);

  const sizes = LINES.map((line) => (width / measured[line]) * MEASURE_AT * 0.98);
  const tall = sizes.reduce((sum, size) => sum + size * LINE_HEIGHT, 0);
  const fit = Math.min(1, height / tall); // a short screen: all smaller, so the lines keep their proportions

  return (
    <View style={{ width }} accessible accessibilityRole="text" accessibilityLabel={SPOKEN} testID="slogans">
      {ready ? LINES.map((line, index) => (
        <Line
          key={line}
          text={line}
          fontSize={sizes[index] * fit}
          at={times[index]}
          backAt={index < FORGOTTEN ? times[FORGOTTEN] : 0}
          staysRed={index === LINES.length - 1}
        />
      )) : (
        <View style={styles.measure} pointerEvents="none">
          {LINES.map((line) => (
            <Text
              key={line}
              allowFontScaling={false}
              onLayout={({ nativeEvent }) => {
                const lineWidth = nativeEvent.layout.width;
                setMeasured((now) => ({ ...now, [line]: lineWidth || 1 }));
              }}
              style={[styles.line, styles.measureText]}
            >
              {line}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { fontFamily: displayFonts.black },
  measure: { position: 'absolute', opacity: 0, width: 4000, alignItems: 'flex-start' },
  measureText: { fontSize: MEASURE_AT, letterSpacing: -MEASURE_AT * 0.03 },
});
