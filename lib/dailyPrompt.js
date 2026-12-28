// lib/dailyPrompt.js
// Shared state of the daily quest (GET /daily-prompt/state): the Daily tab renders it, and the "new daily"
// dots and the "your daily quest was featured" pop-up are driven by it.
//   Daily segment dot: there is a daily you haven't submitted to.
//   Quests tab dot:    the same, but gone once you've opened Daily for that quest (remembered on the device).
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePathname } from 'expo-router';

import { fetchDailyPromptState, markDailyFeaturedSeen } from '@/lib/api';
import { subscribeUploadQueue } from '@/lib/uploadQueue';
import { showVoteReward } from '@/lib/voteWallet';

const NAVIGATION_THROTTLE_MS = 5 * 60 * 1000; // picks up the 9am drop while the app stays open
const EMPTY = { today: null, yesterday: null, twoDaysAgo: null };
const openedKey = (uid) => `daily_opened_v1:${uid}`;

let currentUid = null;
let state = null; // null = never loaded
let openedId; // challengeId last opened in Daily; undefined until read from storage
let lastFetchAt = 0;
let fetchSeq = 0;
const listeners = new Set();

const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function hydrateDailyPrompt(uid) {
  if (!uid || uid === currentUid) return;
  currentUid = uid;
  state = null;
  openedId = undefined;
  lastFetchAt = 0;
  emit();
  AsyncStorage.getItem(openedKey(uid))
    .catch(() => null)
    .then((value) => {
      if (currentUid !== uid || openedId !== undefined) return;
      openedId = value;
      emit();
    });
}

// A failed fetch keeps what we have, so being offline neither clears the dots nor empties the Daily tab.
export async function refreshDailyPrompt() {
  const seq = ++fetchSeq;
  lastFetchAt = Date.now();
  const result = await fetchDailyPromptState();
  if (seq !== fetchSeq) return; // a newer request (e.g. right after submitting) wins
  if (result) state = result;
  else if (!state) state = EMPTY;
  emit();
  if (result?.featured) {
    showVoteReward(
      { id: `daily_featured:${result.featured.challengeId}`, source: 'daily_featured', prompt: result.featured.prompt, onSeen: markDailyFeaturedSeen },
      { markSeen: true },
    );
  }
}

export function markDailyOpened(challengeId) {
  if (!challengeId || challengeId === openedId) return;
  openedId = challengeId;
  if (currentUid) AsyncStorage.setItem(openedKey(currentUid), challengeId).catch(() => {});
  emit();
}

const hasUnsubmittedDaily = () => Boolean(state?.today && !state.today.viewerHasSubmitted);
const hasUnopenedDaily = () => hasUnsubmittedDaily() && openedId !== undefined && openedId !== state.today.challengeId;

export const useDailyPromptState = () => useSyncExternalStore(subscribe, () => state);
export const useDailySegmentDot = () => useSyncExternalStore(subscribe, hasUnsubmittedDaily);
export const useQuestsTabDot = () => useSyncExternalStore(subscribe, hasUnopenedDaily);

// Mount once in the always-mounted tab shell: loads on start and foreground, now and then while navigating,
// and whenever a queued daily photo or vote finishes (they go through the upload queue).
export function useDailyPromptSync(uid) {
  const pathname = usePathname();
  useEffect(() => {
    hydrateDailyPrompt(uid);
    if (uid && Date.now() - lastFetchAt > NAVIGATION_THROTTLE_MS) refreshDailyPrompt();
  }, [pathname, uid]);
  useEffect(() => {
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') refreshDailyPrompt();
    });
    let pendingDaily = null;
    const unsubscribeQueue = subscribeUploadQueue((items) => {
      const count = items.filter((i) => i.type === 'daily_submit' || i.type === 'daily_vote').length;
      if (pendingDaily !== null && count < pendingDaily) refreshDailyPrompt();
      pendingDaily = count;
    });
    return () => {
      appState.remove();
      unsubscribeQueue();
    };
  }, []);
}

// Test helper.
export function __resetDailyPromptForTests() {
  currentUid = null;
  state = null;
  openedId = undefined;
  lastFetchAt = 0;
}
