// Loads the photos of a pin for the viewer: cache first (seeded synchronously from the opener's primed
// photo so an instant open renders on the first frame), then a background refresh, plus queued uploads.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

import { fetchPhotosByPinId } from '@/lib/api';
import {
  peekPinPhoto,
  readPinPhotosCache,
  writePinPhotosCache,
} from '@/lib/pinChallengeCache';
import { subscribeUploadQueue, syncQueuedPhotosForPin } from '@/lib/uploadQueue';
import { mergeServerPhotosWithPending, prefetchPhotoUrls } from '@/components/photo/photoUtils';

export default function usePinPhotos(pinId, selectedPhotoId) {
  const [photos, setPhotos] = useState(() => {
    const primed = peekPinPhoto(pinId, selectedPhotoId);
    return primed ? [primed] : [];
  });
  const [loading, setLoading] = useState(() => photos.length === 0);
  const [photoSourceSettled, setPhotoSourceSettled] = useState(false);
  const photosRef = useRef([]);
  const loadInFlightRef = useRef(null);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  const loadPhotos = useCallback(({ showSpinner = true } = {}) => {
    if (!pinId) return Promise.resolve(false);

    async function fetchAndMergePhotos() {
      try {
        const [{ photos: cachedPhotos }, data] = await Promise.all([
          readPinPhotosCache(pinId, { ttlMs: Number.MAX_SAFE_INTEGER }),
          fetchPhotosByPinId(pinId),
        ]);
        const rows = Array.isArray(data) ? data : [];
        const localRows = Array.isArray(cachedPhotos) && cachedPhotos.length > 0
          ? cachedPhotos
          : photosRef.current;
        const mergedRows = mergeServerPhotosWithPending(rows, localRows);
        setPhotos(mergedRows);
        prefetchPhotoUrls(mergedRows);
        await writePinPhotosCache(pinId, mergedRows);
        return true;
      } catch (error) {
        console.error('Failed to fetch photos for pin', pinId, error);
        return false;
      }
    }

    // Mount and focus can both request a refresh at once; share one request.
    if (!loadInFlightRef.current) {
      loadInFlightRef.current = fetchAndMergePhotos().finally(() => {
        loadInFlightRef.current = null;
      });
    }
    if (!showSpinner) return loadInFlightRef.current;
    setLoading(true);
    return loadInFlightRef.current.finally(() => setLoading(false));
  }, [pinId]);

  useEffect(() => {
    let cancelled = false;
    setPhotoSourceSettled(false);

    async function hydrateAndLoad() {
      if (!pinId) {
        setPhotos([]);
        setLoading(false);
        setPhotoSourceSettled(true);
        return;
      }

      const { photos: cachedPhotos, hadCache: hadPinCache, isFresh } = await readPinPhotosCache(pinId);
      // A cache that predates the requested photo (e.g. opened from the feed) can't render it; fetch instead
      // of settling, which would bounce the user back with "Photo unavailable".
      const hadCache = hadPinCache && (
        !selectedPhotoId ||
        (Array.isArray(cachedPhotos) && cachedPhotos.some((photo) => String(photo?._id) === String(selectedPhotoId)))
      );
      if (hadCache && !cancelled) {
        setPhotos(Array.isArray(cachedPhotos) ? cachedPhotos : []);
        setLoading(false);
        prefetchPhotoUrls(cachedPhotos);
      }
      if (cancelled) return;

      if (!hadCache) {
        setLoading(true);
        await loadPhotos({ showSpinner: true });
        if (!cancelled) {
          setPhotoSourceSettled(true);
        }
        return;
      }

      if (isFresh) {
        setPhotoSourceSettled(true);
        return;
      }

      await loadPhotos({ showSpinner: false });
      if (!cancelled) {
        setPhotoSourceSettled(true);
      }
    }

    hydrateAndLoad();

    return () => {
      cancelled = true;
    };
  }, [loadPhotos, pinId, selectedPhotoId]);

  useEffect(() => {
    let cancelled = false;

    async function syncQueuedPhotos() {
      if (!pinId) return;
      const queuedPhotos = await syncQueuedPhotosForPin(pinId);
      if (cancelled || !Array.isArray(queuedPhotos)) return;
      setPhotos(queuedPhotos);
      prefetchPhotoUrls(queuedPhotos);
    }

    void syncQueuedPhotos();
    const unsubscribe = subscribeUploadQueue(() => {
      void syncQueuedPhotos();
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [pinId]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      async function syncPhotosFromCache() {
        if (!pinId) return;
        const { photos: cachedPhotos, hadCache, isFresh } = await readPinPhotosCache(pinId);
        if (cancelled || !hadCache) return;
        setPhotos(Array.isArray(cachedPhotos) ? cachedPhotos : []);
        prefetchPhotoUrls(cachedPhotos);
        if (!isFresh) {
          await loadPhotos({ showSpinner: false });
        }
      }

      void syncPhotosFromCache();

      return () => {
        cancelled = true;
      };
    }, [loadPhotos, pinId])
  );

  return { photos, setPhotos, photosRef, loading, photoSourceSettled };
}
