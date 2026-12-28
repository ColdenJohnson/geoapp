import axios from 'axios';
import auth from '@react-native-firebase/auth';
import Constants from 'expo-constants';
import { isBannedResponse, setBanned } from '@/lib/banned';

// Resolve base URL with env first, then app.json extra, then a safe default
export const PUBLIC_BASE_URL =
  process.env.EXPO_PUBLIC_BASE_URL || // Because of dotenv in app.config.js this will most likely be defined
  (Constants?.expoConfig?.extra &&
    (Constants.expoConfig.extra.EXPO_PUBLIC_BASE_URL || Constants.expoConfig.extra.apiBaseUrl)) ||
  'https://geode-backend-834952308922.us-central1.run.app';

// Host for links people see and open (share links, QR codes, universal links). Separate from the
// API host so the website can move off the backend later without touching app builds.
// Falls back to the API host, which serves the same link routes (e.g. a local dev backend).
export const PUBLIC_WEB_URL = process.env.EXPO_PUBLIC_WEB_URL || PUBLIC_BASE_URL;

/**
 * Fetch a fresh ID token for the currently signed-in Firebase user.
 * Firebase rotates tokens, so we await getIdToken() per request to ensure headers stay valid.
 */
// Sent on every request so the backend can tell app builds apart, e.g. to keep old builds working
// for a while after a backend change (geoapp_backend/docs/BACKEND_RELEASES.md).
const APP_VERSION_HEADER = { 'X-App-Version': Constants?.expoConfig?.version || 'unknown' };

// The phone's timezone name (e.g. "Europe/London"): free votes reset at the user's local midnight.
function clientHeaders() {
  return { ...APP_VERSION_HEADER, 'X-Timezone': Intl.DateTimeFormat().resolvedOptions().timeZone || '' };
}

axios.interceptors?.response.use(undefined, (error) => {
  if (isBannedResponse(error)) setBanned(true);
  return Promise.reject(error);
});

export async function getAuthHeader() {
  const user = auth().currentUser;
  if (user) {
    const token = await user.getIdToken();
    return { ...clientHeaders(), Authorization: `Bearer ${token}` };
  }
  return clientHeaders();
}

/**
 * Merge Authorization headers with any caller-provided config without clobbering other header values.
 */
function mergeConfig(headers, config = {}) {
  if (!config.headers) {
    return { ...config, headers };
  }
  return { ...config, headers: { ...config.headers, ...headers } };
}

export async function apiGet(path, config) {
  const headers = await getAuthHeader();
  return axios.get(`${PUBLIC_BASE_URL}${path}`, mergeConfig(headers, config));
}

export async function apiPost(path, data, config) {
  const headers = await getAuthHeader();
  return axios.post(`${PUBLIC_BASE_URL}${path}`, data, mergeConfig(headers, config));
}

export async function apiPatch(path, data, config) {
  const headers = await getAuthHeader();
  return axios.patch(`${PUBLIC_BASE_URL}${path}`, data, mergeConfig(headers, config));
}

export async function apiDelete(path, config) {
  const headers = await getAuthHeader();
  return axios.delete(`${PUBLIC_BASE_URL}${path}`, mergeConfig(headers, config));
}
