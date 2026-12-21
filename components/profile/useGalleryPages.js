import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { fetchUserGalleryPage } from '@/lib/api';

export const GALLERY_PAGE_SIZE = 30;

export function galleryCacheKey(uid) {
  return `gallery_cache_v1_${uid}`;
}

function appendUnique(existing, incoming) {
  const seen = new Set(existing.map((p) => String(p?._id)));
  const added = incoming.filter((p) => p?._id && !seen.has(String(p._id)));
  return added.length ? [...existing, ...added] : existing;
}

// Paginated /user_gallery/:uid. The first page is persisted per uid and rendered before the
// network answers; later pages append in place. `hidden` is set when the backend refuses (403).
export function useGalleryPages(uid, { enabled = true } = {}) {
  const [photos, setPhotos] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [hidden, setHidden] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false); // page 1 came back from the network at least once
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const uidRef = useRef(uid);
  uidRef.current = uid;

  const fetchFirstPage = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    try {
      const page = await fetchUserGalleryPage(uid, { limit: GALLERY_PAGE_SIZE });
      if (uidRef.current !== uid) return;
      setPhotos(page.photos);
      setNextCursor(page.nextCursor);
      setHidden(page.hidden);
      setLoaded(true);
      AsyncStorage.setItem(galleryCacheKey(uid), JSON.stringify(page)).catch(() => {});
    } catch (error) {
      console.warn('Failed to load gallery', error);
    } finally {
      if (uidRef.current === uid) setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    setPhotos([]);
    setNextCursor(null);
    setHidden(null);
    setLoaded(false);
    if (!uid || !enabled) return undefined;
    let cancelled = false;
    AsyncStorage.getItem(galleryCacheKey(uid))
      .then((raw) => {
        const cached = raw ? JSON.parse(raw) : null;
        if (cancelled || !cached || !Array.isArray(cached.photos)) return;
        setPhotos(cached.photos);
        setNextCursor(cached.nextCursor || null);
        setHidden(cached.hidden || null);
      })
      .catch(() => {})
      .finally(() => {
        // Revalidate after the cached page is on screen.
        if (!cancelled) fetchFirstPage();
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, fetchFirstPage, uid]);

  const loadMore = useCallback(async () => {
    if (!uid || !nextCursor || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const page = await fetchUserGalleryPage(uid, { cursor: nextCursor, limit: GALLERY_PAGE_SIZE });
      if (uidRef.current !== uid) return;
      setPhotos((current) => appendUnique(current, page.photos));
      setNextCursor(page.nextCursor);
    } catch (error) {
      console.warn('Failed to load more gallery photos', error);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [nextCursor, uid]);

  return { photos, hidden, loading, loaded, loadingMore, hasMore: !!nextCursor, loadMore, refresh: fetchFirstPage };
}
