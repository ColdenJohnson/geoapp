// Friends feed store (GET /feed), kept outside React context so feed updates only re-render the
// feed. Cache-first: the first page is persisted per uid and shown immediately, then refreshed
// in the background (stale-while-revalidate).
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';

import { declineQuestChallenge, fetchDailyFeedItems, fetchFeed, reportFeedViews } from '@/lib/api';
import { showGlobalToast } from '@/lib/globalToast';
import { applyCommentAdded, applyCommentEdited, applyCommentRemoved, applyReactionChange, makeLocalComment, sendComment, sendReaction } from '@/lib/social';

export const FEED_PAGE_SIZE = 15;
const FEED_TTL_MS = 2 * 60 * 1000;
const VIEWS_FLUSH_MS = 3000; // batch views for this long before sending
const VIEWS_BATCH_MAX = 200; // server limit per request
const MAX_EMPTY_PAGES = 5; // pages in a row without anything new before giving up until the next scroll
const SETTLE_WAIT_MS = 1500; // longest a page request waits for unsent views, or an unlock for its photos

export function feedCacheKey(uid) {
  return `feed_cache_v1_${uid}`;
}

export function feedViewsKey(uid) {
  return `feed_views_pending_${uid}`;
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
  switching: false, // loading the other half of the "all caught up" line (switchFeedPath)
  switched: false, // it was used since the last refresh
  fetchedAt: null, // last successful network fetch of page 1
  error: false, // last page-1 fetch failed (the UI offers a retry when there's nothing to show)
});

let state = EMPTY_STATE;
let hydratePromise = null;
let refreshPromise = null;
let replaceRequested = false; // also covers a pull while a background refresh is already under way
// Challenges completed/declined on this device this session. A refresh that was in flight (or an upload that
// is still queued) must not bring them back; an id is forgotten once the server stops returning it.
const closedChallengeIds = new Set();
// Views: `sentViews` were reported this session, `pendingViews` still have to be (persisted, so views from an
// offline or killed session aren't lost and those suggestions don't come back).
const sentViews = new Set();
const pendingViews = new Set();
let viewsTimer = null;
let viewsPromise = null;
// Item ids seen since the last refresh. What a switch throws away unseen may come back; what was seen may not.
const sessionSeen = new Set();
let onScreenIds = []; // item ids on screen when last reported (setFeedOnScreen); stays while another screen is on top
let pageRequest = 0; // the page request that may still change the list; newer ones and refreshes cancel it
const listeners = new Set();

