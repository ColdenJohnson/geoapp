import { Image } from 'expo-image';

import { fetchDailyPromptState, fetchDailyPromptVoteOptions } from '@/lib/api';

// Daily-prompt vote options, fetched once per challenge and photos pre-downloaded, so the vote
// screen opens instantly. The backend gives each voter a fixed set, so a cached set stays valid
// until the vote is acknowledged (cleared by the upload queue on the 200). Memory only: one fetch
// per app session is enough.
const pendingByChallenge = new Map(); // challengeId -> Promise<vote-options response>
const resolvedByChallenge = new Map(); // challengeId -> response, for a synchronous first render

export function loadDailyVoteOptions(challengeId) {
  const key = String(challengeId);
  if (!pendingByChallenge.has(key)) {
    const pending = fetchDailyPromptVoteOptions(key).then((result) => {
      const options = Array.isArray(result?.options) ? result.options : [];
      if (!options.length) {
        // Failed, already voted, or nothing to vote on: don't keep it, let the next open refetch.
        pendingByChallenge.delete(key);
        return result;
      }
      resolvedByChallenge.set(key, result);
      for (const option of options) {
        for (const url of [option.file_url, option.avatar_url]) {
          if (typeof url === 'string' && url) Image.prefetch(url).catch(() => {});
        }
      }
      return result;
    });
    pendingByChallenge.set(key, pending);
  }
  return pendingByChallenge.get(key);
}

// Cached response if already loaded, else null.
export function peekDailyVoteOptions(challengeId) {
  return resolvedByChallenge.get(String(challengeId)) || null;
}

// Called on app open: warm the cache for yesterday's prompt if the viewer still has to vote.
export async function prefetchDailyVoteOptions() {
  const { yesterday } = (await fetchDailyPromptState()) || {};
  if (yesterday?.challengeId && !yesterday.viewerHasVoted) {
    await loadDailyVoteOptions(yesterday.challengeId);
  }
}

// No argument clears everything (e.g. account switch).
export function clearDailyVoteOptions(challengeId) {
  if (challengeId == null) {
    pendingByChallenge.clear();
    resolvedByChallenge.clear();
    return;
  }
  pendingByChallenge.delete(String(challengeId));
  resolvedByChallenge.delete(String(challengeId));
}
