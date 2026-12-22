// Comment state for the photo viewer: cache-first hydrate, pull-to-refresh, optimistic add and optimistic
// like, all rolled back (with a toast) when the server rejects them.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  createPhotoComment,
  deletePhotoComment,
  editPhotoComment,
  fetchPhotoComments,
  likePhotoComment,
  unlikePhotoComment,
} from '@/lib/api';
import { removeFeedComment, setFeedCommentEdited } from '@/lib/feedStore';
import { readPinCommentsCache, writePinCommentsCache } from '@/lib/pinChallengeCache';

const toTimestamp = (value) => {
  const parsed = value ? new Date(value).getTime() : Number.NaN;
  return Number.isFinite(parsed) ? parsed : 0;
};

export default function usePhotoComments({
  photoId,
  enabled,
  pinId,
  user,
  profile,
  applyUploadResult,
  showToast,
}) {
  const [comments, setComments] = useState([]);
  const [hydrated, setHydrated] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const pendingCommentIdsRef = useRef(new Set());
  const pendingLikeIdsRef = useRef(new Set());
  const revisionRef = useRef(0);
  const commentsRef = useRef([]);
  const isMountedRef = useRef(true);
  const photoIdRef = useRef(null);

  useEffect(() => {
    commentsRef.current = comments;
  }, [comments]);

  useEffect(() => {
    photoIdRef.current = photoId ? String(photoId) : null;
  }, [photoId]);

  useEffect(() => () => {
    isMountedRef.current = false;
  }, []);

  const isViewing = useCallback(
    (id) => isMountedRef.current && photoIdRef.current === String(id),
    []
  );

  const mergeServerCommentsWithPending = useCallback((serverComments, localComments) => {
    const normalizedServerComments = Array.isArray(serverComments) ? serverComments : [];
    const normalizedLocalComments = Array.isArray(localComments) ? localComments : [];
    const nextComments = normalizedServerComments.map((comment) => {
      const commentId = comment?._id ? String(comment._id) : null;
      if (!commentId || !pendingLikeIdsRef.current.has(commentId)) {
        return comment;
      }
      const localComment = normalizedLocalComments.find((item) => String(item?._id) === commentId);
      if (!localComment) {
        return comment;
      }
      return {
        ...comment,
        viewer_has_liked: localComment.viewer_has_liked,
        like_count: localComment.like_count,
      };
    });

    const optimisticComments = normalizedLocalComments.filter((comment) => (
      pendingCommentIdsRef.current.has(String(comment?._id))
    ));

    return [...optimisticComments, ...nextComments];
  }, []);

  const applyCommentsUpdate = useCallback((id, updater, { isDirty = true } = {}) => {
    if (!id) return;
    revisionRef.current += 1;
    setComments((current) => {
      const nextComments = typeof updater === 'function' ? updater(current) : updater;
      const normalizedComments = Array.isArray(nextComments) ? nextComments : [];
      void writePinCommentsCache(id, normalizedComments, { isDirty });
      return normalizedComments;
    });
    setHydrated(true);
  }, []);

  const writeCommentsCacheOnly = useCallback(async (id, updater, { isDirty = false } = {}) => {
    if (!id) return;
    const { comments: cached } = await readPinCommentsCache(id, { ttlMs: Number.MAX_SAFE_INTEGER });
    const nextComments = typeof updater === 'function' ? updater(cached) : updater;
    const normalizedComments = Array.isArray(nextComments) ? nextComments : [];
    await writePinCommentsCache(id, normalizedComments, { isDirty });
  }, []);

  // Applies a rollback/reconcile to the visible list, or only to the cache when the user has moved on.
  const settleComments = useCallback((id, updater, { isDirty = false } = {}) => {
    if (isViewing(id)) {
      applyCommentsUpdate(id, updater, { isDirty });
    } else {
      void writeCommentsCacheOnly(id, updater, { isDirty });
    }
  }, [applyCommentsUpdate, isViewing, writeCommentsCacheOnly]);

  const reconcileComments = useCallback((id, updater) => {
    if (isViewing(id)) {
      revisionRef.current += 1;
      setComments((current) => {
        const nextComments = updater(current);
        void writePinCommentsCache(id, nextComments, {
          isDirty: pendingCommentIdsRef.current.size > 0 || pendingLikeIdsRef.current.size > 0,
        });
        return nextComments;
      });
    } else {
      void writeCommentsCacheOnly(id, updater, { isDirty: false });
    }
  }, [isViewing, writeCommentsCacheOnly]);

  useEffect(() => {
    let cancelled = false;

    if (!photoId || !enabled) {
      setComments([]);
      setHydrated(false);
      return () => {};
    }

    async function hydrateAndLoadComments() {
      const fetchRevision = revisionRef.current;
      const { comments: cachedComments, hadCache } = await readPinCommentsCache(photoId);
      if (hadCache && !cancelled) {
        setComments(Array.isArray(cachedComments) ? cachedComments : []);
        setHydrated(true);
      }
      if (cancelled) return;

      try {
        const items = await fetchPhotoComments(photoId);
        if (cancelled) return;
        if (revisionRef.current !== fetchRevision) {
          return;
        }
        const nextComments = Array.isArray(items) ? items : [];
        setComments(nextComments);
        setHydrated(true);
        await writePinCommentsCache(photoId, nextComments, { isDirty: false });
      } catch (error) {
        console.error('Failed to hydrate comments for photo', photoId, error);
        if (!cancelled) {
          setHydrated(true);
        }
      }
    }

    hydrateAndLoadComments();

    return () => {
      cancelled = true;
    };
  }, [enabled, photoId]);

  const refresh = useCallback(async () => {
    if (!photoId || !enabled) return;
    const fetchRevision = revisionRef.current + 1;
    revisionRef.current = fetchRevision;
    setRefreshing(true);
    try {
      const items = await fetchPhotoComments(photoId);
      if (revisionRef.current !== fetchRevision) {
        return;
      }
      const mergedComments = mergeServerCommentsWithPending(items, commentsRef.current);
      setComments(mergedComments);
      setHydrated(true);
      await writePinCommentsCache(photoId, mergedComments, {
        isDirty: pendingCommentIdsRef.current.size > 0 || pendingLikeIdsRef.current.size > 0,
      });
    } catch (error) {
      console.error('Failed to refresh comments for photo', photoId, error);
    } finally {
      setRefreshing(false);
    }
  }, [enabled, mergeServerCommentsWithPending, photoId]);

  const submit = useCallback((text) => {
    const normalizedText = typeof text === 'string' ? text : '';
    if (!enabled || !photoId || !normalizedText) {
      return;
    }
    const optimisticId = `optimistic-comment-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimisticComment = {
      _id: optimisticId,
      photo_id: photoId,
      pin_id: pinId || null,
      created_by: user?.uid || null,
      created_by_name: profile?.display_name || null,
      created_by_handle: profile?.handle || null,
      created_by_photo_url: profile?.photo_url || null,
      text: normalizedText,
      like_count: 0,
      viewer_has_liked: false,
      createdAt: new Date().toISOString(),
      optimistic: true,
    };
    const rollback = (current) => current.filter((item) => String(item?._id) !== optimisticId);
    pendingCommentIdsRef.current.add(optimisticId);
    applyCommentsUpdate(photoId, (current) => [optimisticComment, ...current], { isDirty: true });

    createPhotoComment(photoId, normalizedText)
      .then((result) => {
        const createdComment = result?.comment || null;
        pendingCommentIdsRef.current.delete(optimisticId);
        if (!createdComment) {
          settleComments(photoId, rollback);
          showToast('Failed to add comment.', 2500);
          return;
        }
        reconcileComments(photoId, (current) => current.map((item) => (
          String(item?._id) === optimisticId ? createdComment : item
        )));
        void applyUploadResult?.(result);
      })
      .catch((error) => {
        console.error('Failed to submit comment optimistically', error);
        pendingCommentIdsRef.current.delete(optimisticId);
        settleComments(photoId, rollback);
        showToast('Failed to add comment.', 2500);
      });
  }, [
    applyCommentsUpdate,
    applyUploadResult,
    enabled,
    photoId,
    pinId,
    profile?.display_name,
    profile?.handle,
    profile?.photo_url,
    reconcileComments,
    settleComments,
    showToast,
    user?.uid,
  ]);

  const toggleLike = useCallback((comment) => {
    const commentId = comment?._id ? String(comment._id) : null;
    if (!commentId || !photoId) return;
    if (pendingLikeIdsRef.current.has(commentId) || pendingCommentIdsRef.current.has(commentId)) return;

    const wasLiked = comment?.viewer_has_liked === true;
    const originalLikeCount = Number.isFinite(comment?.like_count) ? comment.like_count : 0;
    const rollback = (current) => current.map((item) => (
      String(item?._id) === commentId
        ? { ...item, viewer_has_liked: wasLiked, like_count: originalLikeCount }
        : item
    ));
    pendingLikeIdsRef.current.add(commentId);
    applyCommentsUpdate(photoId, (current) => current.map((item) => {
      if (String(item?._id) !== commentId) return item;
      const currentLikeCount = Number.isFinite(item?.like_count) ? item.like_count : 0;
      return {
        ...item,
        viewer_has_liked: !wasLiked,
        like_count: wasLiked ? Math.max(0, currentLikeCount - 1) : currentLikeCount + 1,
      };
    }), { isDirty: true });

    const request = wasLiked ? unlikePhotoComment(commentId) : likePhotoComment(commentId);
    request
      .then((updatedComment) => {
        pendingLikeIdsRef.current.delete(commentId);
        if (!updatedComment) {
          settleComments(photoId, rollback);
          showToast('Failed to update comment like.', 2500);
          return;
        }
        reconcileComments(photoId, (current) => current.map((item) => (
          String(item?._id) === commentId ? { ...item, ...updatedComment, optimistic: false } : item
        )));
      })
      .catch((error) => {
        console.error('Failed to toggle comment like optimistically', error);
        pendingLikeIdsRef.current.delete(commentId);
        settleComments(photoId, rollback);
        showToast('Failed to update comment like.', 2500);
      });
  }, [applyCommentsUpdate, photoId, reconcileComments, settleComments, showToast]);

  // Edit your own comment: optimistic, rolled back with a toast when the server refuses.
  const edit = useCallback((comment, text) => {
    const commentId = comment?._id ? String(comment._id) : null;
    const clean = String(text || '').trim();
    if (!commentId || !photoId || !clean || clean === comment.text) return;
    const patch = (fields) => (current) => current.map((item) => (
      String(item?._id) === commentId ? { ...item, ...fields } : item
    ));
    applyCommentsUpdate(photoId, patch({ text: clean, edited_at: new Date().toISOString() }), { isDirty: true });
    editPhotoComment(commentId, clean).then((saved) => {
      if (!saved) {
        settleComments(photoId, patch({ text: comment.text, edited_at: comment.edited_at || null }));
        showToast('Failed to edit comment.', 2500);
        return;
      }
      reconcileComments(photoId, patch({ text: saved.text, edited_at: saved.edited_at }));
      setFeedCommentEdited(photoId, commentId, saved.text);
    });
  }, [applyCommentsUpdate, photoId, reconcileComments, settleComments, showToast]);

  // Delete a comment (yours, or any on your own photo): optimistic, restored with a toast on failure.
  const remove = useCallback((comment) => {
    const commentId = comment?._id ? String(comment._id) : null;
    if (!commentId || !photoId) return;
    applyCommentsUpdate(photoId, (current) => current.filter((item) => String(item?._id) !== commentId), { isDirty: true });
    deletePhotoComment(commentId).then((ok) => {
      if (!ok) {
        settleComments(photoId, (current) => [...current, comment]);
        showToast('Failed to delete comment.', 2500);
        return;
      }
      reconcileComments(photoId, (current) => current);
      removeFeedComment(photoId, commentId);
    });
  }, [applyCommentsUpdate, photoId, reconcileComments, settleComments, showToast]);

  // A reported comment disappears for you at once (the server hides it on refresh too).
  const hide = useCallback((comment) => {
    const commentId = comment?._id ? String(comment._id) : null;
    if (!commentId || !photoId) return;
    applyCommentsUpdate(photoId, (current) => current.filter((item) => String(item?._id) !== commentId), { isDirty: false });
    removeFeedComment(photoId, commentId);
  }, [applyCommentsUpdate, photoId]);

  // Oldest first, so a conversation reads top to bottom.
  const ordered = useMemo(() => {
    if (!Array.isArray(comments) || comments.length <= 1) return comments;
    return [...comments].sort((a, b) => toTimestamp(a?.createdAt) - toTimestamp(b?.createdAt));
  }, [comments]);

  const reset = useCallback(() => {
    setComments([]);
    setHydrated(false);
    pendingCommentIdsRef.current.clear();
    pendingLikeIdsRef.current.clear();
  }, []);

  return { comments, ordered, hydrated, refreshing, refresh, submit, toggleLike, edit, remove, hide, reset };
}
