import AsyncStorage from '@react-native-async-storage/async-storage';

import { fetchVoteWallet, markVoteRewardsSeen } from './api';

// Earned-vote wallet: balance cached per uid for instant display, refreshed from GET /votes/wallet.
// Also hosts the reward pop-up queue (showVoteReward) so non-UI code (upload queue) can trigger it.

const STORAGE_KEY_PREFIX = 'vote_wallet_v1';
// Mirrors the backend's DAILY_PROMPT_VOTES (utils/voteWallet.js): the first submission to a daily prompt.
export const DAILY_PROMPT_VOTES = 5;

let currentUid = null;
let balance = null;
let refreshPromise = null;
const balanceListeners = new Set();

function storageKey(uid) {
  return `${STORAGE_KEY_PREFIX}:${uid}`;
}

function emitBalance() {
  for (const listener of balanceListeners) listener();
}

export function hydrateVoteWallet(uid) {
  if (!uid || uid === currentUid) return Promise.resolve();
  const switched = currentUid !== null;
  currentUid = uid;
  balance = null;
  // Account switch: the previous user's pending celebrations must not pop for this one.
  if (switched) resetVoteRewards();
  return AsyncStorage.getItem(storageKey(uid))
    .then((raw) => {
      if (currentUid !== uid || !raw || balance !== null) return;
      const parsed = JSON.parse(raw);
      if (Number.isFinite(parsed?.balance)) {
        balance = parsed.balance;
        emitBalance();
      }
    })
    .catch((error) => console.warn('Failed to hydrate vote wallet', error));
}

// null = unknown (never fetched); callers must not show "0" for null.
export function getVoteBalance() {
  return balance;
}

export function setVoteBalance(value) {
  if (!Number.isFinite(value)) return;
  const next = Math.max(0, value);
  if (next === balance) return;
  balance = next;
  if (currentUid) {
    AsyncStorage.setItem(storageKey(currentUid), JSON.stringify({ balance: next })).catch(() => {});
  }
  emitBalance();
}

export function subscribeVoteWallet(listener) {
  balanceListeners.add(listener);
  return () => balanceListeners.delete(listener);
}

// Fetch the wallet; updates the balance and resolves with the unseen rewards ([] on failure).
export function refreshVoteWallet() {
  if (refreshPromise) return refreshPromise;
  const uid = currentUid;
  refreshPromise = fetchVoteWallet()
    .then((wallet) => {
      if (currentUid !== uid) return [];
      setVoteBalance(wallet.balance);
      return wallet.unseenRewards;
    })
    .catch((error) => {
      console.warn('Failed to refresh vote wallet', error);
      return [];
    })
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

// ---- Reward pop-up queue ----
let rewardQueue = [];
const handledRewardIds = new Set();
const rewardListeners = new Set();
let holdCount = 0; // holds "+N vote" pop-ups only (an achievement celebration is up)
let popupHoldCount = 0; // holds every reward pop-up, achievements included (/vote_now is open)

function emitRewards() {
  for (const listener of rewardListeners) listener();
}

function resetVoteRewards() {
  rewardQueue = [];
  handledRewardIds.clear();
  emitRewards();
}

export function challengeRewardId(challengeId) {
  return `challenge_completed:${challengeId}`;
}

// A completed challenge's "+1" may be shown optimistically before the server's grant (own id) arrives.
function rewardKey(reward) {
  return reward.source === 'challenge_completed' && reward.challenge_id
    ? challengeRewardId(reward.challenge_id)
    : reward.id;
}

/**
 * Queue "+N vote" celebrations. `markSeen` posts them to /votes/rewards/seen once shown
 * (wallet unseen rewards); upload-result rewards are already seen server-side, so their amount
 * is added to the local balance instead.
 */
export function showVoteReward(rewards, { markSeen = false } = {}) {
  const fresh = (Array.isArray(rewards) ? rewards : [rewards]).filter((reward) => {
    if (!reward) return false;
    const key = rewardKey(reward);
    if (key && handledRewardIds.has(key)) return false;
    if (key) handledRewardIds.add(key);
    return true;
  });
  if (!fresh.length) return;
  if (!markSeen && Number.isFinite(balance)) {
    setVoteBalance(balance + fresh.reduce((sum, r) => sum + (Number(r.amount) || 1), 0));
  }
  rewardQueue = rewardQueue.concat(fresh.map((reward) => ({ ...reward, markSeen })));
  emitRewards();
}

// The reward currently on screen, or null while held (e.g. during the post-upload vote modal).
export function getActiveVoteReward() {
  return holdCount > 0 || popupHoldCount > 0 ? null : rewardQueue[0] ?? null;
}

export function dismissActiveVoteReward() {
  const [reward, ...rest] = rewardQueue;
  rewardQueue = rest;
  if (reward?.onSeen) reward.onSeen(); // not a vote grant (e.g. daily_featured): it has its own "seen" call
  else if (reward?.markSeen && reward.id) markVoteRewardsSeen([reward.id]);
  emitRewards();
}

export function holdVoteRewards() {
  holdCount += 1;
  emitRewards();
  return () => {
    holdCount = Math.max(0, holdCount - 1);
    emitRewards();
  };
}

// Holds achievement celebrations too (see AchievementCelebrationModal), not just "+N vote".
export function holdRewardPopups() {
  popupHoldCount += 1;
  emitRewards();
  return () => {
    popupHoldCount = Math.max(0, popupHoldCount - 1);
    emitRewards();
  };
}

export function areRewardPopupsHeld() {
  return popupHoldCount > 0;
}

export function subscribeVoteRewards(listener) {
  rewardListeners.add(listener);
  return () => rewardListeners.delete(listener);
}
