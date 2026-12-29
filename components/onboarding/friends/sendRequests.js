import { requestFriends } from '@/lib/onboarding/api';

const PER_BATCH = 50; // the server's limit
const RETRY_MS = 1000;

async function sendOnce(uids) {
  const batches = [];
  for (let i = 0; i < uids.length; i += PER_BATCH) batches.push(uids.slice(i, i + PER_BATCH));
  const results = await Promise.all(batches.map((batch) => requestFriends(batch)));
  return results.flatMap((result) => (result.ok ? result.data?.results || [] : []))
    .filter(({ status }) => status === 'pending' || status === 'accepted')
    .map(({ uid }) => uid);
}

// Resolves the uids the server accepted. If that is nobody, it tries once more (SPEC 1.2).
export async function sendRequests(uids) {
  if (!uids.length) return [];
  const added = await sendOnce(uids);
  if (added.length) return added;
  await new Promise((resolve) => { globalThis.setTimeout(resolve, RETRY_MS); });
  return sendOnce(uids);
}
