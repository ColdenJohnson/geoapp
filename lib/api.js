import { apiDelete, apiGet, apiPatch, apiPost, PUBLIC_BASE_URL } from './apiClient';
import { isPendingPinId, resolvePinId, waitForResolvedPinId } from './optimisticPins';

export const TOKEN_SAFETY_BUFFER_MS = 15000;
const IS_DEV_LOG = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';

function tokenPrefix(token) {
  return typeof token === 'string' ? token.slice(0, 8) : 'none';
}

function timeToExpiryMs(expiresAt) {
  if (!expiresAt) return null;
  const ms = Date.parse(expiresAt) - Date.now();
  return Number.isFinite(ms) ? ms : null;
}

export function isTokenFresh(expiresAt) {
  const ttl = timeToExpiryMs(expiresAt);
  return Number.isFinite(ttl) && ttl > TOKEN_SAFETY_BUFFER_MS;
}

function devLogToken(message, token, expiresAt) {
  if (!IS_DEV_LOG) return;
  const prefix = tokenPrefix(token);
  const ttl = timeToExpiryMs(expiresAt);
  console.log(`${message} (token ${prefix}${typeof token === 'string' ? '...' : ''}, ttl ${ttl ?? 'n/a'}ms)`);
}

function isInvalidVoteTokenError(error) {
  const status = error?.response?.status;
  const code = error?.response?.data?.error;
  return status === 401 || status === 403 || code === 'invalid_vote_token';
}


/* 
Create a new quest with its initial photo. Throws on failure so the upload queue can retry.
*/
export async function
newChallenge(file_url, message, options = {}) {
  try {
    const clientUploadId = typeof options?.clientUploadId === 'string' ? options.clientUploadId.trim() : '';
    const thumbUrl = typeof options?.thumbUrl === 'string' ? options.thumbUrl : '';

    const payload = {
      message: message,
      file_url: file_url,
    };
    if (clientUploadId) {
      payload.client_upload_id = clientUploadId;
    }
    if (thumbUrl) {
      payload.thumb_url = thumbUrl;
    }
    // Stored privately for a possible future map; see lib/locationConsent.js.
    if (options?.photoLocation) {
      payload.photo_location = options.photoLocation;
    }

    const response = await apiPost('/new_challenge', payload);

    if (response.status !== 200) {
      throw new Error('Failed to create challenge');
    }

    const pinId = response.data.pinId; // Assuming backend returns { pinId: ... }
    if (!pinId) {
      throw new Error('No pinId returned from server');
    }

    console.log(`Challenge created with initial photo for pin ${pinId}`);
    const nowIso = new Date().toISOString();
    const responsePin = response.data?.pin && typeof response.data.pin === 'object'
      ? response.data.pin
      : null;
    const responsePhoto = response.data?.photo && typeof response.data.photo === 'object'
      ? response.data.photo
      : null;
    const fallbackPhoto = {
      _id: responsePhoto?._id || null,
      file_url,
      thumb_url: responsePhoto?.thumb_url || thumbUrl || null,
      global_elo: Number.isFinite(responsePhoto?.global_elo) ? responsePhoto.global_elo : 1000,
      global_wins: Number.isFinite(responsePhoto?.global_wins) ? responsePhoto.global_wins : 0,
      global_losses: Number.isFinite(responsePhoto?.global_losses) ? responsePhoto.global_losses : 0,
      created_by: responsePhoto?.created_by || null,
      created_by_handle: responsePhoto?.created_by_handle || response.data?.created_by_handle || null,
      createdAt: responsePhoto?.createdAt || nowIso,
    };
    return {
      pinId,
      pin: responsePin || {
        _id: pinId,
        message,
        viewer_has_uploaded: true,
        created_by_handle: response.data?.created_by_handle || null,
        created_by_name: response.data?.created_by_name || null,
        photo_count: 1,
        most_recent_photo_url: file_url,
        createdAt: nowIso,
        updatedAt: nowIso,
        top_global_photo: {
          photo_id: null,
          file_url,
          thumb_url: thumbUrl || null,
          global_elo: 1000,
          createdAt: nowIso,
          dirty: false,
          updatedAt: nowIso,
        },
      },
      photo: responsePhoto || fallbackPhoto,
      stats: response.data?.stats || null,
      newly_earned_achievements: Array.isArray(response.data?.newly_earned_achievements)
        ? response.data.newly_earned_achievements
        : [],
    };
  } catch (error) {
    console.error('Error sending addphotochallenge log to server:', error);
    throw error;
  }
};

