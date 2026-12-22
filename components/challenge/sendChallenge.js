// Challenge sends are optimistic: the picker shows the check at once and calls this in the background.
// Network-level failures retry a few times; an answer from the server (even an error) is final.
// `already_sent` counts as success. Resolves { ok, alreadySent }; on !ok the markers are rolled back and a
// global toast is shown (it outlives the sheet, which may have closed by then).
import { sendQuestChallenge } from '@/lib/api';
import { showGlobalToast } from '@/lib/globalToast';
import { resolvePinId } from '@/lib/optimisticPins';
import { markChallengeSent, unmarkChallengeSent } from '@/lib/pinChallengeCache';

const RETRY_DELAYS_MS = [1500, 4000];
/* global setTimeout */
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function sendChallengeInBackground(pinId, friend, { onRollback } = {}) {
  // Marked up front under whatever id we have; a placeholder id's markers migrate when the quest lands.
  const marked = markChallengeSent(resolvePinId(pinId), friend.uid);
  let result = await sendQuestChallenge(pinId, friend.uid);
  for (let i = 0; i < RETRY_DELAYS_MS.length && result?.success === false && result.network; i += 1) {
    await wait(RETRY_DELAYS_MS[i]);
    result = await sendQuestChallenge(pinId, friend.uid);
  }
  const alreadySent = result?.code === 'already_sent';
  const ok = result?.success !== false || alreadySent;
  if (!ok) {
    onRollback?.();
    showGlobalToast("Couldn't send challenge. Try again.");
    await marked; // don't let the rollback read before the marker write lands
    await unmarkChallengeSent(resolvePinId(pinId), friend.uid);
  }
  return { ok, alreadySent };
}
