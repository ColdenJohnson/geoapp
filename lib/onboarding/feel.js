// How onboarding moves and feels (SPEC 7). Haptics call expo-haptics directly: lib/haptics.js drops anything within
// 120 ms, which is too slow for words and video cues. Here the floor is 60 ms.
import * as Haptics from 'expo-haptics';
import CoreHaptics from 'react-native-haptic-feedback';
import { Easing } from 'react-native-reanimated';

export const outExpo = Easing.bezier(0.16, 1, 0.3, 1);
export const motion = {
  wordIn: 180, wordStagger: 90, wordStaggerLong: 60, wordRise: 14, accentFade: 220,
  wordOut: 130, wordOutStagger: 40, wordOutRise: -6,
  sheetIn: 260, sheetOut: 180, reduced: 150,
  leave: 260, // a step's exit, before the next one mounts
};
export const pop = { damping: 12, stiffness: 260, mass: 0.7 };

const FLOOR_MS = 60;
let lastFiredAt = 0;

function play(run) {
  try {
    Promise.resolve(run()).catch(() => {});
  } catch {
    // haptics are decoration; never let them break a screen
  }
}

function fire(run) {
  const now = Date.now();
  if (now - lastFiredAt < FLOOR_MS) return;
  lastFiredAt = now;
  play(run);
}

const { ImpactFeedbackStyle: Impact, NotificationFeedbackType: Notice } = Haptics;
const HAPTICS = {
  tick: () => Haptics.selectionAsync(),
  light: () => Haptics.impactAsync(Impact.Light),
  medium: () => Haptics.impactAsync(Impact.Medium),
  heavy: () => Haptics.impactAsync(Impact.Heavy),
  rigid: () => Haptics.impactAsync(Impact.Rigid),
  soft: () => Haptics.impactAsync(Impact.Soft),
  success: () => Haptics.notificationAsync(Notice.Success),
  warning: () => Haptics.notificationAsync(Notice.Warning),
};
export const tick = () => fire(HAPTICS.tick);
export const light = () => fire(HAPTICS.light);
export const medium = () => fire(HAPTICS.medium);
export const heavy = () => fire(HAPTICS.heavy);
export const rigid = () => fire(HAPTICS.rigid);
export const soft = () => fire(HAPTICS.soft);
export const success = () => fire(HAPTICS.success);
export const warning = () => fire(HAPTICS.warning);

// A continuous buzz (Core Haptics), e.g. under a build-up in the video. Stop it when the player pauses.
const buzz = (duration, { intensity = 0.6, sharpness = 0.3 } = {}) => (
  CoreHaptics.triggerPattern([{ time: 0, type: 'continuous', duration, intensity, sharpness }])
);
export const rumble = (duration, options) => fire(() => buzz(duration, options));
export const stopRumble = () => CoreHaptics.stop();

// Plays one haptic from a video's cue file: { t, k } or { t, k: 'rumble', d, i }. No floor here: the film has already spaced its
// cues, and a late frame can bring two of them closer together than they were written.
export const playCue = (cue) => play(cue.k === 'rumble' ? () => buzz(cue.d, { intensity: cue.i }) : HAPTICS[cue.k]);
