// A quest created on this device exists locally the moment you tap Create, but the server only hands
// out its pinId once the queued upload lands. Until then the quest page runs on a placeholder id
// (`pending-<queueId>`) whose meta/photo caches are seeded locally (see enqueueNewChallengeUpload);
// when the upload completes the queue records the real id here and the page switches to it.
import { useEffect, useState } from 'react';

const PENDING_PREFIX = 'pending-';
const WAIT_TIMEOUT_MS = 60 * 1000;

const resolvedByPendingId = new Map();
const listeners = new Set();

export const pendingPinIdFor = (queueId) => `${PENDING_PREFIX}${queueId}`;

export function isPendingPinId(pinId) {
  return typeof pinId === 'string' && pinId.startsWith(PENDING_PREFIX);
}

// The real pinId for a placeholder once known; real ids (and unknown placeholders) pass through.
export function resolvePinId(pinId) {
  return (isPendingPinId(pinId) && resolvedByPendingId.get(pinId)) || pinId;
}

export function recordResolvedPin(queueId, realPinId) {
  if (!queueId || !realPinId) return;
  resolvedByPendingId.set(pendingPinIdFor(queueId), String(realPinId));
  listeners.forEach((listener) => listener());
}

// Resolves with a usable pinId: immediately for real ids, after the upload lands for placeholders.
export function waitForResolvedPinId(pinId, { timeoutMs = WAIT_TIMEOUT_MS } = {}) {
  const current = resolvePinId(pinId);
  if (!isPendingPinId(current)) return Promise.resolve(current);
  return new Promise((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      listeners.delete(check);
      reject(new Error('Quest is still being created'));
    }, timeoutMs);
    function check() {
      const next = resolvePinId(pinId);
      if (isPendingPinId(next)) return;
      globalThis.clearTimeout(timer);
      listeners.delete(check);
      resolve(next);
    }
    listeners.add(check);
  });
}

// For screens: the route's pinId, swapped for the real one as soon as it exists.
export function useResolvedPinId(pinId) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!isPendingPinId(pinId)) return undefined;
    const listener = () => setTick((tick) => tick + 1);
    listeners.add(listener);
    // The upload may have landed between render and subscribing.
    if (resolvePinId(pinId) !== pinId) listener();
    return () => listeners.delete(listener);
  }, [pinId]);
  return resolvePinId(pinId);
}