/* 
Add a photo to an existing pinId.
*/
export async function addPhoto(pinId, file_url, options = {}) {
  try {
    console.log('calling addPhoto with pin id:', pinId);
    const payload = {
      pinId: pinId,
      file_url: file_url
    };
    const clientUploadId = typeof options?.clientUploadId === 'string' ? options.clientUploadId.trim() : '';
    const thumbUrl = typeof options?.thumbUrl === 'string' ? options.thumbUrl : '';
    if (clientUploadId) {
      payload.client_upload_id = clientUploadId;
    }
    if (thumbUrl) {
      payload.thumb_url = thumbUrl;
    }
    // Stored privately for a possible future map; see lib/locationConsent.js.
    if (options?.photoLocation) {
      payload.photo_location = options.photoLocation;
    }
    const response = await apiPost('/add_photo', payload);
    console.log(`Added new photo to pin ${pinId} with URL ${file_url}`);
    if (response.status !== 200) {
      throw new Error('Failed to add photo');
    }
    return response.data || { success: true, stats: null, newly_earned_achievements: [] };
  } catch (error) {
    console.error('Error sending addphotochallenge log to server:', error);
    throw error;
  }
};

/* 
Fetch all photos for a specific pinId. Returns an array of photo objects.
*/
export async function fetchPhotosByPinId(pinId) {
    // A quest still being created has nothing on the server yet; screens render it from the local cache.
    const realPinId = resolvePinId(pinId);
    if (isPendingPinId(realPinId)) return [];
    try {
      const response = await apiGet(`/view_photos_by_pin/${realPinId}`);
      console.log('Fetched photos for pin:', pinId, response.data);
      return response.data; // array of photo objects
    } catch (error) {
      console.error('Failed to fetch photos for pin:', error);
      if (!error?.response) throw error; // offline: callers keep the photos they have
      return [];
    }
  }

  export async function fetchChallengeByPinId(pinId) {
    const realPinId = resolvePinId(pinId);
    if (isPendingPinId(realPinId)) return null;
    try {
      const response = await apiGet(`/view_challenge_by_pin/${realPinId}`);
      return response.data;
    } catch (error) {
      console.error('Failed to fetch challenge for pin:', error);
      return null;
    }
  }

export async function fetchPhotoComments(photoId) {
  try {
    const response = await apiGet(`/photos/${photoId}/comments`);
    return Array.isArray(response.data?.items) ? response.data.items : [];
  } catch (error) {
    console.error('Failed to fetch comments for photo:', photoId, error);
    return [];
  }
}

export async function deletePhoto(photoId) {
  try {
    const response = await apiDelete(`/photos/${photoId}`);
    return response.data || { success: true };
  } catch (error) {
    console.error('Failed to delete photo:', photoId, error);
    return {
      success: false,
      error: error?.response?.data?.error || 'Failed to delete photo',
    };
  }
}

export async function createPhotoComment(photoId, text) {
  try {
    const response = await apiPost(`/photos/${photoId}/comments`, { text });
    return {
      comment: response.data?.comment || null,
      stats: response.data?.stats || null,
      newly_earned_achievements: Array.isArray(response.data?.newly_earned_achievements)
        ? response.data.newly_earned_achievements
        : [],
    };
  } catch (error) {
    console.error('Failed to create comment for photo:', photoId, error);
    return {
      comment: null,
      stats: null,
      newly_earned_achievements: [],
    };
  }
}

export async function likePhotoComment(commentId) {
  try {
    const response = await apiPost(`/photo_comments/${commentId}/like`, {});
    return response.data?.comment || null;
  } catch (error) {
    console.error('Failed to like comment:', commentId, error);
    return null;
  }
}

export async function unlikePhotoComment(commentId) {
  try {
    const response = await apiDelete(`/photo_comments/${commentId}/like`);
    return response.data?.comment || null;
  } catch (error) {
    console.error('Failed to unlike comment:', commentId, error);
    return null;
  }
}

export async function editPhotoComment(commentId, text) {
  try {
    const response = await apiPatch(`/photo_comments/${commentId}`, { text });
    return response.data?.comment || null;
  } catch (error) {
    console.error('Failed to edit comment:', commentId, error);
    return null;
  }
}

export async function deletePhotoComment(commentId) {
  try {
    await apiDelete(`/photo_comments/${commentId}`);
    return true;
  } catch (error) {
    console.error('Failed to delete comment:', commentId, error);
    return false;
  }
}

// target_type: 'photo' | 'comment' | 'user'. Resolves true on success (also when already reported).
export async function reportContent(targetType, targetId, reason) {
  try {
    await apiPost('/reports', { target_type: targetType, target_id: targetId, ...(reason ? { reason } : {}) });
    return true;
  } catch (error) {
    console.error('Failed to report:', targetType, targetId, error);
    return false;
  }
}

