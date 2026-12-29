// Quest deck data layer: session caches, ranked-quest disk cache, pin -> card normalization and tag helpers.
// Extracted from app/(tabs)/active_challenges.jsx unchanged so the screen file stays about behavior and layout.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';

import { fetchSavedQuests } from '@/lib/api';
import { readPinCommentsCache } from '@/lib/pinChallengeCache';
import { getTopRankedPhotoComment } from '@/lib/photoCommentRanking';

export const STACK_DEPTH = 3;
export const SESSION_CHALLENGE_CACHE = {
  uid: null,
  all: null,
  saved: null,
};
export const SESSION_CHALLENGE_CANONICAL_CACHE = {
  uid: null,
  all: null,
};
export const SESSION_SAVED_PIN_IDS = new Set();
// Saved-ness is shared by the Quests deck and the quest page. `savedLoaded` = SESSION_SAVED_PIN_IDS holds the
// whole list (the quest page loads it once instead of per quest); listeners hear changes made elsewhere.
let savedLoaded = false;
const savedListeners = new Set();

export async function isQuestSaved(pinId) {
  if (!pinId) return false;
  if (SESSION_SAVED_PIN_IDS.has(pinId)) return true;
  if (!savedLoaded) {
    const items = await fetchSavedQuests({ limit: 300 });
    items.forEach((item) => { if (item?._id) SESSION_SAVED_PIN_IDS.add(String(item._id)); });
    savedLoaded = true;
  }
  return SESSION_SAVED_PIN_IDS.has(pinId);
}

// A quest was saved/unsaved outside the deck (the quest page): keep the session caches in step and tell the deck.
export function setQuestSaved(pinId, saved) {
  if (!pinId) return;
  if (saved) SESSION_SAVED_PIN_IDS.add(pinId);
  else SESSION_SAVED_PIN_IDS.delete(pinId);
  const mark = (items) => (Array.isArray(items)
    ? items.map((item) => (item?.pinId === pinId ? { ...item, isSaved: saved } : item))
    : items);
  SESSION_CHALLENGE_CACHE.all = mark(SESSION_CHALLENGE_CACHE.all);
  SESSION_CHALLENGE_CANONICAL_CACHE.all = mark(SESSION_CHALLENGE_CANONICAL_CACHE.all);
  SESSION_CHALLENGE_CACHE.saved = null; // the saved queue reloads next time it opens
  savedListeners.forEach((listener) => listener(pinId, saved));
}

export function subscribeQuestSaved(listener) {
  savedListeners.add(listener);
  return () => savedListeners.delete(listener);
}
export const SESSION_DEFERRED_CHALLENGE_PIN_IDS = [];
// Quests the user reported this session: hidden from the deck right away and on every refetch.
export const SESSION_HIDDEN_PIN_IDS = new Set();

export function hideQuestForSession(pinId) {
  if (!pinId) return;
  SESSION_HIDDEN_PIN_IDS.add(pinId);
  const strip = (items) => (Array.isArray(items) ? items.filter((item) => item?.pinId !== pinId) : items);
  SESSION_CHALLENGE_CACHE.all = strip(SESSION_CHALLENGE_CACHE.all);
  SESSION_CHALLENGE_CACHE.saved = strip(SESSION_CHALLENGE_CACHE.saved);
  SESSION_CHALLENGE_CANONICAL_CACHE.all = strip(SESSION_CHALLENGE_CANONICAL_CACHE.all);
}

export function withoutHiddenQuests(items) {
  return Array.isArray(items) ? items.filter((item) => !SESSION_HIDDEN_PIN_IDS.has(item?.pinId)) : items;
}

