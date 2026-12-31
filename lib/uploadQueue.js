import AsyncStorage from '@react-native-async-storage/async-storage';
import auth from '@react-native-firebase/auth';
import NetInfo from '@react-native-community/netinfo';
import * as FileSystem from 'expo-file-system';
import { AppState } from 'react-native';

import { addPhoto, newChallenge, submitDailyPromptPhoto, submitDailyPromptVote, submitPostUploadVote } from '@/lib/api';
import { autoSavePhoto } from '@/lib/autoSavePhotos';
import { completeChallengesLocally } from '@/lib/challengeCompletion';
import { clearDailyVoteOptions } from '@/lib/dailyVoteCache';
import { unlockDailyItems } from '@/lib/feedStore';
import { keepPhoto } from '@/lib/keptPhotos';
import { readPhotoLocation } from '@/lib/locationConsent';
import { pendingPinIdFor, recordResolvedPin, resolvePinId } from '@/lib/optimisticPins';
import {
  migrateChallengeMarkers,
  readPinPhotosCache,
  updatePinPhotosCache,
  writePinMetaCache,
  writePinPhotosCache,
} from '@/lib/pinChallengeCache';
import { uploadImage, uploadThumbnail } from '@/lib/uploadHelpers';
import { isFirstQuest, isFirstQuestRefusal } from '@/lib/firstQuest/quest';
import { DAILY_PROMPT_VOTES, refreshVoteWallet, setVoteBalance, showVoteReward } from '@/lib/voteWallet';

const QUEUE_STORAGE_KEY_PREFIX = 'upload_queue_v1';
const COMPLETION_CACHE_TTL_MS = 5 * 60 * 1000;
const QUEUED_UPLOAD_DIR = `${FileSystem.documentDirectory || ''}queued-uploads/`;
const NETWORK_ERROR_CODES = new Set([
  'storage/network-request-failed',
  'storage/retry-limit-exceeded',
  'ERR_NETWORK',
  'ECONNABORTED',
]);
// 5xx answers are retried with exponential backoff (BACKOFF_BASE_MS * 2^(attempts-1)), then the
// item is marked failed after MAX_SERVER_ERROR_ATTEMPTS so it can't block the queue forever.
export const MAX_SERVER_ERROR_ATTEMPTS = 5;
export const BACKOFF_BASE_MS = 5 * 1000;
// The first quest answers 503 while another attempt holds its one place, for up to 2 minutes: keep trying past that.
export const FIRST_QUEST_ATTEMPTS = 7;

let hydrationPromise = null;
let hydratedUid = null;
let queueItems = [];
let isProcessing = false;
let rerunRequested = false;
let initializedUid = null;
let netInfoUnsubscribe = null;
let appStateSubscription = null;
let backoffTimer = null;

const listeners = new Set();
const waitersById = new Map();
const completionCache = new Map();
const pendingPhotoLocations = new Map();

function getCurrentUid() {
  const uid = auth().currentUser?.uid;
  return typeof uid === 'string' && uid ? uid : null;
}

function getStorageKey(uid) {
  return `${QUEUE_STORAGE_KEY_PREFIX}:${uid}`;
}

function cloneQueueItem(item) {
  return item ? { ...item } : item;
}

function emitQueueSnapshot() {
  const snapshot = queueItems.map(cloneQueueItem);
  for (const listener of listeners) {
    try {
      listener(snapshot);
    } catch (error) {
      console.warn('Upload queue listener failed', error);
    }
  }
}

function cacheCompletionResult(id, result) {
  if (!id) return;
  completionCache.set(id, result);
  globalThis.setTimeout(() => {
    if (completionCache.get(id) === result) {
      completionCache.delete(id);
    }
  }, COMPLETION_CACHE_TTL_MS);
}

function settleWaiters(id, payload) {
  const waiters = waitersById.get(id);
  if (!waiters?.length) return;
  waitersById.delete(id);
  for (const waiter of waiters) {
    waiter(payload);
  }
}

async function ensureQueueDirectory() {
  if (!FileSystem.documentDirectory) {
    throw new Error('FileSystem document directory is unavailable');
  }
  const info = await FileSystem.getInfoAsync(QUEUED_UPLOAD_DIR);
  if (!info?.exists) {
    await FileSystem.makeDirectoryAsync(QUEUED_UPLOAD_DIR, { intermediates: true });
  }
}