export async function fetchPhotoReactions(photoId) {
  try {
    const response = await apiGet(`/photos/${photoId}/reactions`);
    return {
      groups: Array.isArray(response.data?.groups) ? response.data.groups : [],
      viewer_emoji: typeof response.data?.viewer_emoji === 'string' ? response.data.viewer_emoji : null,
    };
  } catch (error) {
    console.error('Failed to fetch reactions for photo:', photoId, error);
    return { groups: [], viewer_emoji: null };
  }
}

// Everyone who reacted, newest first: [{ uid, handle, display_name, photo_url, emoji }]. Throws on network errors.
export async function fetchPhotoReactors(photoId) {
  const response = await apiGet(`/photos/${photoId}/reactions`);
  return Array.isArray(response.data?.people) ? response.data.people : [];
}

// true, false (failed), or null when the server says this emoji isn't unlocked.
export async function addPhotoReaction(photoId, emoji) {
  try {
    await apiPost(`/photos/${photoId}/reactions`, { emoji });
    return true;
  } catch (error) {
    if (error?.response?.status === 403 && error.response.data?.error === 'emoji_locked') return null;
    console.error('Failed to add reaction for photo:', photoId, error);
    return false;
  }
}

export async function deletePhotoReaction(photoId) {
  try {
    await apiDelete(`/photos/${photoId}/reactions`);
    return true;
  } catch (error) {
    console.error('Failed to delete reaction for photo:', photoId, error);
    return false;
  }
}

// GET /reactions/unlocks -> { unlocked, invites_joined, items }. Null when the server doesn't have it; throws otherwise.
export async function fetchReactionUnlocks() {
  try {
    return (await apiGet('/reactions/unlocks')).data;
  } catch (error) {
    if (error?.response?.status === 404) return null;
    throw error;
  }
}

// ---- Vote duels + wallet (earned votes) ----
// Pairs arrive as {token, expires_at, photos} (new) or {voteToken, expiresAt, photos} (legacy).
function normalizeDuelPair(payload = {}, kind = 'global') {
  const photos = Array.isArray(payload?.photos) ? payload.photos.slice(0, 2) : [];
  const voteToken = [payload?.token, payload?.voteToken].find((t) => typeof t === 'string' && t) || null;
  const expiresAt = [payload?.expires_at, payload?.expiresAt].find((t) => typeof t === 'string' && t) || null;
  const photoIds = photos.map((photo) => (photo?._id ? String(photo._id) : null)).filter(Boolean);
  const pairKey = photoIds.length === 2 ? photoIds.slice().sort().join(':') : null;
  return { photos, voteToken, expiresAt, photoIds, pairKey, kind };
}

function normalizePairList(data, kind) {
  const raw = Array.isArray(data?.pairs) ? data.pairs : Array.isArray(data?.items) ? data.items : [];
  return raw
    .map((item) => normalizeDuelPair(item, kind))
    .filter((pair) => pair.photos.length === 2 && pair.voteToken && pair.pairKey);
}

// The wallet fields every vote endpoint returns, for applyVoteWallet (lib/voteWallet.js).
// refillInMs: time until the next free votes, null when the free pool is full.
function readWallet(data) {
  return {
    balance: Number.isFinite(data?.balance) ? data.balance : null,
    refillInMs: Number.isFinite(data?.next_refill_in_ms) ? data.next_refill_in_ms : null,
    freeDay: typeof data?.free_votes_day === 'string' ? data.free_votes_day : null,
  };
}

export async function fetchGlobalDuelPool(count = 8) {
  try {
    const parsedCount = Number.parseInt(String(count), 10);
    const query = Number.isFinite(parsedCount) && parsedCount > 0
      ? `?count=${parsedCount}`
      : '';
    const response = await apiGet(`/global_duels${query}`);
    return { items: normalizePairList(response.data, 'global'), ...readWallet(response.data) };
  } catch (error) {
    console.error('Failed to fetch global duel pool:', error);
    return { items: [], balance: null };
  }
}

// Without a pinId the backend returns random pairs (still kind 'post_upload': free after an upload).
export async function fetchPostUploadDuels(pinId, count = 3) {
  try {
    const pinQuery = pinId ? `pin_id=${encodeURIComponent(String(pinId))}&` : '';
    const response = await apiGet(`/post_upload_duels?${pinQuery}count=${count}`);
    return { items: normalizePairList(response.data, 'post_upload'), ...readWallet(response.data) };
  } catch (error) {
    console.error('Failed to fetch post-upload duels:', error);
    return { items: [], balance: null };
  }
}

