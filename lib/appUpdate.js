import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import DeviceInfo from 'react-native-device-info';

// Soft "update available" check. The live App Store version comes from Apple's iTunes Lookup API
// (not our backend, so old clients/backends never matter). iOS has no in-app update API, so the
// prompt deep-links to the App Store app via itms-apps://.
// Lookup caveat: Apple's CDN can lag a few hours (up to ~a day) after a release goes live.

const BUNDLE_ID = 'com.coldenjohnson.geode';
const APP_STORE_ID = '6753264647';
export const APP_STORE_URL = `itms-apps://apps.apple.com/app/id${APP_STORE_ID}`;
const LOOKUP_URL = `https://itunes.apple.com/lookup?bundleId=${BUNDLE_ID}`;
const STORAGE_KEY = 'app_update_prompt_v1'; // { version, dismissedAt }
const FETCH_TIMEOUT_MS = 8000;
export const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
const FORCE_PROMPT = process.env.EXPO_PUBLIC_FORCE_UPDATE_PROMPT === 'true';

// Numeric semver compare: 1 if a > b, -1 if a < b, 0 if equal ("1.10.0" > "1.9.2").
export function compareVersions(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff) return diff > 0 ? 1 : -1;
  }
  return 0;
}

// Prompt only when the store is ahead (TestFlight/dev builds are usually ahead of it), unless
// this exact store version was dismissed less than SNOOZE_MS ago.
export function shouldPrompt({ installedVersion, storeVersion, dismissal, now }) {
  if (!installedVersion || !storeVersion) return false;
  if (compareVersions(storeVersion, installedVersion) <= 0) return false;
  const snoozed = dismissal?.version === storeVersion && now - dismissal.dismissedAt < SNOOZE_MS;
  return !snoozed;
}

// Resolves with the live store version string, or null on any failure.
export async function fetchStoreVersion() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    // The lookup is served with max-age=86400; the timestamp param busts intermediate caches.
    const response = await fetch(`${LOOKUP_URL}&_=${Date.now()}`, {
      signal: controller.signal,
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!response.ok) return null;
    const json = await response.json();
    return json?.results?.[0]?.version || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function readDismissal() {
  try {
    return JSON.parse(await AsyncStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

// Resolves with the store version to prompt for, or null.
export async function checkForUpdate(now = Date.now()) {
  if (FORCE_PROMPT) return '99.0.0';
  if (Platform.OS !== 'ios') return null;
  const storeVersion = await fetchStoreVersion();
  if (!storeVersion) return null;
  const dismissal = await readDismissal();
  const installedVersion = DeviceInfo.getVersion();
  return shouldPrompt({ installedVersion, storeVersion, dismissal, now }) ? storeVersion : null;
}

export function dismissUpdatePrompt(version, now = Date.now()) {
  return AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ version, dismissedAt: now })).catch(() => {});
}
