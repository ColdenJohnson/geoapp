// lib/haptics.js
// The only place screens should trigger haptics. Four levels, ordered by weight:
//   tap()      selection tick: ordinary presses, toggles, tab switches
//   press()    impact light: slightly more physical presses (e.g. long-press engaged)
//   primary()  impact medium: the main action (shutter, vote commit, send)
//   success()  notification success: big positive moments only (upload landed, reward, challenge done)
// Never stack haptics for one gesture: any call within DEDUPE_MS of the previous one is dropped, so a
// PressableScale haptic plus a handler that also calls a haptic fires once (the first wins).
import * as Haptics from 'expo-haptics';

export const DEDUPE_MS = 120;
let lastFiredAt = 0;

function fire(run) {
  const now = Date.now();
  if (now - lastFiredAt < DEDUPE_MS) return;
  lastFiredAt = now;
  try {
    Promise.resolve(run()).catch(() => {});
  } catch {
    // haptics are decoration; never let them break a press
  }
}

export const tap = () => fire(() => Haptics.selectionAsync());
export const press = () => fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
export const primary = () => fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
export const success = () => fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));

const LEVELS = { tap, press, primary, success };
export function fireHaptic(level) {
  LEVELS[level]?.();
}

// Test helper: forget the previous haptic so the next call isn't deduped.
export function __resetHapticsForTests() {
  lastFiredAt = 0;
}
