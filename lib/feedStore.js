// Friends feed store (GET /feed), kept outside React context so feed updates only re-render the
// feed. Cache-first: the first page is persisted per uid and shown immediately, then refreshed
// in the background (stale-while-revalidate).
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';

import { declineQuestChallenge, fetchFeed } from '@/lib/api';
import { showGlobalToast } from '@/lib/globalToast';
import { applyCommentAdded, applyCommentEdited, applyCommentRemoved, applyReactionChange, makeLocalComment, sendComment, sendReaction } from '@/lib/social';

export const FEED_PAGE_SIZE = 15;
const FEED_TTL_MS = 2 * 60 * 1000;

export function feedCacheKey(uid) {
  return `feed_cache_v1_${uid}`;
}

const EMPTY_STATE = Object.freeze({
  uid: null,
  items: [],
  pendingChallenges: [],
  suggestions: [],
  nextCursor: null,
  firstPageCursor: null, // cursor after page 1, for re-persisting the cached first page
  hydrated: false, // cache read finished (with or without data)
  loading: false, // first-page request in flight
  loadingMore: false,
  fetchedAt: null, // last successful network fetch of page 1
  error: false, // last page-1 fetch failed (the UI offers a retry when there's nothing to show)
});

let state = EMPTY_STATE;
let hydratePromise = null;
let refreshPromise = null;
// Challenges completed/declined on this device this session. A refresh that was in flight (or an upload that
// is still queued) must not bring them back; an id is forgotten once the server stops returning it.
const closedChallengeIds = new Set();
const listeners = new Set();

function setState(patch) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getFeedState() {
  return state;
}

export function subscribeFeed(listener) {
  return subscribe(listener);
}

export function useFeed() {
  return useSyncExternalStore(subscribe, getFeedState, getFeedState);
}

// True only once we know there are no feed items: never while the first load is still pending.
// Not gated on `loading`: a later focus refresh must not swap the empty state back into a skeleton.
export function isFeedSettledEmpty(feed) {
  return Boolean(
    feed.hydrated
    && Number.isFinite(feed.fetchedAt)
    && feed.items.length === 0
  );
}

// The first load failed and there's nothing cached to show: render a retry, not a skeleton.
export function isFeedFailedEmpty(feed) {
  return Boolean(feed.hydrated && !feed.loading && feed.error && feed.items.length === 0);
}

