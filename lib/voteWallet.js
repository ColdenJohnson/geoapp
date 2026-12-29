import AsyncStorage from '@react-native-async-storage/async-storage';

import { fetchVoteWallet, markVoteRewardsSeen } from './api';

// Vote wallet (free + earned votes): cached per uid for instant display, refreshed from GET /votes/wallet.
// The server works out resets and refills; the app only shows them.
// Also hosts the reward pop-up queue (showVoteReward) so non-UI code (upload queue) can trigger it.

const STORAGE_KEY_PREFIX = 'vote_wallet_v1';
// Mirrors the backend's DAILY_PROMPT_VOTES (utils/voteWallet.js): the first submission to a daily prompt.
export const DAILY_PROMPT_VOTES = 5;

let currentUid = null;
let balance = null;
let refillAt = null; // when the next free votes land (this phone's clock), null = unknown or none coming
let freeDay = null; // the server's date of the last daily reset
let seenDay = null; // the freeDay when the Vote tab was last opened
let hydrated = false;
let refreshPromise = null;
let refreshStamp = 0;
let votesInFlight = 0;
let voteStamp = 0; // changes whenever a duel vote starts or is answered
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
  refillAt = null;
  freeDay = null;
  seenDay = null;
  hydrated = false;
  // Account switch: the previous user's pending celebrations must not pop for this one.
  if (switched) resetVoteRewards();
  return AsyncStorage.getItem(storageKey(uid))
    .then((raw) => {
      if (currentUid !== uid || !raw) return;
      const parsed = JSON.parse(raw);
      seenDay = parsed?.seenDay || null;
      if (balance !== null) return; // already fetched
      freeDay = parsed?.freeDay || null;
      // A cached 0 whose refill has passed is out of date: unknown, not "out of votes".
      if (Number.isFinite(parsed?.balance) && !(parsed.balance === 0 && parsed.refillAt <= Date.now())) {
        balance = parsed.balance;
        refillAt = parsed.refillAt || null;
      }
    })
    .catch((error) => console.warn('Failed to hydrate vote wallet', error))
    .finally(() => {
      if (currentUid !== uid) return;
      hydrated = true;
      startSeenDay();
      emitBalance();
    });
}

function persistWallet() {
  if (!currentUid) return;
  const wallet = { balance, refillAt, freeDay, seenDay };
  AsyncStorage.setItem(storageKey(currentUid), JSON.stringify(wallet)).catch(() => {});
}

// A new install starts without the Vote tab dot; from then on each daily reset lights it.
function startSeenDay() {
  if (hydrated && !seenDay) seenDay = freeDay;
}

// Apply a server answer ({ balance, refillInMs, freeDay } from lib/api.js); ignored if it has no balance.
export function applyVoteWallet(wallet) {
  if (!Number.isFinite(wallet?.balance)) return;
  balance = Math.max(0, wallet.balance);
  // Counted from now rather than from a server time, so a phone clock that's wrong doesn't matter.
  refillAt = Number.isFinite(wallet.refillInMs) ? Date.now() + wallet.refillInMs : null;
  freeDay = wallet.freeDay || freeDay;
  startSeenDay();
  persistWallet();
  emitBalance();
}

// Swiping a duel takes one vote off at once (startVote); finishVote settles it with the server's answer.
export function startVote() {
  votesInFlight += 1;
  voteStamp += 1;
  if (balance !== null) setVoteBalance(balance - 1);
}

export function finishVote(result) {
  votesInFlight -= 1;
  voteStamp += 1;
  // With more votes still in flight this balance is already behind; the last answer settles it.
  if (votesInFlight === 0 || result?.error === 'no_votes') applyVoteWallet(result);
  if (result?.success || Number.isFinite(result?.balance)) return;
  // Not counted: give the vote back, then resync with the server.
  if (balance !== null) setVoteBalance(balance + 1);
  if (votesInFlight === 0) refreshVoteWallet();
}

// For wallets fetched in the background: take the stamp before fetching. If a vote was on its way in the
// meantime the answer may not include it, which would bump the number back up; the vote's own answer settles it.
export function getVoteStamp() {
  return voteStamp;
}

export function applyFetchedWallet(wallet, stamp) {
  if (votesInFlight === 0 && stamp === voteStamp) applyVoteWallet(wallet);
}

export function getVoteRefillAt() {
  return refillAt;
}

// True from a daily reset (not an hourly refill) until the Vote tab is opened: the tab's dot.
export function hasNewDailyVotes() {
  return Boolean(freeDay && seenDay && freeDay > seenDay);
}

export function markDailyVotesSeen() {
  if (!hasNewDailyVotes()) return;
  seenDay = freeDay;
  persistWallet();
  emitBalance();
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
  persistWallet();
  emitBalance();
}

export function subscribeVoteWallet(listener) {
  balanceListeners.add(listener);
  return () => balanceListeners.delete(listener);
}

// Fetch the wallet; updates the balance and resolves with the unseen rewards ([] on failure).
export function refreshVoteWallet() {
  if (refreshPromise && refreshStamp === voteStamp) return refreshPromise;
  const uid = currentUid;
  const stamp = voteStamp;
  refreshStamp = stamp;
  const promise = fetchVoteWallet()
    .then((wallet) => {
      if (currentUid !== uid) return [];
      applyFetchedWallet(wallet, stamp);
      return wallet.unseenRewards;
    })
    .catch((error) => {
      console.warn('Failed to refresh vote wallet', error);
      return [];
    })
    .finally(() => {
      if (refreshPromise === promise) refreshPromise = null;
    });
  refreshPromise = promise;
  return promise;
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

export function firstUploadRewardId(pinId) {
  return `first_upload:${pinId}`;
}

// These "+1"s may be shown optimistically before the server's grant (own id) arrives.
function rewardKey(reward) {
  if (reward.source === 'challenge_completed' && reward.challenge_id) return challengeRewardId(reward.challenge_id);
  if (reward.source === 'first_upload' && reward.pin_id) return firstUploadRewardId(reward.pin_id);
  return reward.id;
}

// One photo can earn several votes (a friend's challenge + the first photo in that quest): one pop-up.
function queueUploadReward(queue, reward) {
  const index = reward.pin_id ? queue.findIndex((r) => !r.markSeen && r.pin_id === reward.pin_id) : -1;
  if (index < 0) return [...queue, reward];
  const existing = queue[index];
  const merged = {
    ...existing,
    amount: (Number(existing.amount) || 1) + (Number(reward.amount) || 1),
    friend: existing.friend || reward.friend || null,
    parts: [...(existing.parts || [existing]), reward],
  };
  return queue.map((r, i) => (i === index ? merged : r));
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
  rewardQueue = markSeen
    ? rewardQueue.concat(fresh.map((reward) => ({ ...reward, markSeen })))
    : fresh.reduce(queueUploadReward, rewardQueue);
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