function sanitizeFileSegment(value, fallback = 'upload.jpg') {
  const input = typeof value === 'string' && value.trim() ? value.trim() : fallback;
  return input.replace(/[^a-zA-Z0-9._-]+/g, '_');
}

function extractFileExtension(uri) {
  const match = typeof uri === 'string' ? uri.match(/\.([a-zA-Z0-9]+)(?:\?|$)/) : null;
  return match?.[1] ? `.${match[1].toLowerCase()}` : '.jpg';
}

async function persistQueue(uid = hydratedUid) {
  if (!uid) return;
  await AsyncStorage.setItem(
    getStorageKey(uid),
    JSON.stringify({
      items: queueItems,
      updatedAt: Date.now(),
    })
  );
  emitQueueSnapshot();
}

async function ensureHydrated() {
  const uid = getCurrentUid();
  if (!uid) {
    hydratedUid = null;
    queueItems = [];
    emitQueueSnapshot();
    return [];
  }
  if (hydratedUid === uid) {
    return queueItems;
  }
  if (hydrationPromise) {
    return hydrationPromise;
  }

  hydrationPromise = (async () => {
    try {
      const raw = await AsyncStorage.getItem(getStorageKey(uid));
      const parsed = raw ? JSON.parse(raw) : null;
      // Failed items get one more automatic attempt per app launch, so a transient server error
      // never strands a photo; they also stay retryable by hand (retryUploadQueueItem).
      queueItems = Array.isArray(parsed?.items)
        ? parsed.items.map((item) => (
          item?.state === 'failed' ? { ...item, state: 'pending', error: null, nextAttemptAt: null } : item
        ))
        : [];
      hydratedUid = uid;
      await ensureQueueDirectory();
      await syncQueuedPhotosIntoCaches();
      emitQueueSnapshot();
      return queueItems;
    } finally {
      hydrationPromise = null;
    }
  })();

  return hydrationPromise;
}

// iOS moves the app container on updates, so a persisted absolute path can go stale; re-base it.
function resolveQueuedFileUri(localUri) {
  if (typeof localUri !== 'string' || !localUri.includes('/queued-uploads/')) return localUri;
  return `${QUEUED_UPLOAD_DIR}${localUri.split('/queued-uploads/').pop()}`;
}

function buildQueuedPhoto(item) {
  return {
    _id: item.optimisticPhotoId,
    // TODO: Optimistic photos expose the queued full-size local file here; downstream Image.prefetch/cachePolicy="memory-disk" can persist it in SDImageCache.
    file_url: resolveQueuedFileUri(item.localUri),
    remote_file_url: item.remoteFileUrl || null,
    global_elo: 1000,
    global_wins: 0,
    global_losses: 0,
    created_by_handle: item.createdByHandle || 'you',
    createdAt: item.createdAt,
    optimistic: true,
    queue_id: item.id,
    upload_state: item.state,
    upload_error: item.error || null,
  };
}

// Where a queued item's optimistic photo lives: an add_photo's quest, or a new quest's placeholder id.
function queuedPhotoTarget(item) {
  if (item?.type === 'add_photo' && item?.pinId && item?.optimisticPhotoId) {
    return { pinId: item.pinId, photoId: item.optimisticPhotoId };
  }
  if (item?.type === 'new_challenge' && item?.id) {
    return { pinId: pendingPinIdFor(item.id), photoId: `optimistic-${item.id}` };
  }
  return null;
}

async function upsertQueuedPhotoCache(item) {
  const target = queuedPhotoTarget(item);
  if (!target) return;
  await updatePinPhotosCache(
    target.pinId,
    (current) => {
      const nextPhoto = buildQueuedPhoto({ ...item, optimisticPhotoId: target.photoId });
      const existingPhotos = Array.isArray(current) ? current : [];
      const filtered = existingPhotos.filter((photo) => String(photo?._id) !== String(target.photoId));
      return [nextPhoto, ...filtered];
    },
    { isDirty: true }
  );
}

async function removeQueuedPhotoCache(item) {
  const target = queuedPhotoTarget(item);
  if (!target) return;
  await updatePinPhotosCache(
    target.pinId,
    (current) => (
      Array.isArray(current)
        ? current.filter((photo) => String(photo?._id) !== String(target.photoId))
        : current
    ),
    { isDirty: false }
  );
}

