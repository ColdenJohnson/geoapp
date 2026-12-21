import { Image } from 'expo-image';

import { fetchPostUploadDuels } from './api';
import {
  isPairConsumed,
  markGlobalDuelPairConsumed,
  peekFallbackDuelPair,
} from './globalDuelQueue';

// Pairs prefetched for a specific quest, used by /vote_now right after an upload.
// In memory only: the prefetch happens moments before the upload, and the persisted generic
// pool/stash covers the offline and cold cases.

const pairsByPin = new Map();
const inflight = new Map();

function prefetchImages(pair) {
  for (const photo of pair?.photos || []) {
    const uri = photo?.thumb_url || photo?.file_url;
    if (uri) Image.prefetch(uri).catch(() => {});
    if (photo?.file_url && photo.file_url !== uri) Image.prefetch(photo.file_url).catch(() => {});
  }
}

// Called when the user selects a quest on the camera screen.
export function prefetchPostUploadDuels(pinId) {
  const key = pinId ? String(pinId) : null;
  if (!key) return Promise.resolve();
  if (inflight.has(key)) return inflight.get(key);
  const promise = fetchPostUploadDuels(key, 3)
    .then(({ items }) => {
      const existing = new Set((pairsByPin.get(key) || []).map((p) => p.pairKey));
      const added = items.filter((p) => !existing.has(p.pairKey) && !isPairConsumed(p.pairKey));
      pairsByPin.set(key, (pairsByPin.get(key) || []).concat(added));
      if (added[0]) prefetchImages(added[0]);
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}

// Synchronous: the pin's prefetched pair if any, else a generic pool/stash pair, else null.
export function peekPostUploadPair(pinId) {
  const pinPairs = (pairsByPin.get(pinId ? String(pinId) : '') || []).filter(
    (p) => !isPairConsumed(p.pairKey)
  );
  return pinPairs[0] || peekFallbackDuelPair();
}

export function consumePostUploadPair(pair) {
  if (!pair?.pairKey) return;
  for (const [key, pairs] of pairsByPin) {
    pairsByPin.set(key, pairs.filter((p) => p.pairKey !== pair.pairKey));
  }
  markGlobalDuelPairConsumed(pair.pairKey);
}

export function clearPostUploadDuels() {
  pairsByPin.clear();
}
