import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';

import { fetchGlobalDuelPool, isTokenFresh, refreshGlobalDuelToken } from './api';
import { applyFetchedWallet, getVoteStamp } from './voteWallet';

// Persisted pool of vote pairs (with their 7-day tokens), per uid.
// Hydrated once at startup; every read after that is synchronous so the vote tab renders instantly.
// A small separate "stash" is kept for the post-upload vote so it works offline even when the pool is drained.

export const POOL_REFILL_THRESHOLD = 4;
export const POOL_FETCH_COUNT = 8;
export const POOL_MAX_SIZE = 16;
export const STASH_SIZE = 3;
const PREFETCH_AHEAD = 3;
const CONSUMED_MEMORY = 200;
// Tokens live 7 days; refresh ones that would expire within a day.
const REFRESH_WINDOW_MS = 24 * 60 * 60 * 1000;
const STORAGE_KEY_PREFIX = 'global_duel_pool_v2';
// After a refill that added nothing (offline, 5xx, empty DB), don't auto-refill again for a while.
export const REFILL_BACKOFF_MS = 10 * 1000;

let currentUid = null;
let hydratePromise = null;
let pool = [];
let stash = [];
let consumed = [];
let refillPromise = null;
let refillBackoffUntil = 0;
const prefetchedUris = new Set();
const listeners = new Set();

function storageKey(uid) {
  return `${STORAGE_KEY_PREFIX}:${uid}`;
}

function emit() {
  for (const listener of listeners) {
    try {
      listener();
    } catch (error) {
      console.warn('Duel pool listener failed', error);
    }
  }
}

function persist() {
  if (!currentUid) return;
  AsyncStorage.setItem(storageKey(currentUid), JSON.stringify({ pool, stash, consumed })).catch((error) =>
    console.warn('Failed to persist duel pool', error)
  );
}

function isUsable(pair) {
  return (
    Array.isArray(pair?.photos) &&
    pair.photos.length >= 2 &&
    typeof pair.voteToken === 'string' &&
    pair.voteToken.length > 0 &&
    typeof pair.pairKey === 'string' &&
    isTokenFresh(pair.expiresAt)
  );
}

function knownKeys() {
  return new Set([...pool, ...stash].map((p) => p.pairKey).concat(consumed));
}

function pruneExpired() {
  const before = pool.length + stash.length;
  pool = pool.filter(isUsable);
  stash = stash.filter(isUsable);
  return pool.length + stash.length !== before;
}

function markConsumed(pairKey) {
  if (!pairKey) return;
  consumed = consumed.filter((key) => key !== pairKey).concat(pairKey).slice(-CONSUMED_MEMORY);
}

function prefetchUpcoming() {
  const uris = pool
    .slice(0, PREFETCH_AHEAD)
    .flatMap((pair) => pair.photos.slice(0, 2))
    .flatMap((photo) => [photo?.thumb_url, photo?.file_url])
    .filter((uri) => typeof uri === 'string' && uri && !prefetchedUris.has(uri));
  for (const uri of uris) {
    prefetchedUris.add(uri);
    Image.prefetch(uri).catch(() => prefetchedUris.delete(uri));
  }
}

// Load the persisted pool for this uid into memory. Safe to call repeatedly.
export function hydrateGlobalDuelPool(uid) {
  if (!uid) return Promise.resolve();
  if (uid === currentUid && hydratePromise) return hydratePromise;
  currentUid = uid;
  pool = [];
  stash = [];
  consumed = [];
  // A refill still running for the previous account must not block (or write into) this one.
  refillPromise = null;
  refillBackoffUntil = 0;
  hydratePromise = AsyncStorage.getItem(storageKey(uid))
    .then((raw) => {
      if (currentUid !== uid || !raw) return;
      const parsed = JSON.parse(raw);
      pool = Array.isArray(parsed?.pool) ? parsed.pool : [];
      stash = Array.isArray(parsed?.stash) ? parsed.stash : [];
      consumed = Array.isArray(parsed?.consumed) ? parsed.consumed : [];
      if (pruneExpired()) persist();
      prefetchUpcoming();
      emit();
    })
    .catch((error) => console.warn('Failed to hydrate duel pool', error));
  return hydratePromise;
}

