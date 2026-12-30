// Emojis you unlock by inviting friends and by earning achievements (GET /reactions/unlocks). The last answer is kept
// on the device, so the picker is right at once and offline. A server without it: nothing to unlock, 9 free emojis.
// "News" (a new emoji, or a friend who joined, not looked at yet) lights the dot on the way to the friends hub, which
// shows it. The first answer on a device is no news: what someone already had is not announced.
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePathname } from 'expo-router';

import { fetchReactionUnlocks } from '@/lib/api';

const TTL_MS = 5 * 60 * 1000;
const cacheKey = (uid) => `reaction_unlocks_v1:${uid}`;
const NO_NEWS = Object.freeze({ emojis: [], joined: 0 });
const EMPTY = Object.freeze({ unlocks: null, seen: null, news: NO_NEWS });

let uid = null;
let state = EMPTY; // { unlocks: { items, invitesJoined } | null, seen: { emojis, joined } | null, news }
let hydrated = Promise.resolve();
let request = null;
let lastFetchAt = 0;
const listeners = new Set();
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function setState(patch) {
  const next = { ...state, ...patch };
  const { unlocks, seen } = next;
  const emojis = unlocks && seen ? unlocks.items.filter((i) => i.unlocked && !seen.emojis.includes(i.emoji)).map((i) => i.emoji) : [];
  const joined = unlocks && seen ? Math.max(0, unlocks.invitesJoined - seen.joined) : 0;
  state = { ...next, news: emojis.length || joined ? { emojis, joined } : NO_NEWS };
  listeners.forEach((listener) => listener());
}

function persist() {
  AsyncStorage.setItem(cacheKey(uid), JSON.stringify({ unlocks: state.unlocks, seen: state.seen })).catch(() => {});
}

function parseUnlocks(data) {
  if (!data) return null;
  const items = (Array.isArray(data?.items) ? data.items : [])
    .filter((item) => item && typeof item.emoji === 'string' && item.emoji);
  return { items, invitesJoined: Number(data?.invites_joined) || 0 };
}

// An invited friend who deletes their account takes the count down again, and an emoji with it. Forget those, so that
// the next friend is news again. (Achievements stay; one just celebrated can still be locked here.)
function stillSeen(seen, unlocks) {
  const lost = unlocks.items.filter((i) => i.kind === 'invite' && !i.unlocked).map((i) => i.emoji);
  return { emojis: seen.emojis.filter((emoji) => !lost.includes(emoji)), joined: Math.min(seen.joined, unlocks.invitesJoined) };
}

const lookedAt = (unlocks) => ({ emojis: unlocks.items.filter((i) => i.unlocked).map((i) => i.emoji), joined: unlocks.invitesJoined });

export function hydrateReactionUnlocks(nextUid) {
  if ((nextUid || null) === uid) return hydrated;
  uid = nextUid || null;
  request = null;
  lastFetchAt = 0;
  setState(EMPTY);
  if (!uid) return hydrated;
  const forUid = uid;
  hydrated = AsyncStorage.getItem(cacheKey(forUid))
    .then((raw) => {
      const saved = raw ? JSON.parse(raw) : null;
      if (uid === forUid && saved) setState({ unlocks: saved.unlocks || null, seen: saved.seen || null });
    })
    .catch(() => {});
  return hydrated;
}

// Never throws; a failure keeps what we have.
export function refreshReactionUnlocks({ force = false } = {}) {
  if (!uid || (!force && Date.now() - lastFetchAt < TTL_MS)) return Promise.resolve();
  if (request) return request;
  const forUid = uid;
  lastFetchAt = Date.now();
  const running = (async () => {
    await hydrated; // what was seen before decides what is news
    let unlocks;
    try {
      unlocks = parseUnlocks(await fetchReactionUnlocks());
    } catch {
      lastFetchAt = 0;
      return;
    }
    if (uid !== forUid) return;
    const { seen } = state;
    if (unlocks) setState({ unlocks, seen: seen ? stillSeen(seen, unlocks) : lookedAt(unlocks) });
    else setState({ unlocks });
    persist();
  })().finally(() => { if (request === running) request = null; });
  request = running;
  return running;
}

// The friends hub showed the news.
export function markUnlocksSeen() {
  if (state.news === NO_NEWS) return;
  setState({ seen: lookedAt(state.unlocks) });
  persist();
}

// The celebration said it already, so it's no news later. The server is asked again soon for the picker.
export function markEmojiAnnounced(emoji) {
  lastFetchAt = 0;
  if (!emoji || !state.seen || state.seen.emojis.includes(emoji)) return;
  setState({ seen: { ...state.seen, emojis: [...state.seen.emojis, emoji] } });
  persist();
}

export const useReactionUnlocks = () => useSyncExternalStore(subscribe, () => state.unlocks);
export const useUnlockNews = () => useSyncExternalStore(subscribe, () => state.news);
export const useHasUnlockNews = () => useSyncExternalStore(subscribe, () => state.news !== NO_NEWS);

// Mount once in the always-mounted tab shell: loads on start and foreground, and now and then while navigating.
export function useReactionUnlocksSync(currentUid) {
  const pathname = usePathname();
  useEffect(() => {
    hydrateReactionUnlocks(currentUid);
    refreshReactionUnlocks();
  }, [pathname, currentUid]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => { if (next === 'active') refreshReactionUnlocks(); });
    return () => subscription.remove();
  }, []);
}

const plural = (n) => `${n} friend${n === 1 ? '' : 's'}`;

// How to get it: { title: 'Invite 3 friends', progress: '1 of 3 joined' }. `how` is the achievement's description.
export function unlockHint({ kind, label, threshold, progress }, how) {
  const done = Math.min(Number(progress) || 0, threshold);
  if (kind === 'invite') return { title: `Invite ${plural(threshold)}`, detail: `${done} of ${threshold} joined` };
  return { title: `Earn ${label}`, detail: [how, `${done}/${threshold}`].filter(Boolean).join(' · ') };
}