// Tells the backend this client understands the vote wallet (402 no_votes instead of the
// 429 rate_limited that old app versions expect when out of votes).
const VOTE_WALLET_CONFIG = { headers: { 'X-Vote-Wallet': '1' } };

// Submit a global duel vote. Returns {success, balance, refillInMs?, freeDay?, error?, status?, invalidVoteToken?}.
export async function voteGlobalDuel({
  winnerPhotoId,
  loserPhotoId,
  voteToken,
  expiresAt,
}) {
  if (!voteToken) {
    devLogToken('Missing global duel vote token; skipping vote', voteToken);
    return { success: false, error: 'missing_vote_token', invalidVoteToken: true, balance: null };
  }
  devLogToken('Submitting global duel vote', voteToken, expiresAt);
  try {
    const response = await apiPost('/vote_duel_global', {
      winnerPhotoId,
      loserPhotoId,
      voteToken,
    }, VOTE_WALLET_CONFIG);
    const data = response.data || {};
    return {
      success: data.success !== false && data.ok !== false,
      counted: data.counted !== false,
      ...readWallet(data),
    };
  } catch (error) {
    const status = error?.response?.status;
    const code = error?.response?.data?.error;
    if (status === 402 || code === 'no_votes') {
      return { success: false, error: 'no_votes', status: 402, ...readWallet({ balance: 0, ...error.response?.data }) };
    }
    if (isInvalidVoteTokenError(error)) {
      return {
        success: false,
        error: code || 'invalid_vote_token',
        invalidVoteToken: true,
        status,
        balance: null,
      };
    }
    if (status === 404) {
      // One of the photos was deleted since the pair was served: drop it quietly.
      return { success: false, error: 'photo_gone', status, balance: null };
    }
    console.error('Failed to submit global duel vote:', error);
    return { success: false, error: code, status, balance: null };
  }
}

export async function fetchVoteWallet() {
  const response = await apiGet('/votes/wallet');
  return {
    ...readWallet(response.data),
    unseenRewards: Array.isArray(response.data?.unseen_rewards) ? response.data.unseen_rewards : [],
  };
}

export async function markVoteRewardsSeen(ids) {
  if (!Array.isArray(ids) || ids.length === 0) return false;
  try {
    await apiPost('/votes/rewards/seen', { ids });
    return true;
  } catch (error) {
    console.warn('Failed to mark vote rewards seen', error);
    return false;
  }
}

export async function refreshGlobalDuelToken(photoAId, photoBId, oldToken) {
  try {
    const response = await apiPost('/global_duel/refresh_token', {
      photoAId,
      photoBId,
      oldToken,
    });
    const voteToken = typeof response.data?.voteToken === 'string' ? response.data.voteToken : null;
    const expiresAt = typeof response.data?.expiresAt === 'string' ? response.data.expiresAt : null;
    devLogToken('Refreshed global duel token', voteToken, expiresAt);
    return { voteToken, expiresAt };
  } catch (error) {
    console.error('Failed to refresh global duel token', error);
    throw error;
  }
}