async function replaceQueuedPhotoCache(item, finalPhoto, finalPin = null) {
  if (!item?.pinId) return;
  const normalizedFinalPhoto = finalPhoto && typeof finalPhoto === 'object'
    ? { ...finalPhoto, optimistic: false, upload_state: null, upload_error: null, queue_id: null }
    : null;

  await updatePinPhotosCache(
    item.pinId,
    (current) => {
      const existingPhotos = Array.isArray(current) ? current : [];
      const filtered = existingPhotos.filter((photo) => {
        const photoId = String(photo?._id || '');
        if (photoId && photoId === String(item.optimisticPhotoId)) return false;
        if (normalizedFinalPhoto?._id && photoId === String(normalizedFinalPhoto._id)) return false;
        return true;
      });
      return normalizedFinalPhoto ? [normalizedFinalPhoto, ...filtered] : filtered;
    },
    { isDirty: false }
  );

  if (finalPin && typeof finalPin === 'object') {
    await writePinMetaCache(item.pinId, finalPin);
  }
}

async function syncQueuedPhotosIntoCaches() {
  for (const item of queueItems) {
    if (item?.type === 'add_photo') {
      await upsertQueuedPhotoCache(item);
    }
  }
}

async function deleteLocalFile(uri) {
  if (!uri) return;
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (info?.exists) {
      await FileSystem.deleteAsync(uri, { idempotent: true });
    }
  } catch (error) {
    console.warn('Failed to delete queued upload file', error);
  }
}

let autoSaving = Promise.resolve(); // saves to the camera roll that are still reading a queued file

async function copySourceIntoQueue(sourceUri, queueId) {
  if (!sourceUri) {
    throw new Error('A local photo URI is required');
  }
  await ensureQueueDirectory();
  const fileName = sanitizeFileSegment(sourceUri.split('/').pop(), `upload-${queueId}${extractFileExtension(sourceUri)}`);
  const targetUri = `${QUEUED_UPLOAD_DIR}${queueId}-${fileName}`;
  await FileSystem.copyAsync({ from: sourceUri, to: targetUri });
  autoSaving = Promise.all([autoSaving, autoSavePhoto(targetUri)]);
  return targetUri;
}

// Connected = try. isInternetReachable is only a probe; real request errors decide (see isProbablyNetworkError).
function isUsableNetworkState(state) {
  return state?.isConnected === true;
}

async function hasUsableNetwork() {
  try {
    const state = await NetInfo.fetch();
    return isUsableNetworkState(state);
  } catch (error) {
    console.warn('Failed to inspect network state for upload queue', error);
    return true;
  }
}

// Connectivity only: the request never got an HTTP answer.
function isProbablyNetworkError(error) {
  if (!error) return false;
  if (NETWORK_ERROR_CODES.has(error?.code)) return true;
  if (error?.response) return false;
  const message = typeof error?.message === 'string' ? error.message.toLowerCase() : '';
  return (
    message.includes('network') ||
    message.includes('internet') ||
    message.includes('offline') ||
    message.includes('timeout')
  );
}

function getUploadErrorMessage(error) {
  const serverMessage = typeof error?.response?.data?.error === 'string'
    ? error.response.data.error.trim()
    : '';
  if (serverMessage) return serverMessage;
  if (typeof error?.message === 'string' && error.message.trim()) {
    return error.message.trim();
  }
  return 'Upload failed';
}

async function updateQueueItem(id, updater) {
  await ensureHydrated();
  const index = queueItems.findIndex((item) => item?.id === id);
  if (index < 0) return null;
  const currentItem = queueItems[index];
  const nextItem = typeof updater === 'function'
    ? updater(currentItem)
    : { ...currentItem, ...(updater || {}) };
  if (!nextItem) {
    queueItems = queueItems.filter((item) => item?.id !== id);
    await persistQueue();
    return null;
  }
  queueItems = [
    ...queueItems.slice(0, index),
    nextItem,
    ...queueItems.slice(index + 1),
  ];
  await persistQueue();
  return nextItem;
}

// The photo location is read in the background so it never delays the enqueue, then saved on the
// queue item so it survives being offline or an app restart.
function attachPhotoLocation(id, locationPromise) {
  const pending = locationPromise
    .then((photoLocation) => (photoLocation ? updateQueueItem(id, (item) => ({ ...item, photoLocation })) : null))
    .catch(() => null)
    .finally(() => {
      if (pendingPhotoLocations.get(id) === pending) pendingPhotoLocations.delete(id);
    });
  pendingPhotoLocations.set(id, pending);
}

