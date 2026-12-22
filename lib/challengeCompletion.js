import { getFeedState, removePendingChallenge } from '@/lib/feedStore';
import { clearCachedChallengeBanner } from '@/lib/questCache';
import { challengeRewardId, holdRewardPopups, showVoteReward } from '@/lib/voteWallet';

// Callers open /vote_now right after enqueueing; hold the rewards until that screen takes its own hold,
// so nothing pops (or buzzes) over the camera first. Released on its own if /vote_now never opens.
const POST_ENQUEUE_HOLD_MS = 1000;

/**
 * Optimistic challenge completion for a photo just queued to `pinId`: the server completes every
 * pending challenge on that pin once the upload lands, so drop them from the feed strip and the
 * Quests cache now and queue their "+1 vote" (de-duplicated against the server's rewards by
 * challenge id). Returns the completed challenge ids. A permanently failed upload leaves this as
 * is; the next refresh restores server truth.
 */
export async function completeChallengesLocally({ uid, pinId }) {
  const pin = String(pinId);
  const challenges = new Map();
  for (const ch of getFeedState().pendingChallenges) {
    if (!ch?.id || String(ch.pin_id) !== pin) continue;
    challenges.set(String(ch.id), { sender: ch.sender || null, prompt: ch.prompt || null });
    removePendingChallenge(ch.id);
  }
  const banner = await clearCachedChallengeBanner(uid, pin);
  if (banner?.challengeId && !challenges.has(banner.challengeId)) {
    challenges.set(banner.challengeId, {
      sender: banner.senderUid ? { uid: banner.senderUid, handle: banner.senderHandle } : null,
      prompt: null,
    });
  }
  if (!challenges.size) return [];

  const release = holdRewardPopups();
  globalThis.setTimeout(release, POST_ENQUEUE_HOLD_MS);
  showVoteReward([...challenges].map(([challengeId, { sender, prompt }]) => ({
    id: challengeRewardId(challengeId),
    source: 'challenge_completed',
    amount: 1,
    friend: sender,
    pin_id: pin,
    challenge_id: challengeId,
    prompt,
  })));
  return [...challenges.keys()];
}