function mergeItems(existing, incoming) {
  const seen = new Set(existing.map((item) => String(item?.id)));
  const appended = incoming.filter((item) => {
    const key = item?.id != null ? String(item.id) : null;
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return appended.length ? [...existing, ...appended] : existing;
}

export function feedPhotoUrl(item) {
  return item?.photo?.file_url || item?.photo?.thumb_url || null;
}

export function prefetchFeedImages(items) {
  for (const item of items || []) {
    const url = feedPhotoUrl(item);
    if (url) Image.prefetch(url).catch(() => {});
  }
}

// Switch to a user and render their cached first page. Safe to call repeatedly.
export function hydrateFeed(uid) {
  if (!uid) {
    closedChallengeIds.clear();
    state = EMPTY_STATE;
    hydratePromise = null;
    refreshPromise = null;
    listeners.forEach((listener) => listener());
    return Promise.resolve();
  }
  if (state.uid === uid && hydratePromise) return hydratePromise;

  closedChallengeIds.clear();
  state = { ...EMPTY_STATE, uid };
  refreshPromise = null;
  listeners.forEach((listener) => listener());
  hydratePromise = (async () => {
    try {
      const raw = await AsyncStorage.getItem(feedCacheKey(uid));
      const cached = raw ? JSON.parse(raw) : null;
      // A network page that already arrived is fresher than the cache.
      if (state.uid !== uid || Number.isFinite(state.fetchedAt)) return;
      if (cached && Array.isArray(cached.items)) {
        setState({
          items: cached.items,
          pendingChallenges: Array.isArray(cached.pendingChallenges) ? cached.pendingChallenges : [],
          suggestions: Array.isArray(cached.suggestions) ? cached.suggestions : [],
          nextCursor: cached.nextCursor || null,
          firstPageCursor: cached.nextCursor || null,
        });
        prefetchFeedImages(cached.items.slice(0, 3));
      }
    } catch (error) {
      console.warn('Failed to read feed cache', error);
    } finally {
      if (state.uid === uid) setState({ hydrated: true });
    }
  })();
  return hydratePromise;
}

// Fetch page 1 in the background and replace the list. Skips if fresh unless forced.
export function refreshFeed({ force = false } = {}) {
  const { uid } = state;
  if (!uid) return Promise.resolve(null);
  if (refreshPromise) return refreshPromise;
  if (!force && Number.isFinite(state.fetchedAt) && Date.now() - state.fetchedAt < FEED_TTL_MS) {
    return Promise.resolve(state);
  }

  setState({ loading: true });
  refreshPromise = (async () => {
    try {
      const page = await fetchFeed({ limit: FEED_PAGE_SIZE });
      if (state.uid !== uid) return null;
      const serverIds = new Set(page.pendingChallenges.map((ch) => ch?.id));
      for (const id of closedChallengeIds) if (!serverIds.has(id)) closedChallengeIds.delete(id);
      page.pendingChallenges = page.pendingChallenges.filter((ch) => !closedChallengeIds.has(ch?.id));
      setState({
        items: page.items,
        pendingChallenges: page.pendingChallenges,
        suggestions: page.suggestions,
        nextCursor: page.nextCursor,
        firstPageCursor: page.nextCursor,
        fetchedAt: Date.now(),
        hydrated: true,
        error: false,
      });
      prefetchFeedImages(page.items.slice(0, 3));
      AsyncStorage.setItem(feedCacheKey(uid), JSON.stringify(page)).catch((error) => {
        console.warn('Failed to write feed cache', error);
      });
      return state;
    } catch (error) {
      console.warn('Failed to refresh feed', error);
      if (state.uid === uid) setState({ error: true });
      return null;
    } finally {
      if (state.uid === uid) setState({ loading: false });
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export async function loadMoreFeed() {
  const { uid, nextCursor, loadingMore, loading } = state;
  if (!uid || !nextCursor || loadingMore || loading) return null;
  setState({ loadingMore: true });
  try {
    const page = await fetchFeed({ cursor: nextCursor, limit: FEED_PAGE_SIZE });
    if (state.uid !== uid) return null;
    setState({ items: mergeItems(state.items, page.items), nextCursor: page.nextCursor });
    return page;
  } catch (error) {
    console.warn('Failed to load more feed', error);
    return null;
  } finally {
    if (state.uid === uid) setState({ loadingMore: false });
  }
}

// Local removals also rewrite the cached first page so they don't reappear on next open.
function persistFirstPage() {
  const { uid, items, pendingChallenges, suggestions, firstPageCursor } = state;
  if (!uid) return;
  const page = { items: items.slice(0, FEED_PAGE_SIZE), pendingChallenges, suggestions, nextCursor: firstPageCursor };
  AsyncStorage.setItem(feedCacheKey(uid), JSON.stringify(page)).catch(() => {});
}

export function removePendingChallenge(challengeId) {
  closedChallengeIds.add(challengeId);
  setState({ pendingChallenges: state.pendingChallenges.filter((ch) => ch?.id !== challengeId) });
  persistFirstPage();
}

// Optimistic decline: the row goes at once; if the server refuses, bring it back and say so.
export async function declineChallenge(challengeId) {
  removePendingChallenge(challengeId);
  const result = await declineQuestChallenge(challengeId);
  if (result?.success === false) {
    closedChallengeIds.delete(challengeId);
    showGlobalToast("Couldn't decline the challenge", 2500);
    refreshFeed({ force: true });
  }
}

export function removeFeedSuggestion(uid) {
  setState({ suggestions: state.suggestions.filter((s) => s?.uid !== uid) });
  persistFirstPage();
}

function patchItem(itemId, patch) {
  setState({ items: state.items.map((item) => (item?.id === itemId ? { ...item, ...patch(item) } : item)) });
}

function findItem(itemId) {
  return state.items.find((item) => item?.id === itemId) || null;
}

// The photo viewer reacted to this photo: mirror its reactions into any feed card showing it, so the card
// doesn't count the reaction twice (or miss it) when you come back.
export function setFeedPhotoReactions(photoId, { reactions, my_reaction }) {
  if (!photoId || !state.items.some((item) => String(item?.photo?._id) === String(photoId))) return;
  setState({
    items: state.items.map((item) => (
      String(item?.photo?._id) === String(photoId) ? { ...item, reactions, my_reaction } : item
    )),
  });
  persistFirstPage();
}

// Optimistic reaction on a feed item (emoji, or null to remove). Rolls back if the request fails,
// unless the user has changed their reaction again in the meantime.
export async function reactToFeedItem(itemId, emoji) {
  const item = findItem(itemId);
  const photoId = item?.photo?._id;
  if (!photoId) return false;
  const before = { reactions: item.reactions || [], my_reaction: item.my_reaction || null };
  if (before.my_reaction === (emoji || null)) return true;
  patchItem(itemId, (it) => applyReactionChange(it.reactions, it.my_reaction, emoji));
  const ok = await sendReaction(photoId, emoji);
  if (ok) {
    persistFirstPage();
    return true;
  }
  if (findItem(itemId)?.my_reaction === (emoji || null)) patchItem(itemId, () => before);
  return false;
}

// Optimistic inline comment: shows at once, swapped for the saved comment (or removed) when the request settles.
// `onSaved(result)` gets the full response (stats, achievements); `onFailed()` runs after the rollback.
export async function commentOnFeedItem(itemId, text, me, { onSaved, onFailed } = {}) {
  const item = findItem(itemId);
  const photoId = item?.photo?._id;
  const clean = String(text || '').trim();
  if (!photoId || !clean) return false;
  const local = makeLocalComment(me, clean);
  patchItem(itemId, (it) => ({
    top_comments: applyCommentAdded(it.top_comments, local),
    comment_count: (it.comment_count || 0) + 1,
  }));
  const result = await sendComment(photoId, clean);
  const saved = result?.comment;
  if (saved) {
    onSaved?.(result);
    patchItem(itemId, (it) => ({
      top_comments: (it.top_comments || []).map((c) => (c.id === local.id ? { ...local, id: String(saved._id || saved.id || local.id), pending: false } : c)),
    }));
    persistFirstPage();
    return true;
  }
  patchItem(itemId, (it) => ({
    top_comments: (it.top_comments || []).filter((c) => c.id !== local.id),
    comment_count: Math.max(0, (it.comment_count || 1) - 1),
  }));
  onFailed?.();
  return false;
}

// Reported photo: hide every item showing it (its own post and comments on it) right away.
export function removeFeedPhoto(photoId) {
  if (!photoId || !state.items.some((item) => String(item?.photo?._id) === String(photoId))) return;
  setState({ items: state.items.filter((item) => String(item?.photo?._id) !== String(photoId)) });
  persistFirstPage();
}

// Blocked user: drop their posts, comments, challenges and anything on their photos right away.
export function removeFeedUser(uid) {
  if (!uid) return;
  const isTheirs = (item) => [item?.actor?.uid, item?.photo?.owner?.uid, item?.photo?.created_by].includes(uid);
  setState({
    items: state.items
      .filter((item) => !isTheirs(item))
      .map((item) => ({ ...item, top_comments: (item.top_comments || []).filter((c) => c.uid !== uid) })),
    pendingChallenges: state.pendingChallenges.filter((c) => c?.sender?.uid !== uid),
    suggestions: state.suggestions.filter((s) => s?.uid !== uid),
  });
  persistFirstPage();
}

// The photo viewer edited/deleted a comment: mirror it into any feed card (top_comments, count) and drop
// "commented on" rows of a deleted comment.
export function setFeedCommentEdited(photoId, commentId, text) {
  if (!photoId || !state.items.some((item) => String(item?.photo?._id) === String(photoId))) return;
  setState({
    items: state.items.map((item) => {
      if (String(item?.photo?._id) !== String(photoId)) return item;
      const edited = item.id === `comment:${commentId}` ? { comment_text: text, comment_edited_at: new Date().toISOString() } : {};
      return { ...item, ...edited, top_comments: applyCommentEdited(item.top_comments, commentId, text) };
    }),
  });
  persistFirstPage();
}

export function removeFeedComment(photoId, commentId) {
  if (!photoId || !state.items.some((item) => String(item?.photo?._id) === String(photoId))) return;
  setState({
    items: state.items
      .filter((item) => item?.id !== `comment:${commentId}`)
      .map((item) => {
        if (String(item?.photo?._id) !== String(photoId)) return item;
        return {
          ...item,
          top_comments: applyCommentRemoved(item.top_comments, commentId),
          comment_count: Math.max(0, (item.comment_count || 0) - 1),
        };
      }),
  });
  persistFirstPage();
}
