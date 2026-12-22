// Quiet photo-location collection, kept so a map can be built later. There is no map UI.
// - The system "when in use" prompt is shown at most once per user, late (account >= ~7 days old and
//   >= ~10 photos uploaded) and only at a calm moment on the Quests tab (useLocationPrompt).
// - If granted, uploads attach a fast, best-effort location (readPhotoLocation); it never prompts.
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { useIsFocused } from '@react-navigation/native';
import { usePathname } from 'expo-router';

export const MIN_ACCOUNT_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const MIN_PHOTO_COUNT = 10;
// The only screen the prompt may appear on (never camera, /vote_now, intro, login or other screens).
export const PROMPT_PATHNAME = '/active_challenges';
// Wait this long after the Quests tab is focused or the app is foregrounded, so launch-time pop-ups
// (update prompt, vote reward, achievements) get a chance to show first.
export const CALM_DELAY_MS = 4000;
const LAST_KNOWN_MAX_AGE_MS = 5 * 60 * 1000;
const CURRENT_POSITION_TIMEOUT_MS = 3000;

const shownKey = (uid) => `location_prompt_shown_v1:${uid}`;
const firstSeenKey = (uid) => `location_first_seen_v1:${uid}`;

let promptInFlight = false;

function parseTimeMs(value) {
  const ms = typeof value === 'number' ? value : Date.parse(value || '');
  return Number.isFinite(ms) ? ms : null;
}

// Account age: the profile's createdAt when known, else when this device first saw the uid.
async function resolveFirstSeenMs(uid, createdAt, now) {
  const createdMs = parseTimeMs(createdAt);
  if (createdMs !== null) return createdMs;
  const stored = await AsyncStorage.getItem(firstSeenKey(uid));
  const storedMs = stored ? parseTimeMs(Number(stored)) : null;
  if (storedMs !== null) return storedMs;
  await AsyncStorage.setItem(firstSeenKey(uid), String(now));
  return now;
}

// Shows the system prompt if everything lines up; returns true only when it was shown.
export async function maybePromptForLocation({
  uid,
  createdAt = null,
  photoCount = 0,
  pathname,
  isCalm = () => true,
  now = Date.now(),
}) {
  if (!uid || promptInFlight) return false;
  promptInFlight = true;
  try {
    if (pathname !== PROMPT_PATHNAME || !isCalm()) return false;
    if (await AsyncStorage.getItem(shownKey(uid))) return false;
    const firstSeenMs = await resolveFirstSeenMs(uid, createdAt, now);
    if (now - firstSeenMs < MIN_ACCOUNT_AGE_MS) return false;
    if (!(Number(photoCount) >= MIN_PHOTO_COUNT)) return false;

    const permission = await Location.getForegroundPermissionsAsync();
    if (permission?.status !== 'undetermined' || permission?.canAskAgain === false) {
      // Already decided at the OS level; iOS would not show the dialog anyway.
      await AsyncStorage.setItem(shownKey(uid), String(now));
      return false;
    }
    if (!isCalm()) return false;
    // Marked before asking so it is never asked twice, even if the app is killed mid-dialog.
    await AsyncStorage.setItem(shownKey(uid), String(now));
    await Location.requestForegroundPermissionsAsync();
    return true;
  } catch (error) {
    console.warn('Location prompt failed', error);
    return false;
  } finally {
    promptInFlight = false;
  }
}

// Used by the Quests tab. `blocked` should be true while any of its own sheets/modals are open.
export function useLocationPrompt({ uid, createdAt, photoCount, blocked = false }) {
  const isFocused = useIsFocused();
  const pathname = usePathname();
  const latest = useRef({});
  latest.current = { uid, createdAt, photoCount, pathname, blocked };
  const ready = Boolean(uid) && isFocused && !blocked && Number(photoCount) >= MIN_PHOTO_COUNT;

  useEffect(() => {
    if (!ready) return undefined;
    let timer = null;
    const fire = () => {
      const current = latest.current;
      void maybePromptForLocation({
        uid: current.uid,
        createdAt: current.createdAt,
        photoCount: current.photoCount,
        pathname: current.pathname,
        isCalm: () => (
          latest.current.pathname === PROMPT_PATHNAME
          && !latest.current.blocked
          && AppState.currentState === 'active'
        ),
      });
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(fire, CALM_DELAY_MS);
    };
    if (AppState.currentState === 'active') schedule();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') schedule();
      else clearTimeout(timer);
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [ready]);
}

function toPhotoLocation(position) {
  const latitude = Number(position?.coords?.latitude);
  const longitude = Number(position?.coords?.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const accuracy = Number(position?.coords?.accuracy);
  return { latitude, longitude, accuracy: Number.isFinite(accuracy) ? accuracy : null };
}

function withTimeout(promise, ms) {
  let timer = null;
  return Promise.race([
    promise,
    new Promise((resolve) => { timer = setTimeout(() => resolve(null), ms); }),
  ]).finally(() => clearTimeout(timer));
}

// Best-effort { latitude, longitude, accuracy } for a photo, or null. Never prompts, never throws,
// and is time-bounded; callers run it in the background (see uploadQueue).
export async function readPhotoLocation() {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    if (permission?.status !== 'granted') return null;
    const lastKnown = await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS });
    const position = lastKnown || await withTimeout(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      CURRENT_POSITION_TIMEOUT_MS
    );
    return toPhotoLocation(position);
  } catch (error) {
    console.warn('Failed to read photo location', error);
    return null;
  }
}
