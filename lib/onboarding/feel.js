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

function fire(run) {
  const now = Date.now();
  if (now - lastFiredAt < FLOOR_MS) return;
  lastFiredAt = now;
  try {
    Promise.resolve(run()).catch(() => {});
  } catch {
    // haptics are decoration; never let them break a screen
  }
}

const { ImpactFeedbackStyle: Impact, NotificationFeedbackType: Notice } = Haptics;
export const tick = () => fire(() => Haptics.selectionAsync());
export const light = () => fire(() => Haptics.impactAsync(Impact.Light));
export const medium = () => fire(() => Haptics.impactAsync(Impact.Medium));
export const heavy = () => fire(() => Haptics.impactAsync(Impact.Heavy));
export const rigid = () => fire(() => Haptics.impactAsync(Impact.Rigid));
export const soft = () => fire(() => Haptics.impactAsync(Impact.Soft));
export const success = () => fire(() => Haptics.notificationAsync(Notice.Success));
export const warning = () => fire(() => Haptics.notificationAsync(Notice.Warning));

// A continuous buzz (Core Haptics), e.g. under a build-up in the video. Stop it when the player pauses.
export const rumble = (duration, { intensity = 0.6, sharpness = 0.3 } = {}) => (
  fire(() => CoreHaptics.triggerPattern([{ time: 0, type: 'continuous', duration, intensity, sharpness }]))
);
export const stopRumble = () => CoreHaptics.stop();

const CUES = { tick, light, medium, heavy, rigid, soft, success };
// Plays one haptic from a video's cue file: { t, k } or { t, k: 'rumble', d, i }.
export const playCue = (cue) => (cue.k === 'rumble' ? rumble(cue.d, { intensity: cue.i }) : CUES[cue.k]?.());