// Quests a friend challenged you to go first (an invitation, not a suggestion) until you join or decline.
// Quests you skipped this session (deferred) stay at the back. Stable otherwise.
// A new user's first side quest goes before all of them.
export function pinChallengedFirst(items, deferredPinIds = []) {
  if (!Array.isArray(items)) return items;
  const isPinned = (item) => !!item?.challengeBanner && !deferredPinIds.includes(item.pinId);
  const isFirst = (item) => item?.firstQuest === true && !deferredPinIds.includes(item.pinId);
  if (!items.some((item) => isPinned(item) || isFirst(item))) return items;
  return [
    ...items.filter(isFirst),
    ...items.filter((item) => isPinned(item) && !isFirst(item)),
    ...items.filter((item) => !isPinned(item) && !isFirst(item)),
  ];
}
const rankedQuestCacheKey = (uid) => `ranked_quests_cache_${uid}`;
const QUEST_IMAGE_PREFETCH_LIMIT = 6;
const NEW_QUEST_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
export const STORED_QUEST_TAGS = [
  { id: 'common', label: 'Popular' },
  { id: 'crazy', label: 'Crazy' },
  { id: 'social', label: 'Social' },
  { id: 'fitness', label: 'Fitness' },
  { id: 'nature', label: 'Nature' },
  { id: 'food', label: 'Food' },
  { id: 'travel', label: 'Travel' },
  { id: 'misc', label: 'Misc' },
];
const STORED_QUEST_TAG_SET = new Set(STORED_QUEST_TAGS.map((tag) => tag.id));
export const QUEST_TAG_LABEL_BY_ID = STORED_QUEST_TAGS.reduce((labels, tag) => {
  labels[tag.id] = tag.label;
  return labels;
}, { new: 'New' });
export const QUEST_FILTERS = [
  { id: 'all', label: 'All', type: 'all' },
  { id: 'new', label: 'New', type: 'new' },
  ...STORED_QUEST_TAGS.map((tag) => ({ ...tag, type: 'tag' })),
];
export const QUEST_SCOPES = [
  { id: 'friends', label: 'Friends' },
  { id: 'explore', label: 'Explore' },
  { id: 'daily', label: 'Daily' },
];
const ADMIN_UIDS = String(process.env.EXPO_PUBLIC_ADMIN_UIDS || process.env.EXPO_PUBLIC_ADMIN_UID || '')
  .split(',')
  .map((uid) => uid.trim())
  .filter(Boolean);

export function resetSessionChallengeCache(uid) {
  const normalizedUid = uid || null;
  if (SESSION_CHALLENGE_CACHE.uid === normalizedUid) {
    return;
  }

  SESSION_CHALLENGE_CACHE.uid = normalizedUid;
  SESSION_CHALLENGE_CACHE.all = null;
  SESSION_CHALLENGE_CACHE.saved = null;
  SESSION_CHALLENGE_CANONICAL_CACHE.uid = normalizedUid;
  SESSION_CHALLENGE_CANONICAL_CACHE.all = null;
  SESSION_SAVED_PIN_IDS.clear();
  savedLoaded = false;
  SESSION_DEFERRED_CHALLENGE_PIN_IDS.length = 0;
  SESSION_HIDDEN_PIN_IDS.clear();
}

// Offline only when the device has no connection at all. NetInfo's `isInternetReachable` is deliberately
// ignored: it comes from a periodic probe of a third-party URL (clients3.google.com by default), which
// times out or is blocked on VPN/proxy/restricted networks and then reports "unreachable" while our own
// backend works fine (the false "Offline" banner).
export function isOfflineState(state) {
  return state?.isConnected === false;
}

export function isAdminUid(uid) {
  return !!uid && ADMIN_UIDS.includes(uid);
}

export function prefetchChallengeTeaserPhotos(challengeItems) {
  if (!Array.isArray(challengeItems) || challengeItems.length === 0) {
    return;
  }

  const teaserUrls = Array.from(new Set(
    challengeItems
      .map((challenge) => (typeof challenge?.teaserPhoto === 'string' ? challenge.teaserPhoto : null))
      .filter(Boolean)
  )).slice(0, QUEST_IMAGE_PREFETCH_LIMIT);

  for (const url of teaserUrls) {
    Image.prefetch(url).catch((error) => {
      console.warn('Failed to prefetch quest teaser photo', error);
    });
  }
}

