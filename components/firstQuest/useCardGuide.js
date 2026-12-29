// The first quest's card asks to be swiped: it leans to the right every 2.4 s, then less often, until it is touched.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing } from 'react-native';

import { rigid, soft } from '@/lib/onboarding/feel';

const LEAN = 34;
const FIRST_MS = 900;
const EVERY_MS = 2400;
const CALM_AFTER = 6; // leans; then rarer, so it doesn't nag someone who is looking around
const CALM_MS = 7000;
const WRONG_WAY_MS = 2600;
const BUZZES = 3; // after that it moves silently

export function useCardGuide({ isOn, reduceMotion }) {
  const lean = useRef(new Animated.Value(0)).current;
  const [isHeld, setIsHeld] = useState(false);
  const [hint, setHint] = useState('swipe'); // or 'wrong'
  const wrongWays = useRef(0);
  const leans = useRef(0);
  const hintTimer = useRef(null);

  const nudge = useCallback(() => {
    if (leans.current < BUZZES) soft();
    leans.current += 1;
    if (reduceMotion) return;
    Animated.sequence([
      Animated.timing(lean, { toValue: LEAN, duration: 300, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.spring(lean, { toValue: 0, damping: 9, stiffness: 150, mass: 0.8, useNativeDriver: true }),
    ]).start();
  }, [lean, reduceMotion]);

  useEffect(() => {
    if (!isOn || isHeld || reduceMotion) return undefined;
    let timer = null;
    const next = (delay) => { timer = globalThis.setTimeout(() => { nudge(); next(leans.current < CALM_AFTER ? EVERY_MS : CALM_MS); }, delay); };
    next(FIRST_MS);
    return () => globalThis.clearTimeout(timer);
  }, [isHeld, isOn, nudge, reduceMotion]);

  useEffect(() => () => globalThis.clearTimeout(hintTimer.current), []);

  const hold = useCallback(() => {
    setIsHeld(true);
    Animated.timing(lean, { toValue: 0, duration: 120, useNativeDriver: true }).start();
  }, [lean]);
  const release = useCallback(() => setIsHeld(false), []);

  // Says which way to swipe. Returns how often it has.
  const wrongWay = useCallback(() => {
    wrongWays.current += 1;
    rigid();
    setHint('wrong');
    globalThis.clearTimeout(hintTimer.current);
    hintTimer.current = globalThis.setTimeout(() => setHint('swipe'), WRONG_WAY_MS);
    return wrongWays.current;
  }, []);

  return useMemo(() => ({ lean, hint, nudge, hold, release, wrongWay }), [hint, hold, lean, nudge, release, wrongWay]);
}