function buildRankedQuestQuery(options = {}) {
  const params = new globalThis.URLSearchParams();
  if (options?.includeRankingDebug === true) {
    params.set('includeRankingDebug', 'true');
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

/*
Fetch quests ranked for the active challenges tab.
*/
export async function fetchRankedQuests(options = {}) {
  try {
    const query = buildRankedQuestQuery(options);
    const response = await apiGet(`/ranked_quests${query}`);
    return Array.isArray(response.data?.items) ? response.data.items : [];
  } catch (error) {
    console.error('Failed to fetch ranked quests:', error);
    return [];
  }
}

/*
Save a quest for later from the active challenges screen.
*/
export async function saveQuest(pinId) {
  try {
    const response = await apiPost('/saved_quests', { pinId });
    return response.data || { success: true, saved: true, alreadySaved: false };
  } catch (error) {
    console.error('Failed to save quest:', error);
    return {
      success: false,
      error: error?.response?.data?.error || 'Failed to save quest',
    };
  }
}

/*
Remove a saved quest.
*/
export async function unsaveQuest(pinId) {
  try {
    const response = await apiDelete(`/saved_quests/${encodeURIComponent(pinId)}`);
    return response.data || { success: true, removed: true };
  } catch (error) {
    console.error('Failed to unsave quest:', error);
    return {
      success: false,
      error: error?.response?.data?.error || 'Failed to unsave quest',
    };
  }
}

/*
Fetch saved quests for the current user.
*/
export async function fetchSavedQuests(options = {}) {
  try {
    const parsedLimit = Number.parseInt(String(options?.limit || 120), 10);
    const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 300) : 120;
    const response = await apiGet(`/saved_quests?limit=${limit}`);
    const items = Array.isArray(response.data?.items) ? response.data.items : [];
    return items;
  } catch (error) {
    console.error('Failed to fetch saved quests:', error);
    return [];
  }
}

export async function sendQuestChallenge(pinId, recipientUid) {
  try {
    // A quest you just created has a placeholder id until its upload lands; send once it has a real one.
    const realPinId = await waitForResolvedPinId(pinId);
    const response = await apiPost('/quests/challenge', { pinId: realPinId, recipientUid });
    return response.data || { success: true };
  } catch (error) {
    const code = error?.response?.data?.code || null;
    return {
      success: false,
      code,
      // No HTTP answer at all (offline/timeout): the only failure worth retrying.
      network: !error?.response,
      error: error?.response?.data?.error || 'Failed to send challenge',
    };
  }
}

export async function declineQuestChallenge(challengeId) {
  try {
    const response = await apiPost(`/quests/challenge/${encodeURIComponent(challengeId)}/decline`, {});
    return response.data || { success: true };
  } catch (error) {
    return {
      success: false,
      error: error?.response?.data?.error || 'Failed to decline challenge',
    };
  }
}

/*
Admin-only: fetch all non-geo quests for manual tag review.
*/
export async function fetchAdminQuests() {
  try {
    const response = await apiGet('/admin/quests');
    return Array.isArray(response.data?.items) ? response.data.items : [];
  } catch (error) {
    console.error('Failed to fetch admin quests:', error);
    return [];
  }
}

/*
Admin-only: replace a quest's stored tags.
*/
export async function updateAdminQuestTags(pinId, tags) {
  try {
    const response = await apiPatch(`/admin/quests/${encodeURIComponent(pinId)}/tags`, {
      tags: Array.isArray(tags) ? tags : [],
    });
    return {
      success: true,
      pin: response.data?.pin || null,
    };
  } catch (error) {
    console.error('Failed to update admin quest tags:', error);
    return {
      success: false,
      error: error?.response?.data?.error || 'Failed to update quest tags',
    };
  }
}

/*
Daily Prompt Challenge: today/yesterday/2-days-ago summary for the Daily tab. Null when it can't be loaded.
*/
export async function fetchDailyPromptState() {
  try {
    const response = await apiGet('/daily-prompt/state');
    return response.data || { today: null, yesterday: null, twoDaysAgo: null };
  } catch (error) {
    console.error('Failed to fetch daily prompt state:', error);
    return null;
  }
}

// The "your daily quest was featured" pop-up was shown.
export async function markDailyFeaturedSeen() {
  try {
    await apiPost('/daily-prompt/featured/seen', {});
  } catch (error) {
    console.warn('Failed to mark the featured daily as seen', error);
  }
}

export async function submitDailyPromptPhoto(challengeId, fileUrl, clientUploadId) {
  try {
    const response = await apiPost('/daily-prompt/submit', { challengeId, fileUrl, clientUploadId });
    return response.data || { success: true };
  } catch (error) {
    return {
      success: false,
      error: error?.response?.data?.error || 'Failed to submit photo',
    };
  }
}

export async function fetchDailyPromptVoteOptions(challengeId) {
  try {
    const response = await apiGet(`/daily-prompt/${challengeId}/vote-options`);
    return response.data || { prompt: '', options: [], alreadyVoted: false };
  } catch (error) {
    console.error('Failed to fetch daily prompt vote options:', error);
    return { prompt: '', options: [], alreadyVoted: false };
  }
}

export async function submitDailyPromptVote(challengeId, submissionId, shownSubmissionIds, clientVoteId) {
  try {
    const response = await apiPost(`/daily-prompt/${challengeId}/vote`, {
      submissionId,
      shownSubmissionIds,
      clientVoteId,
    });
    return response.data || { success: true };
  } catch (error) {
    return {
      success: false,
      error: error?.response?.data?.error || 'Failed to submit vote',
    };
  }
}

export function buildDailyPromptShareCardUrl(challengeId) {
  return `${PUBLIC_BASE_URL}/daily-prompt/${challengeId}/share-card`;
}

export async function fetchDailyPromptResults(challengeId) {
  try {
    const response = await apiGet(`/daily-prompt/${challengeId}/results`);
    return response.data || { prompt: '', top: [], viewer: null };
  } catch (error) {
    console.error('Failed to fetch daily prompt results:', error);
    return { prompt: '', top: [], viewer: null };
  }
}

/*
Daily prompt suggestions: any user suggests, an admin approves (-> release queue) or rejects.
*/
export async function suggestDailyPrompt(prompt) {
  try {
    await apiPost('/daily-prompt/suggestions', { prompt });
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error?.response?.data?.error || 'Could not send your suggestion. Please try again.',
    };
  }
}