export async function readRankedQuestCache(uid) {
  if (!uid) {
    return { challenges: null, hadCache: false };
  }

  try {
    const raw = await AsyncStorage.getItem(rankedQuestCacheKey(uid));
    if (!raw) {
      return { challenges: null, hadCache: false };
    }

    const parsed = JSON.parse(raw);
    const challenges = Array.isArray(parsed?.challenges)
      ? parsed.challenges.map(normalizeCachedChallenge).filter(Boolean)
      : null;
    if (!challenges) {
      return { challenges: null, hadCache: false };
    }

    return { challenges, hadCache: true };
  } catch (error) {
    console.warn('Failed to read ranked quests cache', error);
    return { challenges: null, hadCache: false };
  }
}

export async function writeRankedQuestCache(uid, challenges) {
  if (!uid || !Array.isArray(challenges)) {
    return;
  }

  try {
    await AsyncStorage.setItem(
      rankedQuestCacheKey(uid),
      JSON.stringify({
        challenges,
        fetchedAt: Date.now(),
      })
    );
  } catch (error) {
    console.warn('Failed to write ranked quests cache', error);
  }
}

// A photo queued to a challenged quest completes its challenge (see lib/challengeCompletion.js).
export function clearChallengeBanners(items, pinIds) {
  if (!Array.isArray(items) || !items.some((c) => c?.challengeBanner && pinIds.has(c.pinId))) return items;
  return items.map((c) => (c?.challengeBanner && pinIds.has(c.pinId) ? { ...c, challengeBanner: null } : c));
}

export function moveDeferredChallengeToBack(pinId) {
  if (!pinId) return;
  const existingIndex = SESSION_DEFERRED_CHALLENGE_PIN_IDS.indexOf(pinId);
  if (existingIndex !== -1) {
    SESSION_DEFERRED_CHALLENGE_PIN_IDS.splice(existingIndex, 1);
  }
  SESSION_DEFERRED_CHALLENGE_PIN_IDS.push(pinId);
}

export function mergeRefreshedChallengesWithSessionQueue(
  currentChallenges,
  freshChallenges,
  deferredPinIds = []
) {
  if (!Array.isArray(freshChallenges) || freshChallenges.length === 0) {
    return { challenges: [], deferredPinIds: [] };
  }
  if (!Array.isArray(currentChallenges) || currentChallenges.length === 0) {
    return {
      challenges: freshChallenges,
      deferredPinIds: deferredPinIds.filter(Boolean),
    };
  }

  const freshByPinId = new Map(
    freshChallenges
      .filter((challenge) => challenge?.pinId)
      .map((challenge) => [challenge.pinId, challenge])
  );
  const preservedVisiblePinIds = [];
  const preservedVisiblePinIdSet = new Set();

  currentChallenges.slice(0, STACK_DEPTH).forEach((challenge) => {
    const pinId = challenge?.pinId;
    if (!pinId || preservedVisiblePinIdSet.has(pinId) || !freshByPinId.has(pinId)) {
      return;
    }
    preservedVisiblePinIds.push(pinId);
    preservedVisiblePinIdSet.add(pinId);
  });

  const nextDeferredPinIds = deferredPinIds.filter(
    (pinId, index, array) => (
      !!pinId &&
      array.indexOf(pinId) === index &&
      freshByPinId.has(pinId) &&
      !preservedVisiblePinIdSet.has(pinId)
    )
  );
  const excludedPinIds = new Set([...preservedVisiblePinIds, ...nextDeferredPinIds]);
  const preservedVisibleChallenges = preservedVisiblePinIds.map((pinId) => (
    currentChallenges.find((challenge) => challenge?.pinId === pinId) || freshByPinId.get(pinId)
  )).filter(Boolean);
  const upcomingChallenges = freshChallenges.filter((challenge) => !excludedPinIds.has(challenge?.pinId));
  const deferredChallenges = nextDeferredPinIds
    .map((pinId) => freshByPinId.get(pinId))
    .filter(Boolean);

  return {
    challenges: [...preservedVisibleChallenges, ...upcomingChallenges, ...deferredChallenges],
    deferredPinIds: nextDeferredPinIds,
  };
}

// Moves the daily challenge to position 0 in the array without mutating it.
function normalizeTeaserComment(comment) {
  const text = typeof comment?.text === 'string' ? comment.text.trim() : '';
  if (!text) return null;

  const handle = typeof comment?.created_by_handle === 'string' ? comment.created_by_handle.trim() : '';
  const creatorHandle = handle
    ? (handle.startsWith('@') ? handle : `@${handle}`)
    : null;

  return {
    _id: comment?._id ? String(comment._id) : null,
    text,
    creatorHandle,
    likeCount: Number.isFinite(comment?.like_count) ? comment.like_count : 0,
    createdAt: typeof comment?.createdAt === 'string' ? comment.createdAt : null,
  };
}