export function subscribeGlobalDuelPool(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getCurrentGlobalDuelPair() {
  return pool[0] ?? null;
}

export function getGlobalDuelPoolSize() {
  return pool.length;
}

export function isGlobalDuelPoolRefilling() {
  return Boolean(refillPromise);
}

async function refreshExpiringTokens() {
  const soon = Date.now() + REFRESH_WINDOW_MS;
  const expiring = [...pool, ...stash].filter((pair) => Date.parse(pair.expiresAt) < soon);
  if (!expiring.length) return;
  const results = await Promise.all(
    expiring.map((pair) =>
      refreshGlobalDuelToken(pair.photoIds[0], pair.photoIds[1], pair.voteToken).catch(() => null)
    )
  );
  const refreshed = new Map();
  expiring.forEach((pair, i) => {
    if (results[i]?.voteToken && results[i]?.expiresAt) refreshed.set(pair.pairKey, results[i]);
  });
  const apply = (pair) => {
    const next = refreshed.get(pair.pairKey);
    return next ? { ...pair, voteToken: next.voteToken, expiresAt: next.expiresAt } : pair;
  };
  pool = pool.map(apply);
  stash = stash.map(apply);
  pruneExpired();
}

async function runRefill() {
  const uid = currentUid;
  await refreshExpiringTokens();
  if (currentUid !== uid) return;
  const voteStamp = getVoteStamp();
  const { items, ...wallet } = await fetchGlobalDuelPool(POOL_FETCH_COUNT);
  // The account changed while fetching: these pairs/tokens belong to the previous user.
  if (currentUid !== uid) return;
  applyFetchedWallet(wallet, voteStamp);
  const seen = knownKeys();
  let added = 0;
  for (const pair of items) {
    if (!isUsable(pair) || seen.has(pair.pairKey)) continue;
    seen.add(pair.pairKey);
    added += 1;
    // The visible pool gets priority so the first pair shows ASAP; then the offline stash.
    if (pool.length >= POOL_REFILL_THRESHOLD && stash.length < STASH_SIZE) stash.push(pair);
    else if (pool.length < POOL_MAX_SIZE) pool.push(pair);
  }
  refillBackoffUntil = added ? 0 : Date.now() + REFILL_BACKOFF_MS;
  persist();
  prefetchUpcoming();
  emit();
}

// Background refill when the pool runs low. Never blocks rendering; single-flight.
// Backs off for REFILL_BACKOFF_MS after a refill that added nothing; `force` (manual retry) skips that.
export function ensurePreloadedGlobalDuels({ force = false } = {}) {
  if (refillPromise) return refillPromise;
  if (pruneExpired()) {
    persist();
    emit();
  }
  if (!force && pool.length >= POOL_REFILL_THRESHOLD && stash.length >= STASH_SIZE) {
    prefetchUpcoming();
    return Promise.resolve();
  }
  if (!force && Date.now() < refillBackoffUntil) return Promise.resolve();
  const promise = (currentUid ? hydratePromise || Promise.resolve() : Promise.resolve())
    .then(runRefill)
    .catch((error) => {
      refillBackoffUntil = Date.now() + REFILL_BACKOFF_MS;
      console.warn('Failed to refill duel pool', error);
    })
    .finally(() => {
      if (refillPromise === promise) refillPromise = null;
      emit();
    });
  refillPromise = promise;
  emit();
  return promise;
}

// Drop the head pair (it was voted on) and keep the pool topped up.
export function advanceGlobalDuelQueue() {
  const head = pool.shift();
  markConsumed(head?.pairKey);
  pruneExpired();
  persist();
  prefetchUpcoming();
  emit();
  if (pool.length < POOL_REFILL_THRESHOLD) ensurePreloadedGlobalDuels();
  return pool[0] ?? null;
}

// Put a pair back at the head, e.g. when a vote was rejected for lack of balance.
export function restoreGlobalDuelPair(pair) {
  if (!isUsable(pair) || pool.some((p) => p.pairKey === pair.pairKey)) return;
  consumed = consumed.filter((key) => key !== pair.pairKey);
  pool.unshift(pair);
  persist();
  emit();
}

// Peek a pair for a one-off vote outside the tab (post-upload): pool head first, then the offline stash.
export function peekFallbackDuelPair() {
  return pool.find(isUsable) || stash.find(isUsable) || null;
}

export function isPairConsumed(pairKey) {
  return consumed.includes(pairKey);
}

export function markGlobalDuelPairConsumed(pairKey) {
  markConsumed(pairKey);
  const before = pool.length + stash.length;
  pool = pool.filter((p) => p.pairKey !== pairKey);
  stash = stash.filter((p) => p.pairKey !== pairKey);
  persist();
  if (before !== pool.length + stash.length) emit();
  if (pool.length < POOL_REFILL_THRESHOLD || stash.length < STASH_SIZE) ensurePreloadedGlobalDuels();
}

export function clearGlobalDuelQueue() {
  pool = [];
  stash = [];
  consumed = [];
  prefetchedUris.clear();
  if (currentUid) AsyncStorage.removeItem(storageKey(currentUid)).catch(() => {});
  emit();
}