// The read is time-bounded and runs while the image uploads, so this normally doesn't wait at all.
async function getItemPhotoLocation(item) {
  await pendingPhotoLocations.get(item.id);
  const latest = queueItems.find((entry) => entry?.id === item.id) || item;
  return latest.photoLocation || null;
}

async function removeQueueItem(id) {
  await ensureHydrated();
  const item = queueItems.find((entry) => entry?.id === id) || null;
  queueItems = queueItems.filter((entry) => entry?.id !== id);
  await persistQueue();
  return item;
}

async function finalizeQueueSuccess(item, result) {
  if (item?.type === 'add_photo') {
    await replaceQueuedPhotoCache(item, result?.photo || null, result?.pin || null);
    // Completed a friend's challenge: celebrate the +1 vote.
    if (result?.vote_rewards?.length) showVoteReward(result.vote_rewards);
  } else if (item?.type === 'daily_submit') {
    // First daily-prompt submission: +5 votes (already seen server-side; adds to the local balance).
    // Skipped when the +5 was already shown at enqueue time; result.balance below reconciles it.
    if (result?.vote_rewards?.length && !item.rewardShown) showVoteReward(result.vote_rewards);
    void unlockDailyItems(); // friends' submissions in the feed are visible now
  } else if (item?.type === 'new_challenge' && result?.pinId) {
    if (result?.pin && typeof result.pin === 'object') {
      await writePinMetaCache(result.pinId, result.pin);
    }
    if (result?.photo && typeof result.photo === 'object') {
      await writePinPhotosCache(result.pinId, [result.photo], { isDirty: false });
    }
    // After the caches: the quest page opened on the placeholder id switches to the real one now.
    await migrateChallengeMarkers(pendingPinIdFor(item.id), result.pinId);
    recordResolvedPin(item.id, result.pinId);
  }
  // The server's balance is authoritative; applied after showVoteReward so rewards aren't counted twice.
  if (typeof result?.balance === 'number') setVoteBalance(result.balance);

  const removed = await removeQueueItem(item.id);
  const localUri = resolveQueuedFileUri(removed?.localUri || item?.localUri);
  void autoSaving
    .then(() => keepPhoto(result?.photo || result?.submission, localUri, item?.remoteFileUrl))
    .then(() => deleteLocalFile(localUri)); // if it wasn't moved
  const payload = { status: 'completed', result };
  cacheCompletionResult(item.id, payload);
  settleWaiters(item.id, payload);
}

// Returns 'offline' (stop the pass, resume on reconnect), 'backoff' (5xx: retry this item later,
// keep going with the rest) or 'failed'.
async function finalizeQueueFailure(item, error) {
  const offline = isProbablyNetworkError(error) || !(await hasUsableNetwork());
  // 5xx (e.g. Cloud Run cold start / overload) is transient: retry later instead of failing.
  const serverError = !offline && Number(error?.response?.status) >= 500;
  const attempts = (Number(item?.attempts) || 0) + (serverError ? 1 : 0);
  const maxAttempts = isFirstQuest(item?.pinId) ? FIRST_QUEST_ATTEMPTS : MAX_SERVER_ERROR_ATTEMPTS;
  const backoff = serverError && attempts < maxAttempts;
  const shouldRetryLater = offline || backoff;
  // Merge into the stored item, not the stale snapshot passed in: a remoteFileUrl saved mid-run
  // must survive so a retry doesn't redo the storage upload.
  const nextItem = await updateQueueItem(item.id, (current) => (current ? {
    ...current,
    state: shouldRetryLater ? 'pending' : 'failed',
    attempts,
    nextAttemptAt: backoff ? Date.now() + BACKOFF_BASE_MS * 2 ** (attempts - 1) : null,
    error: shouldRetryLater ? null : getUploadErrorMessage(error),
    updatedAt: new Date().toISOString(),
    // A manual retry that succeeds celebrates the +5 again (the optimistic one is rolled back below).
    ...(shouldRetryLater || current.type !== 'daily_submit' ? {} : { rewardShown: false }),
  } : current));
  if (nextItem) await upsertQueuedPhotoCache(nextItem);
  if (shouldRetryLater) {
    return offline ? 'offline' : 'backoff';
  }
  // Quietly take back the optimistic daily +5: the server's wallet is authoritative.
  if (item?.type === 'daily_submit' && item.rewardShown) void refreshVoteWallet();
  // The item (and its file) stays in the queue as 'failed' so it can still be retried.
  const payload = {
    status: 'failed',
    error: nextItem?.error || getUploadErrorMessage(error),
  };
  cacheCompletionResult(item.id, payload);
  settleWaiters(item.id, payload);
  return 'failed';
}