function setState(patch) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function clearViews() {
  globalThis.clearTimeout(viewsTimer);
  viewsTimer = null;
  viewsPromise = null;
  sentViews.clear();
  pendingViews.clear();
  sessionSeen.clear();
  onScreenIds = [];
  replaceRequested = false;
  pageRequest += 1;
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

// The "all caught up on friends' posts" line, and the mark where older posts start when they were asked for at the end.
export const isFeedLine = (item) => item?.type === 'caught_up' || item?.type === 'older_start';
const findLine = (items) => items.findIndex((item) => item?.type === 'caught_up');

function mergeItems(existing, incoming) {
  const seen = new Set([...existing.map((item) => String(item?.id)), ...sessionSeen]);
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
    clearViews();
    closedChallengeIds.clear();
    state = EMPTY_STATE;
    hydratePromise = null;
    refreshPromise = null;
    listeners.forEach((listener) => listener());
    return Promise.resolve();
  }
  if (state.uid === uid && hydratePromise) return hydratePromise;

  clearViews();
  closedChallengeIds.clear();
  state = { ...EMPTY_STATE, uid };
  refreshPromise = null;
  listeners.forEach((listener) => listener());
  hydratePromise = (async () => {
    try {
      const [raw, unsent] = await Promise.all([
        AsyncStorage.getItem(feedCacheKey(uid)),
        AsyncStorage.getItem(feedViewsKey(uid)),
      ]);
      if (state.uid === uid && unsent) JSON.parse(unsent).forEach((id) => pendingViews.add(id));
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

function persistViews(uid) {
  AsyncStorage.setItem(feedViewsKey(uid), JSON.stringify([...pendingViews])).catch(() => {});
}

// The user really saw this item (see hooks/useSeenItems). Sent in batches; each item once per session.
// Locked daily cards don't count: the photo behind them is still new.
export function markFeedSeen(itemId) {
  const item = findItem(itemId);
  if (!state.uid || !item || item.type === 'daily_locked' || isFeedLine(item)) return;
  sessionSeen.add(itemId);
  if (sentViews.has(itemId) || pendingViews.has(itemId)) return;
  pendingViews.add(itemId);
  persistViews(state.uid);
  if (!viewsTimer) viewsTimer = globalThis.setTimeout(flushFeedViews, VIEWS_FLUSH_MS);
}

// Send the views collected so far. On failure they stay pending for the next flush.
export function flushFeedViews() {
  globalThis.clearTimeout(viewsTimer);
  viewsTimer = null;
  const { uid } = state;
  if (!uid || !pendingViews.size) return viewsPromise || Promise.resolve();
  if (viewsPromise) return viewsPromise;
  const ids = [...pendingViews].slice(0, VIEWS_BATCH_MAX);
  const sending = reportFeedViews(ids)
    .then(() => {
      if (state.uid !== uid) return;
      ids.forEach((id) => { pendingViews.delete(id); sentViews.add(id); });
      persistViews(uid);
      if (pendingViews.size && !viewsTimer) viewsTimer = globalThis.setTimeout(flushFeedViews, VIEWS_FLUSH_MS);
    })
    .catch((error) => console.warn('Failed to report feed views', error))
    .finally(() => { if (viewsPromise === sending) viewsPromise = null; });
  viewsPromise = sending;
  return sending;
}

const hasUnsentViews = () => pendingViews.size > 0 || viewsPromise != null;

// Before asking for a page: let the server know what was seen, but never hold the feed up for it.
function settleViews() {
  return Promise.race([flushFeedViews(), new Promise((resolve) => { globalThis.setTimeout(resolve, SETTLE_WAIT_MS); })]);
}

export function setFeedOnScreen(ids) {
  if (ids.length) onScreenIds = ids;
}

// Fetch page 1 in the background and replace the list. Skips if fresh unless forced. Only `replace` (the user pulled
// to refresh, or starts over at the top) may move or take away what's on screen.
export function refreshFeed({ force = false, replace = false } = {}) {
  const { uid } = state;
  if (!uid) return Promise.resolve(null);
  if (replace) replaceRequested = true;
  if (refreshPromise) return refreshPromise;
  if (!force && !replace && Number.isFinite(state.fetchedAt) && Date.now() - state.fetchedAt < FEED_TTL_MS) {
    return Promise.resolve(state);
  }

  setState({ loading: true });
  refreshPromise = (async () => {
    try {
      if (hasUnsentViews()) await settleViews();
      const page = await fetchFeed({ limit: FEED_PAGE_SIZE });
      if (state.uid !== uid) return null;
      const serverIds = new Set(page.pendingChallenges.map((ch) => ch?.id));
      for (const id of closedChallengeIds) if (!serverIds.has(id)) closedChallengeIds.delete(id);
      page.pendingChallenges = page.pendingChallenges.filter((ch) => !closedChallengeIds.has(ch?.id));
      const onScreen = replaceRequested ? [] : state.items.filter((item) => onScreenIds.includes(item?.id));
      const fresh = new Map(page.items.map((item) => [item.id, item]));
      // Not the line: its cursors belong to the list it is in.
      const updated = (items) => items.map((item) => (isFeedLine(item) ? item : fresh.get(item?.id) || item));
      if (onScreen.length && onScreen[0] !== state.items[0]) {
        // Further down: the list stays, brought up to date. fetchedAt too, so that it's still replaced after a while.
        setState({
          items: updated(state.items),
          pendingChallenges: page.pendingChallenges,
          suggestions: page.suggestions,
          fetchedAt: state.fetchedAt ?? Date.now(),
          error: false,
        });
        return state;
      }
      sessionSeen.clear();
      onScreenIds = [];
      // At the top, about to lose a card they're looking at (a suggestion goes once seen): it stays above the new page.
      const keep = onScreen.filter((item) => !isFeedLine(item));
      page.items = mergeItems(keep.every((item) => fresh.has(item.id)) ? [] : updated(keep), page.items);
      pageRequest += 1;
      setState({
        items: page.items,
        loadingMore: false,
        switching: false,
        switched: false,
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
      if (state.uid === uid) {
        setState({ loading: false });
        replaceRequested = false;
      }
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

// `keep()` (the items to continue after) + the next page that has anything new. Null if the list moved on meanwhile.
async function fetchNext(cursor, keep) {
  pageRequest += 1;
  const request = pageRequest;
  if (hasUnsentViews()) await settleViews();
  let next = cursor;
  for (let i = 0; i < MAX_EMPTY_PAGES && next; i += 1) {
    const page = await fetchFeed({ cursor: next, limit: FEED_PAGE_SIZE });
    if (request !== pageRequest) return null;
    next = page.nextCursor;
    const kept = keep();
    const items = mergeItems(kept, page.items);
    if (items !== kept) return { items, nextCursor: next };
  }
  return { items: keep(), nextCursor: next };
}

export async function loadMoreFeed() {
  const { uid, nextCursor, loadingMore, loading, switching } = state;
  if (!uid || !nextCursor || loadingMore || loading || switching) return null;
  setState({ loadingMore: true });
  try {
    const next = await fetchNext(nextCursor, () => state.items);
    if (next) setState({ ...next, loadingMore: false });
    return next;
  } catch (error) {
    console.warn('Failed to load more feed', error);
    if (state.uid === uid) setState({ loadingMore: false });
    return null;
  }
}

// Below the "all caught up" line: suggestions only, or (`older`) friends' older posts mixed with suggestions.
// The old rows stay until the new ones are there, so the list never shrinks under the user.
// `atEnd`: asked for at the end of the suggestions; older posts go below them instead of replacing them.
// Returns false if it couldn't load (nothing changed).
export async function switchFeedPath(older, { atEnd = false } = {}) {
  if (state.switching) return true;
  setState({ switching: true, loadingMore: false });
  pageRequest += 1; // a page still loading belongs to the other path
  try {
    await refreshPromise; // it's about to replace the list
    const line = state.items[findLine(state.items)];
    const cursor = older ? line?.older_cursor : line?.suggested_cursor;
    if (!cursor) return true;
    setState({ switching: true });
    const next = await fetchNext(cursor, () => (atEnd
      ? [...state.items, { id: 'older_start', type: 'older_start' }]
      : [...state.items.slice(0, findLine(state.items)), { ...line, older }]));
    if (next) setState({ ...next, switched: true });
    return true;
  } catch (error) {
    console.warn('Failed to switch the feed', error);
    return false;
  } finally {
    setState({ switching: false });
  }
}

// Undo of `atEnd`: the feed ends after the suggestions again.
export function hideOlderPosts() {
  pageRequest += 1;
  setState({ items: state.items.slice(0, state.items.findIndex((item) => item.type === 'older_start')), nextCursor: null, loadingMore: false });
}

// Today's daily quest was just submitted: swap friends' locked cards for the real ones where they are (same ids),
// so they expand in place and the list doesn't jump. Called by the upload queue.
export async function unlockDailyItems() {
  await refreshPromise; // a refresh asked before the submit landed would bring the locked cards back
  const { uid } = state;
  const isLocked = (item) => item?.type === 'daily_locked';
  if (!uid || !state.items.some(isLocked)) return;
  try {
    const unlocked = new Map((await fetchDailyFeedItems()).filter((item) => !isLocked(item)).map((item) => [item.id, item]));
    // Have the photos ready (briefly) so the cards open onto a picture, not a blank.
    await Promise.race([
      Promise.all([...unlocked.values()].slice(0, 3).map((item) => Image.prefetch(feedPhotoUrl(item)).catch(() => {}))),
      new Promise((resolve) => { globalThis.setTimeout(resolve, SETTLE_WAIT_MS); }),
    ]);
    if (state.uid !== uid) return;
    setState({ items: state.items.map((item) => (isLocked(item) && unlocked.get(item.id)) || item) });
    persistFirstPage();
  } catch (error) {
    console.warn('Failed to unlock daily quest cards', error);
    if (state.uid === uid) refreshFeed({ force: true });
  }
}

// Local removals also rewrite the cached first page so they don't reappear on next open.
function persistFirstPage() {
  const { uid, items, pendingChallenges, suggestions, firstPageCursor, switched } = state;
  if (!uid) return;
  const page = { items: items.slice(0, FEED_PAGE_SIZE), pendingChallenges, suggestions, nextCursor: firstPageCursor };
  const at = findLine(page.items);
  if (switched && at >= 0) { // the choice isn't kept: the next session goes on from the line with suggestions
    const line = { ...page.items[at], older: false };
    page.items = [...page.items.slice(0, at), line];
    page.nextCursor = line.suggested_cursor;
  }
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
