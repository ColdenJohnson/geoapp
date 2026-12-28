// Tells which list items the user really saw: on screen (per the list's viewability config) for `delayMs` in a row
// while the screen is focused and the app is in the foreground. A list that updates behind another tab never counts.
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

export default function useSeenItems(onSeen, delayMs = 1000) {
  const timers = useRef(new Map()).current; // key on screen -> its running timer, or null while not counting
  const focused = useRef(false);

  const start = useCallback(() => {
    if (!focused.current || AppState.currentState === 'background') return;
    for (const [key, timer] of timers) {
      if (!timer) timers.set(key, globalThis.setTimeout(() => onSeen(key), delayMs));
    }
  }, [delayMs, onSeen, timers]);

  const stop = useCallback(() => {
    for (const [key, timer] of timers) {
      globalThis.clearTimeout(timer);
      timers.set(key, null);
    }
  }, [timers]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    start();
    return () => { focused.current = false; stop(); };
  }, [start, stop]));

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => (next === 'active' ? start() : stop()));
    return () => { subscription?.remove?.(); stop(); };
  }, [start, stop]);

  // Call with the keys on screen whenever they change.
  return useCallback((keys) => {
    const visible = new Set(keys);
    for (const [key, timer] of timers) {
      if (visible.has(key)) continue;
      globalThis.clearTimeout(timer);
      timers.delete(key);
    }
    for (const key of visible) if (!timers.has(key)) timers.set(key, null);
    start();
  }, [start, timers]);
}