export async function fetchAdminPromptSuggestions() {
  try {
    const response = await apiGet('/admin/daily-prompt/suggestions');
    return Array.isArray(response.data?.items) ? response.data.items : [];
  } catch (error) {
    console.error('Failed to fetch prompt suggestions:', error);
    return [];
  }
}

export async function decideAdminPromptSuggestion(id, approve) {
  try {
    await apiPost(`/admin/daily-prompt/suggestions/${encodeURIComponent(id)}/decision`, { approve });
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error?.response?.data?.error || 'Failed to record decision',
    };
  }
}

/*
Admin-only: manage the daily-prompt queue.
*/
export async function fetchAdminDailyPromptQueue() {
  try {
    const response = await apiGet('/admin/daily-prompt/queue');
    return Array.isArray(response.data?.items) ? response.data.items : [];
  } catch (error) {
    console.error('Failed to fetch daily prompt queue:', error);
    return [];
  }
}

export async function addAdminDailyPrompt(prompt) {
  try {
    const response = await apiPost('/admin/daily-prompt/queue', { prompt });
    return { success: true, item: response.data?.item || null };
  } catch (error) {
    return {
      success: false,
      error: error?.response?.data?.error || 'Failed to queue prompt',
    };
  }
}

// One tap: an existing quest to the back of the queue. { success, position } or { success: false, error }.
export async function makeQuestDaily(pinId) {
  try {
    const response = await apiPost(`/admin/quests/${encodeURIComponent(pinId)}/daily`, {});
    return { success: true, position: response.data?.position ?? null };
  } catch (error) {
    return {
      success: false,
      error: error?.response?.data?.error || "Couldn't add it to the daily queue",
    };
  }
}

// ids: the queued prompts in their new release order.
export async function reorderAdminDailyPromptQueue(ids) {
  try {
    await apiPost('/admin/daily-prompt/queue/reorder', { ids });
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error?.response?.data?.error || 'Failed to reorder queue',
    };
  }
}

export async function removeAdminDailyPrompt(id) {
  try {
    await apiDelete(`/admin/daily-prompt/queue/${encodeURIComponent(id)}`);
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error?.response?.data?.error || 'Failed to remove prompt',
    };
  }
}

/* Fetch user profile by UID. Returns null on failure; the app waits on this at sign-in, so it must not hang. */
export async function fetchUsersByUID(uid) {
  try {
    const response = await apiGet(`/users_by_uid/${uid}`, { timeout: 15000 });
    console.log('Fetched user profile for uid:', uid, response.data);
    return response.data; // user profile object
  } catch (error) {
    console.error('Failed to fetch user profile for uid:', uid, error);
    return null;
  }
}

/* Fetch user stats by UID */
export async function fetchUserStats(uid) {
  try {
    const response = await apiGet(`/user_stats/${uid}`);
    console.log('Fetched user stats for uid:', uid, response.data);
    return response.data; // stats object
  } catch (error) {
    console.error('Failed to fetch user stats for uid:', uid, error);
    return null;
  }
}

export async function fetchAchievementCatalog() {
  try {
    const response = await apiGet('/achievement_catalog');
    const catalog = Array.isArray(response.data) ? response.data : [];
    console.log('Fetched achievement catalog:', catalog.length);
    return catalog;
  } catch (error) {
    console.error('Failed to fetch achievement catalog:', error);
    return [];
  }
}

/* Fetch top user photos by Elo rank */
export async function fetchUserTopPhotos(uid, { limit = 2 } = {}) {
  try {
    const parsedLimit = Number.parseInt(String(limit), 10);
    const normalizedLimit = Number.isFinite(parsedLimit)
      ? Math.min(Math.max(parsedLimit, 1), 10)
      : 2;
    const response = await apiGet(
      `/user_top_photos/${uid}?limit=${normalizedLimit}`
    );
    const rows = Array.isArray(response.data) ? response.data : [];
    console.log('Fetched top photos for uid:', uid, rows.length);
    return rows;
  } catch (error) {
    console.error('Failed to fetch top photos for uid:', uid, error);
    return [];
  }
}