async function processQueueItem(item) {
  let workingItem = item;

  // Vote submissions carry no file — skip the upload/finalize steps entirely.
  if (workingItem.type === 'daily_vote') {
    const result = await submitDailyPromptVote(
      workingItem.challengeId,
      workingItem.submissionId,
      workingItem.shownSubmissionIds,
      workingItem.id
    );
    if (!result?.success) {
      throw new Error(result?.error || 'Failed to submit vote');
    }
    clearDailyVoteOptions(workingItem.challengeId); // vote acknowledged (200): cached options are done
    await finalizeQueueSuccess(workingItem, result);
    return;
  }

  if (workingItem.type === 'post_upload_vote') {
    // Any HTTP answer, including 200 {counted:false}, settles it; network/5xx errors throw and retry.
    const result = await submitPostUploadVote({
      token: workingItem.token,
      winnerPhotoId: workingItem.winnerPhotoId,
      loserPhotoId: workingItem.loserPhotoId,
    });
    await finalizeQueueSuccess(workingItem, result);
    return;
  }

  if (!workingItem?.remoteFileUrl) {
    workingItem = await updateQueueItem(workingItem.id, {
      ...workingItem,
      state: 'uploading',
      error: null,
      updatedAt: new Date().toISOString(),
    });
    if (workingItem?.type === 'add_photo') {
      await upsertQueuedPhotoCache(workingItem);
    }

    const localUri = resolveQueuedFileUri(workingItem.localUri);
    const remoteFileUrl = await uploadImage(localUri, {
      uploadKey: workingItem.id,
    });
    const remoteThumbUrl = workingItem.type === 'add_photo' || workingItem.type === 'new_challenge'
      ? await uploadThumbnail(localUri, { uploadKey: workingItem.id })
      : null;
    workingItem = await updateQueueItem(workingItem.id, {
      ...workingItem,
      state: 'finalizing',
      remoteFileUrl,
      remoteThumbUrl,
      error: null,
      updatedAt: new Date().toISOString(),
    });
    if (workingItem?.type === 'add_photo') {
      await upsertQueuedPhotoCache(workingItem);
    }
  } else if (workingItem.state !== 'finalizing') {
    workingItem = await updateQueueItem(workingItem.id, {
      ...workingItem,
      state: 'finalizing',
      error: null,
      updatedAt: new Date().toISOString(),
    });
    if (workingItem?.type === 'add_photo') {
      await upsertQueuedPhotoCache(workingItem);
    }
  }

  if (!workingItem?.remoteFileUrl) {
    throw new Error('Remote upload URL missing before finalization');
  }

  if (workingItem.type === 'add_photo') {
    const photoLocation = await getItemPhotoLocation(workingItem);
    // A photo queued against a quest that was still being created carries its placeholder id.
    const result = await addPhoto(resolvePinId(workingItem.pinId), workingItem.remoteFileUrl, {
      thumbUrl: workingItem.remoteThumbUrl || undefined,
      clientUploadId: workingItem.id,
      ...(photoLocation ? { photoLocation } : {}),
    });
    await finalizeQueueSuccess(workingItem, result || { success: true });
    return;
  }

  if (workingItem.type === 'daily_submit') {
    const result = await submitDailyPromptPhoto(workingItem.challengeId, workingItem.remoteFileUrl, workingItem.id);
    if (!result?.success) {
      throw new Error(result?.error || 'Failed to submit photo');
    }
    await finalizeQueueSuccess(workingItem, result);
    return;
  }

  if (workingItem.type === 'new_challenge') {
    const photoLocation = await getItemPhotoLocation(workingItem);
    const result = await newChallenge(
      workingItem.remoteFileUrl,
      workingItem.message,
      {
        thumbUrl: workingItem.remoteThumbUrl || undefined,
        clientUploadId: workingItem.id,
        ...(photoLocation ? { photoLocation } : {}),
      }
    );
    if (!result?.pinId) {
      throw new Error('Challenge upload did not return a pinId');
    }
    await finalizeQueueSuccess(workingItem, result);
  }
}

