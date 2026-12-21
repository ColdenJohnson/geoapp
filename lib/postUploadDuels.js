import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';

import { fetchPostUploadDuels, isTokenFresh } from './api';
import {
  isPairConsumed,
  markGlobalDuelPairConsumed,
  peekFallbackDuelPair,
} from './globalDuelQueue';

// Pairs prefetched for a specific quest, used by /vote_now right after an upload.
// In memory only: the prefetch happens moments before the upload, and the persisted generic
// pool/stash covers the offline and cold cases.

// Plus a small persisted (per uid) stash of pin-less `post_upload`-kind pairs, so the vote after
// creating a new quest (no pinId yet) or a fast join (prefetch not back yet) is still the free
// post-upload vote rather than a wallet-spending global one.
export const POST_UPLOAD_STASH_SIZE = 3;
const STASH_BACKOFF_MS = 10 * 1000;
const STASH_KEY_PREFIX = 'post_upload_stash_v1';

const pairsByPin = new Map();
const inflight = new Map();
let currentUid = null;
let stash = [];
let stashHydrate = null;
let stashRefill = null;
let stashBackoffUntil = 0;

function prefetchImages(pair) {
  for (const photo of pair?.photos || []) {
    const uri = photo?.thumb_url || photo?.file_url;
    if (uri) Image.prefetch(uri).catch(() => {});
    if (photo?.file_url && photo.file_url !== uri) Image.prefetch(photo.file_url).catch(() => {});
  }
}

function isUsable(pair) {
  return Boolean(pair?.voteToken && pair?.pairKey && pair.photos?.length >= 2 && isTokenFresh(pair.expiresAt))
    && !isPairConsumed(pair.pairKey);
}

function persistStash() {
  if (!currentUid) return;
  AsyncStorage.setItem(`${STASH_KEY_PREFIX}:${currentUid}`, JSON.stringify(stash)).catch(() => {});
}

// Switch to `uid`: drops the previous account's pairs and loads this one's persisted stash.
export function hydratePostUploadStash(uid) {
  if (!uid) return Promise.resolve();
  if (uid === currentUid && stashHydrate) return stashHydrate;
  currentUid = uid;
  pairsByPin.clear();
  inflight.clear();
  stash = [];
  stashRefill = null;
  stashBackoffUntil = 0;
  stashHydrate = AsyncStorage.getItem(`${STASH_KEY_PREFIX}:${uid}`)
    .then((raw) => {
      if (currentUid !== uid || !raw) return;
      const parsed = JSON.parse(raw);
      stash = (Array.isArray(parsed) ? parsed : []).filter(isUsable);
      if (stash[0]) prefetchImages(stash[0]);
    })
    .catch((error) => console.warn('Failed to hydrate post-upload stash', error));
  return stashHydrate;
}

// Top the stash up to POST_UPLOAD_STASH_SIZE with pin-less pairs. Single-flight, backs off after
// an empty/failed fetch.
export function ensurePostUploadStash() {
  const uid = currentUid;
  if (!uid) return Promise.resolve();
  if (stashRefill) return stashRefill;
  stash = stash.filter(isUsable);
  if (stash.length >= POST_UPLOAD_STASH_SIZE || Date.now() < stashBackoffUntil) return Promise.resolve();
  const promise = (stashHydrate || Promise.resolve())
    .then(() => fetchPostUploadDuels(null, POST_UPLOAD_STASH_SIZE))
    .then(({ items }) => {
      if (currentUid !== uid) return;
      const known = new Set(stash.map((p) => p.pairKey));
      const added = items.filter((p) => isUsable(p) && !known.has(p.pairKey));
      stash = stash.concat(added).slice(0, POST_UPLOAD_STASH_SIZE);
      stashBackoffUntil = added.length ? 0 : Date.now() + STASH_BACKOFF_MS;
      persistStash();
      if (stash[0]) prefetchImages(stash[0]);
    })
    .finally(() => {
      if (stashRefill === promise) stashRefill = null;
    });
  stashRefill = promise;
  return promise;
}

// Called when the user selects a quest on the camera screen.
export function prefetchPostUploadDuels(pinId) {
  const key = pinId ? String(pinId) : null;
  if (!key) return Promise.resolve();
  if (inflight.has(key)) return inflight.get(key);
  const uid = currentUid;
  const promise = fetchPostUploadDuels(key, 3)
    .then(({ items }) => {
      if (currentUid !== uid) return;
      const existing = new Set((pairsByPin.get(key) || []).map((p) => p.pairKey));
      const added = items.filter((p) => !existing.has(p.pairKey) && !isPairConsumed(p.pairKey));
      pairsByPin.set(key, (pairsByPin.get(key) || []).concat(added));
      if (added[0]) prefetchImages(added[0]);
    })
    .finally(() => {
      if (inflight.get(key) === promise) inflight.delete(key);
    });
  inflight.set(key, promise);
  return promise;
}

// Synchronous: the pin's prefetched pair if any, else a pin-less post-upload pair from the stash,
// else a generic pool/stash pair (kind 'global': spends a wallet vote), else null.
export function peekPostUploadPair(pinId) {
  const pinPairs = (pairsByPin.get(pinId ? String(pinId) : '') || []).filter(
    (p) => !isPairConsumed(p.pairKey)
  );
  return pinPairs[0] || stash.find(isUsable) || peekFallbackDuelPair();
}

export function consumePostUploadPair(pair) {
  if (!pair?.pairKey) return;
  for (const [key, pairs] of pairsByPin) {
    pairsByPin.set(key, pairs.filter((p) => p.pairKey !== pair.pairKey));
  }
  markGlobalDuelPairConsumed(pair.pairKey);
  if (stash.some((p) => p.pairKey === pair.pairKey)) {
    stash = stash.filter((p) => p.pairKey !== pair.pairKey);
    persistStash();
  }
  ensurePostUploadStash().catch(() => {});
}

export function clearPostUploadDuels() {
  pairsByPin.clear();
}