function normalizeQuestTags(rawTags, context = 'quest') {
  if (!Array.isArray(rawTags)) {
    return [];
  }

  const normalizedTags = [];
  const strippedTags = [];
  const seenTags = new Set();
  const seenStrippedTags = new Set();

  rawTags.forEach((rawTag) => {
    const normalized = typeof rawTag === 'string' ? rawTag.trim().toLowerCase() : '';
    if (!normalized || !STORED_QUEST_TAG_SET.has(normalized)) {
      const warningValue = normalized || String(rawTag);
      if (!seenStrippedTags.has(warningValue)) {
        strippedTags.push(warningValue);
        seenStrippedTags.add(warningValue);
      }
      return;
    }
    if (!seenTags.has(normalized)) {
      normalizedTags.push(normalized);
      seenTags.add(normalized);
    }
  });

  if (strippedTags.length) {
    console.warn('[quest_tags] stripped unknown quest tags on client', {
      context,
      strippedTags,
    });
  }

  return normalizedTags;
}

function parseQuestCreatedAtMs(createdAt) {
  if (!createdAt) {
    return 0;
  }
  if (createdAt instanceof Date) {
    const timestamp = createdAt.getTime();
    return Number.isFinite(timestamp) ? timestamp : 0;
  }
  const timestamp = Date.parse(createdAt);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

export function isNewQuest(challenge, nowMs = Date.now()) {
  return Number.isFinite(challenge?.createdAtMs)
    && challenge.createdAtMs >= nowMs - NEW_QUEST_WINDOW_MS;
}

export function getQuestDisplayTagIds(challenge, nowMs = Date.now()) {
  const displayTags = [];
  if (isNewQuest(challenge, nowMs)) {
    displayTags.push('new');
  }
  if (Array.isArray(challenge?.tags)) {
    challenge.tags.forEach((tag) => {
      if (!displayTags.includes(tag)) {
        displayTags.push(tag);
      }
    });
  }
  return displayTags;
}

function normalizeCachedChallenge(challenge) {
  if (!challenge || typeof challenge !== 'object') {
    return null;
  }

  const createdAtMs = Number.isFinite(challenge?.createdAtMs)
    ? challenge.createdAtMs
    : parseQuestCreatedAtMs(challenge?.createdAt);

  return {
    ...challenge,
    tags: normalizeQuestTags(challenge?.tags, challenge?.pinId || 'cached quest'),
    createdAt: challenge?.createdAt || null,
    createdAtMs,
  };
}

export function formatFriendParticipationLabel(count) {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count === 1 ? '1 friend' : `${count} friends`;
}

export async function overlayCachedTeaserComments(challengeItems) {
  if (!Array.isArray(challengeItems) || challengeItems.length === 0) {
    return [];
  }

  const teaserPhotoIds = Array.from(new Set(
    challengeItems
      .map((challenge) => challenge?.teaserPhotoId)
      .filter(Boolean)
  ));
  if (teaserPhotoIds.length === 0) {
    return challengeItems;
  }

  const cacheEntries = await Promise.all(
    teaserPhotoIds.map(async (photoId) => ([
      photoId,
      await readPinCommentsCache(photoId, { ttlMs: Number.MAX_SAFE_INTEGER }),
    ]))
  );

  const topCommentByPhotoId = new Map();
  for (const [photoId, cacheEntry] of cacheEntries) {
    const cachedComments = Array.isArray(cacheEntry?.comments) ? cacheEntry.comments : [];
    const cachedTopComment = normalizeTeaserComment(getTopRankedPhotoComment(cachedComments));
    if (cachedTopComment) {
      topCommentByPhotoId.set(photoId, cachedTopComment);
      continue;
    }
    if (cacheEntry?.hadCache === true && cacheEntry?.isFresh === true) {
      topCommentByPhotoId.set(photoId, null);
    }
  }

  if (topCommentByPhotoId.size === 0) {
    return challengeItems;
  }

  return challengeItems.map((challenge) => {
    if (!challenge?.teaserPhotoId || !topCommentByPhotoId.has(challenge.teaserPhotoId)) {
      return challenge;
    }
    return {
      ...challenge,
      teaserTopComment: topCommentByPhotoId.get(challenge.teaserPhotoId),
    };
  });
}

export function normalizeChallengePin(pin, index, { isSaved = false } = {}) {
  const pinId = pin?._id ? String(pin._id) : `challenge-${index}`;
  const prompt = typeof pin?.message === 'string' && pin.message.trim()
    ? pin.message.trim()
    : 'Untitled challenge';
  const handle = typeof pin?.created_by_handle === 'string' && pin.created_by_handle.trim()
    ? pin.created_by_handle.trim()
    : 'anon';
  const creatorName = typeof pin?.created_by_name === 'string' && pin.created_by_name.trim()
    ? pin.created_by_name.trim()
    : 'Anonymous';
  const uploadsCount = Number.isFinite(pin?.photo_count) ? Math.max(0, pin.photo_count) : 0;
  const teaserPhoto = typeof pin?.top_global_photo?.file_url === 'string' && pin.top_global_photo.file_url
    ? pin.top_global_photo.file_url
    : typeof pin?.most_recent_photo_url === 'string' && pin.most_recent_photo_url
      ? pin.most_recent_photo_url
    : null;
  // Small thumbnail shown as a placeholder while the full teaser loads.
  const teaserThumb = typeof pin?.top_global_photo?.thumb_url === 'string' && pin.top_global_photo.thumb_url
    ? pin.top_global_photo.thumb_url
    : null;
  const teaserPhotoId = pin?.top_global_photo?.photo_id ? String(pin.top_global_photo.photo_id) : null;
  const creatorHandleRaw = handle.startsWith('@') ? handle.slice(1) : handle;
  const featuredHandle = typeof pin?.top_global_photo?.created_by_handle === 'string' && pin.top_global_photo.created_by_handle.trim()
    ? pin.top_global_photo.created_by_handle.trim()
    : handle;
  const featuredPhotoHandleRaw = featuredHandle.startsWith('@') ? featuredHandle.slice(1) : featuredHandle;
  const friendParticipantCount = Number.isFinite(pin?.friend_participant_count)
    ? Math.max(0, pin.friend_participant_count)
    : 0;
  const isFriendPin = !!pin?.is_friend_pin;
  const creatorUid = typeof pin?.created_by === 'string' && pin.created_by ? pin.created_by : null;
  const teaserTopComment = teaserPhotoId
    ? normalizeTeaserComment(pin?.top_global_photo?.top_comment)
    : null;
  const tags = normalizeQuestTags(pin?.tags, pinId);
  const createdAtMs = parseQuestCreatedAtMs(pin?.createdAt);
  const rawBanner = pin?.challenge_banner;
  const challengeBanner = rawBanner && rawBanner.challenge_id
    ? {
        challengeId: String(rawBanner.challenge_id),
        senderUid: typeof rawBanner.sender_uid === 'string' ? rawBanner.sender_uid : null,
        senderHandle: typeof rawBanner.sender_handle === 'string' && rawBanner.sender_handle
          ? rawBanner.sender_handle
          : null,
        // Completing it would also be the viewer's first photo here (+1 vote, see lib/challengeCompletion.js).
        firstUpload: pin?.viewer_has_uploaded === false,
      }
    : null;

  return {
    pinId,
    prompt,
    creatorHandle: `@${creatorHandleRaw}`,
    creatorHandleRaw,
    creatorUid,
    featuredPhotoHandle: `@${featuredPhotoHandleRaw}`,
    creatorName,
    uploadsCount,
    teaserPhoto,
    teaserThumb,
    teaserPhotoId,
    teaserTopComment,
    friendParticipantCount,
    isFriendPin,
    tags,
    createdAt: pin?.createdAt || null,
    createdAtMs,
    isSaved,
    challengeBanner,
    ...(pin?.first_quest === true ? { firstQuest: true } : null), // new users only
  };
}