const PHOTO_ITEM_TYPES = new Set(['add_photo', 'new_challenge']);

// One timer for the soonest backed-off item, so it's retried even without a network/app event.
function scheduleBackoffRetry() {
  if (backoffTimer) globalThis.clearTimeout(backoffTimer);
  backoffTimer = null;
  const times = queueItems
    .filter((item) => item?.state !== 'failed' && Number.isFinite(item?.nextAttemptAt))
    .map((item) => item.nextAttemptAt);
  if (!times.length) return;
  backoffTimer = globalThis.setTimeout(() => {
    backoffTimer = null;
    void processUploadQueue();
  }, Math.max(0, Math.min(...times) - Date.now()));
}

export async function processUploadQueue() {
  await ensureHydrated();
  if (isProcessing) {
    rerunRequested = true;
    return;
  }
  if (!queueItems.length) {
    return;
  }
  const networkUsable = await hasUsableNetwork();
  if (!networkUsable) {
    return;
  }

  isProcessing = true;
  rerunRequested = false;
  let stoppedForRetry = false;
  try {
    // FIFO, so e.g. a post-upload vote always lands after the photo it was cast for.
    // A photo that is backing off (5xx) doesn't block unrelated items, but it does hold back
    // the post-upload votes queued after it.
    let photoWaiting = false;
    for (const item of [...queueItems]) {
      const currentItem = queueItems.find((entry) => entry?.id === item?.id);
      if (!currentItem) continue;
      if (currentItem.state === 'failed') continue;
      const isPhoto = PHOTO_ITEM_TYPES.has(currentItem.type);
      if (currentItem.type === 'post_upload_vote' && photoWaiting) continue;
      if (Number(currentItem.nextAttemptAt) > Date.now()) {
        if (isPhoto) photoWaiting = true;
        continue;
      }
      try {
        await processQueueItem(currentItem);
      } catch (error) {
        if (isFirstQuestRefusal(currentItem, error)) { // they already have one: nothing to retry or to tell them
          await removeUploadQueueItem(currentItem.id, { status: 'completed', result: null });
          continue;
        }
        console.error('Failed to process queued upload', currentItem?.id, error);
        const outcome = await finalizeQueueFailure(currentItem, error);
        if (outcome === 'offline') {
          // Offline: stop here (keeping order) and resume on the next trigger.
          stoppedForRetry = true;
          break;
        }
        if (outcome === 'backoff' && isPhoto) photoWaiting = true;
      }
    }
  } finally {
    isProcessing = false;
  }
  scheduleBackoffRetry();
  // Items enqueued while this pass was running would otherwise wait for the next app/network event.
  if (rerunRequested && !stoppedForRetry) {
    await processUploadQueue();
  }
}

function buildBaseQueueItem({
  id,
  type,
  localUri,
  createdByHandle = null,
  remoteFileUrl = null,
  error = null,
}) {
  const nowIso = new Date().toISOString();
  return {
    id,
    type,
    localUri,
    remoteFileUrl,
    createdAt: nowIso,
    updatedAt: nowIso,
    createdByHandle,
    error,
    state: 'pending',
  };
}