/* Update the user profile by UID.
Takes a uid and a partial update object (e.g., { display_name: "New Name", bio: "New bio" }).
Returns the updated user profile.
*/
export async function updateUserProfile(uid, updates) {
  try {
    const response = await apiPatch(
      `/update_user_profile/${uid}`,
      updates
    );
    console.log('Updated user profile for uid:', uid, response.data);
    return response.data; // updated user profile object
  } catch (error) {
    console.error('Failed to update user profile for uid:', uid, error);
    return null;
  }
}

// Set or change the authenticated user's handle
export async function setUserHandle(handle) {
  try {
    const response = await apiPost('/user/handle', { handle });
    console.log('Set user handle:', response.data?.handle || handle);
    return response.data;
  } catch (error) {
    console.error('Failed to set user handle:', error);
    return { success: false, error: error?.response?.data?.error || 'Failed to set handle' };
  }
}

// Search a user by handle
export async function searchUserByHandle(handle) {
  try {
    const response = await apiGet(`/users/search?handle=${encodeURIComponent(handle)}`);
    const count = Array.isArray(response.data) ? response.data.length : 0;
    console.log('Searched user by handle:', handle, count);
    return Array.isArray(response.data) ? response.data : [];
  } catch (error) {
    console.error('Failed to search user by handle:', error);
    return [];
  }
}

export async function fetchContactMatches({ phoneNumbers, defaultCountry } = {}) {
  try {
    const normalizedPhoneNumbers = Array.isArray(phoneNumbers) ? phoneNumbers.filter(Boolean) : [];
    if (!normalizedPhoneNumbers.length) {
      return [];
    }
    const response = await apiPost('/friends/contact-matches', {
      phone_numbers: normalizedPhoneNumbers,
      default_country: defaultCountry || null,
    });
    const count = Array.isArray(response.data) ? response.data.length : 0;
    console.log('Fetched contact matches:', count);
    return Array.isArray(response.data) ? response.data : [];
  } catch (error) {
    console.error('Failed to fetch contact matches:', error);
    return [];
  }
}

// Send a friend request by handle or uid
export async function requestFriend({ handle, target_uid }) {
  try {
    const response = await apiPost('/friends/request', { handle, target_uid });
    console.log('Sent friend request:', handle || target_uid, response.data?.status || 'unknown');
    return response.data;
  } catch (error) {
    console.error('Failed to send friend request:', error);
    return { success: false, error: error?.response?.data?.error || 'Failed to send friend request' };
  }
}

// Accept a friend request
export async function acceptFriendRequest(uid) {
  try {
    const response = await apiPost('/friends/accept', { uid });
    console.log('Accepted friend request from uid:', uid, response.data?.status || 'unknown');
    return response.data;
  } catch (error) {
    console.error('Failed to accept friend request:', error);
    return { success: false, error: error?.response?.data?.error || 'Failed to accept friend request' };
  }
}

export async function rejectFriendRequest(uid) {
  try {
    const response = await apiPost('/friends/reject', { uid });
    console.log('Rejected friend request from uid:', uid, response.data?.status || 'unknown');
    return response.data;
  } catch (error) {
    console.error('Failed to reject friend request:', error);
    return { success: false, error: error?.response?.data?.error || 'Failed to reject friend request' };
  }
}

export async function cancelFriendRequest(uid) {
  try {
    const response = await apiPost('/friends/cancel', { uid });
    console.log('Canceled friend request to uid:', uid, response.data?.status || 'unknown');
    return response.data;
  } catch (error) {
    console.error('Failed to cancel friend request:', error);
    return { success: false, error: error?.response?.data?.error || 'Failed to cancel friend request' };
  }
}

export async function removeFriend(uid) {
  try {
    const response = await apiPost('/friends/remove', { uid });
    console.log('Removed friend uid:', uid, response.data?.status || 'unknown');
    return response.data;
  } catch (error) {
    console.error('Failed to remove friend:', error);
    return {
      success: false,
      statusCode: error?.response?.status || null,
      error: error?.response?.data?.error || 'Failed to remove friend'
    };
  }
}

export async function dismissFriendSuggestion(targetUid) {
  try {
    const response = await apiPost('/friends/suggestion/dismiss', { target_uid: targetUid });
    return response.data;
  } catch (error) {
    console.error('Failed to dismiss friend suggestion:', error);
    return { success: false, error: error?.response?.data?.error || 'Failed to dismiss suggestion' };
  }
}

// Fetch accepted friends
export async function fetchFriends() {
  try {
    const response = await apiGet('/friends');
    console.log('Fetched friends:', Array.isArray(response.data) ? response.data.length : 0);
    return Array.isArray(response.data) ? response.data : [];
  } catch (error) {
    console.error('Failed to fetch friends:', error);
    return [];
  }
}