export async function enqueueAddPhotoUpload({
  sourceUri,
  pinId,
  createdByHandle = null,
  queueId = null,
}) {
  if (!pinId) {
    throw new Error('pinId is required to queue a photo upload');
  }
  const locationPromise = readPhotoLocation();
  const id = queueId || `upload-${pinId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const localUri = await copySourceIntoQueue(sourceUri, id);
  const nextItem = {
    ...buildBaseQueueItem({
      id,
      type: 'add_photo',
      localUri,
      createdByHandle,
    }),
    pinId: String(pinId),
    optimisticPhotoId: `optimistic-${id}`,
  };

  await ensureHydrated();
  queueItems = [...queueItems.filter((item) => item?.id !== id), nextItem];
  await persistQueue();
  attachPhotoLocation(id, locationPromise);
  await upsertQueuedPhotoCache(nextItem);
  // Rewards show right away instead of after the upload; callers predict achievements from these ids.
  const completedChallengeIds = await completeChallengesLocally({ uid: getCurrentUid(), pinId: nextItem.pinId });
  void processUploadQueue();
  return { ...nextItem, completedChallengeIds };
}

export async function enqueueDailySubmitUpload({
  sourceUri,
  challengeId,
  queueId = null,
}) {
  if (!challengeId) {
    throw new Error('challengeId is required to queue a daily prompt submission');
  }
  const id = queueId || `daily-submit-${challengeId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const localUri = await copySourceIntoQueue(sourceUri, id);
  const nextItem = {
    ...buildBaseQueueItem({ id, type: 'daily_submit', localUri }),
    challengeId: String(challengeId),
    // The +5 pops right away instead of after the upload; persisted so a restart doesn't pop it twice.
    rewardShown: true,
  };

  await ensureHydrated();
  queueItems = [...queueItems.filter((item) => item?.id !== id), nextItem];
  await persistQueue();
  showVoteReward({
    id: `daily_prompt:${nextItem.challengeId}`,
    source: 'daily_prompt',
    amount: DAILY_PROMPT_VOTES,
  });
  void processUploadQueue();
  return nextItem;
}

// No local file — the vote is just a small JSON payload, but it goes through the same
// persisted queue so it survives connection loss the same way an offline photo upload does.
export async function enqueueDailyVote({
  challengeId,
  submissionId,
  shownSubmissionIds = [],
  queueId = null,
}) {
  if (!challengeId || !submissionId) {
    throw new Error('challengeId and submissionId are required to queue a daily prompt vote');
  }
  const id = queueId || `daily-vote-${challengeId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const nextItem = {
    ...buildBaseQueueItem({ id, type: 'daily_vote', localUri: null }),
    challengeId: String(challengeId),
    submissionId: String(submissionId),
    shownSubmissionIds: Array.isArray(shownSubmissionIds) ? shownSubmissionIds.map(String) : [],
  };

  await ensureHydrated();
  queueItems = [...queueItems.filter((item) => item?.id !== id), nextItem];
  await persistQueue();
  void processUploadQueue();
  return nextItem;
}

// Besides queueing, this seeds the caches of a placeholder quest (`pendingPinId`) so the quest page
// can open instantly on it: prompt, your queued photo, "you posted". See lib/optimisticPins.js.
export async function enqueueNewChallengeUpload({
  sourceUri,
  message,
  createdByHandle = null,
  queueId = null,
}) {
  const normalizedMessage = typeof message === 'string' ? message.trim() : '';
  if (!normalizedMessage) {
    throw new Error('Challenge message is required');
  }

  const locationPromise = readPhotoLocation();
  const id = queueId || `challenge-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const localUri = await copySourceIntoQueue(sourceUri, id);
  const nextItem = {
    ...buildBaseQueueItem({
      id,
      type: 'new_challenge',
      localUri,
      createdByHandle,
    }),
    message: normalizedMessage,
  };
  const pendingPinId = pendingPinIdFor(id);

  await ensureHydrated();
  queueItems = [...queueItems.filter((item) => item?.id !== id), nextItem];
  await persistQueue();
  attachPhotoLocation(id, locationPromise);
  await Promise.all([
    writePinMetaCache(pendingPinId, {
      _id: pendingPinId,
      message: normalizedMessage,
      created_by_handle: createdByHandle,
      viewer_has_uploaded: true,
    }),
    writePinPhotosCache(
      pendingPinId,
      [buildQueuedPhoto({ ...nextItem, optimisticPhotoId: `optimistic-${id}` })],
      { isDirty: true }
    ),
  ]);
  void processUploadQueue();
  return { ...nextItem, pendingPinId };
}

// Free vote cast right after an upload (see /vote_now). FIFO order means it is sent only after
// the photo upload queued before it, so the backend can see the fresh upload.
export async function enqueuePostUploadVote({ token, winnerPhotoId, loserPhotoId }) {
  if (!token || !winnerPhotoId || !loserPhotoId) {
    throw new Error('token, winnerPhotoId and loserPhotoId are required to queue a post-upload vote');
  }
  const id = `post-upload-vote-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const nextItem = {
    ...buildBaseQueueItem({ id, type: 'post_upload_vote', localUri: null }),
    token: String(token),
    winnerPhotoId: String(winnerPhotoId),
    loserPhotoId: String(loserPhotoId),
  };

  await ensureHydrated();
  queueItems = [...queueItems, nextItem];
  await persistQueue();
  void processUploadQueue();
  return nextItem;
}

export async function retryUploadQueueItem(id) {
  const nextItem = await updateQueueItem(id, (item) => (
    item
      ? {
          ...item,
          state: 'pending',
          error: null,
          attempts: 0,
          nextAttemptAt: null,
          updatedAt: new Date().toISOString(),
        }
      : item
  ));
  if (nextItem) await upsertQueuedPhotoCache(nextItem);
  completionCache.delete(id);
  void processUploadQueue();
  return nextItem;
}

export async function removeUploadQueueItem(id, outcome = { status: 'failed', error: 'Upload removed' }) {
  const item = await removeQueueItem(id);
  if (!item) return false;
  await deleteLocalFile(resolveQueuedFileUri(item.localUri));
  await removeQueuedPhotoCache(item);
  completionCache.delete(id);
  settleWaiters(id, outcome);
  return true;
}

export function subscribeUploadQueue(listener) {
  listeners.add(listener);
  void ensureHydrated()
    .then(() => {
      try {
        listener(queueItems.map(cloneQueueItem));
      } catch (error) {
        console.warn('Upload queue listener failed during initial emit', error);
      }
    })
    .catch((error) => {
      console.warn('Failed to hydrate upload queue for subscription', error);
    });

  return () => {
    listeners.delete(listener);
  };
}

export function waitForUploadQueueItem(id, { timeoutMs = 5 * 60 * 1000 } = {}) {
  const cached = completionCache.get(id);
  if (cached) {
    return cached.status === 'completed'
      ? Promise.resolve(cached.result)
      : Promise.reject(new Error(cached.error || 'Upload failed'));
  }

  return new Promise((resolve, reject) => {
    const entries = waitersById.get(id) || [];
    const timeoutId = timeoutMs > 0
      ? globalThis.setTimeout(() => {
          const currentEntries = waitersById.get(id) || [];
          waitersById.set(
            id,
            currentEntries.filter((entry) => entry !== waiter)
          );
          reject(new Error('Timed out waiting for queued upload'));
        }, timeoutMs)
      : null;

    const waiter = (payload) => {
      if (timeoutId) {
        globalThis.clearTimeout(timeoutId);
      }
      if (payload?.status === 'completed') {
        resolve(payload.result);
        return;
      }
      reject(new Error(payload?.error || 'Upload failed'));
    };

    waitersById.set(id, [...entries, waiter]);
  });
}

export async function getQueuedPhotoUploadState(queueId) {
  await ensureHydrated();
  return queueItems.find((item) => item?.id === queueId) || null;
}

export function initializeUploadQueue() {
  const uid = getCurrentUid();
  if (!uid) {
    return () => {};
  }

  if (netInfoUnsubscribe) {
    netInfoUnsubscribe();
    netInfoUnsubscribe = null;
  }
  if (appStateSubscription) {
    appStateSubscription.remove();
    appStateSubscription = null;
  }

  initializedUid = uid;
  void ensureHydrated().then(() => {
    void processUploadQueue();
  });

  netInfoUnsubscribe = NetInfo.addEventListener((state) => {
    if (initializedUid !== getCurrentUid()) return;
    if (isUsableNetworkState(state)) {
      void processUploadQueue();
    }
  });

  appStateSubscription = AppState.addEventListener('change', (nextState) => {
    if (initializedUid !== getCurrentUid()) return;
    if (nextState === 'active') {
      void processUploadQueue();
    }
  });

  return () => {
    if (netInfoUnsubscribe) {
      netInfoUnsubscribe();
      netInfoUnsubscribe = null;
    }
    if (appStateSubscription) {
      appStateSubscription.remove();
      appStateSubscription = null;
    }
  };
}

export async function syncQueuedPhotosForPin(pinId) {
  if (!pinId) return [];
  await ensureHydrated();
  const queuedItems = queueItems.filter((item) => item?.type === 'add_photo' && String(item?.pinId) === String(pinId));
  if (!queuedItems.length) {
    const { photos } = await readPinPhotosCache(pinId, { ttlMs: Number.MAX_SAFE_INTEGER });
    return Array.isArray(photos) ? photos : [];
  }
  for (const item of queuedItems) {
    await upsertQueuedPhotoCache(item);
  }
  const { photos } = await readPinPhotosCache(pinId, { ttlMs: Number.MAX_SAFE_INTEGER });
  return Array.isArray(photos) ? photos : [];
}