// Fetch pending friend requests
export async function fetchFriendRequests() {
  try {
    const response = await apiGet('/friends/requests');
    const incoming = Array.isArray(response.data?.incoming) ? response.data.incoming : [];
    const outgoing = Array.isArray(response.data?.outgoing) ? response.data.outgoing : [];
    console.log('Fetched friend requests:', { incoming: incoming.length, outgoing: outgoing.length });
    return { incoming, outgoing };
  } catch (error) {
    console.error('Failed to fetch friend requests:', error);
    return { incoming: [], outgoing: [] };
  }
}

export async function registerPushToken({ token, platform, timezoneOffsetMinutes, uid }) {
  try {
    await apiPost('/register_push_token', {
      token,
      platform,
      timezoneOffsetMinutes,
      uid,
    });
  } catch (error) {
    console.error('Failed to register push token:', error);
  }
}

// Log client-side notification lifecycle events (received/opened)
export async function logNotificationEvent({
  notificationId,
  event,
  uid,
  timestamp = new Date().toISOString(),
  route,
  payload,
}) {
  try {
    await apiPost('/notification_event', {
      notificationId: notificationId || null,
      event,
      uid,
      timestamp,
      route: route || null,
      payload: payload || null,
    });
  } catch (error) {
    console.error('Failed to log notification event:', error);
  }
}

// Delete the currently authenticated user's account
export async function deleteMyAccount() {
  try {
    const response = await apiDelete('/delete_account');
    return response?.data || { success: true };
  } catch (error) {
    console.error('Failed to delete account:', error);
    return { success: false, error: error?.message || String(error) };
  }
}

// ---- Feed + gallery pages (friends tab, profiles) ----
// Both throw on network/server errors so cache-first callers can keep showing cached data.

// GET /feed -> { items, nextCursor, pendingChallenges, suggestions }. The cursor is opaque.
export async function fetchFeed({ cursor, limit = 15 } = {}) {
  // v=4: friends' last 3 days always come first, newest first, seen or not. This build reports views (reportFeedViews)
  // and shows daily quest photos as normal photo cards.
  const params = new globalThis.URLSearchParams({ limit: String(limit), v: '4' });
  if (cursor) params.set('cursor', String(cursor));
  const response = await apiGet(`/feed?${params.toString()}`);
  const data = response?.data || {};
  return {
    items: Array.isArray(data.items) ? data.items : [],
    nextCursor: data.next_cursor || null,
    pendingChallenges: Array.isArray(data.pending_challenges) ? data.pending_challenges : [],
    suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
  };
}

// Feed items the user really saw, as item ids. Throws on failure so the caller keeps them for later.
export async function reportFeedViews(ids) {
  await apiPost('/feed/seen', { ids });
}

// Friends' submissions to today's daily quest, as feed items (unlocked once the viewer has submitted).
export async function fetchDailyFeedItems() {
  const response = await apiGet('/feed/daily?v=3');
  return Array.isArray(response?.data?.items) ? response.data.items : [];
}

// GET /user_gallery/:uid -> { photos, nextCursor }, or { photos: [], nextCursor: null, hidden }
// when the owner hides it or you aren't friends (403 gallery_hidden / not_friends).
export async function fetchUserGalleryPage(uid, { cursor, limit = 30 } = {}) {
  const params = new globalThis.URLSearchParams({ limit: String(limit) });
  if (cursor) params.set('cursor', String(cursor));
  try {
    const response = await apiGet(`/user_gallery/${uid}?${params.toString()}`);
    const data = response?.data || {};
    const photos = Array.isArray(data.photos) ? data.photos : Array.isArray(data.items) ? data.items : [];
    return { photos, nextCursor: data.nextCursor || data.next_cursor || null, hidden: null };
  } catch (error) {
    if (error?.response?.status === 403) {
      return { photos: [], nextCursor: null, hidden: error.response.data?.error || 'forbidden' };
    }
    throw error;
  }
}

// ---- Post-upload vote (sent from the upload queue, FE-CAMERA) ----
// Same body as voteGlobalDuel. Throws on network/5xx errors so the queue retries; any other
// HTTP answer (200 incl. {counted:false}, or a 4xx like an expired token) means "done".
export async function submitPostUploadVote({ token, winnerPhotoId, loserPhotoId }) {
  try {
    const response = await apiPost(
      '/vote_duel_global',
      { winnerPhotoId, loserPhotoId, voteToken: token },
      VOTE_WALLET_CONFIG
    );
    return response?.data || { ok: true };
  } catch (error) {
    const status = error?.response?.status;
    if (status && status < 500) {
      return { ok: false, counted: false, error: error.response.data?.error || `http_${status}` };
    }
    throw error;
  }
}
