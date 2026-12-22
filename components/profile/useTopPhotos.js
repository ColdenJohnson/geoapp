import { useCallback, useEffect, useState } from 'react';

import { fetchUserTopPhotos } from '@/lib/api';
import { TOP_PHOTOS_LIMIT } from '@/components/profile/ProfilePhotos';

// Last result per uid ({ rows, at }), so reopening the profile tab shows the previous top photos instantly.
const cache = new Map();
const TOP_PHOTOS_TTL_MS = 60000;

// The viewer's own top-voted photos (same data other people see on this profile).
export function useTopPhotos(uid) {
  const [photos, setPhotos] = useState(() => cache.get(uid)?.rows || []);

  // Skips the request while the cached copy is fresh, unless `force` (pull to refresh).
  const refresh = useCallback(async ({ force = false } = {}) => {
    if (!uid) return;
    const hit = cache.get(uid);
    if (!force && hit && Date.now() - hit.at < TOP_PHOTOS_TTL_MS) return;
    const rows = await fetchUserTopPhotos(uid, { limit: TOP_PHOTOS_LIMIT });
    cache.set(uid, { rows, at: Date.now() });
    setPhotos(rows);
  }, [uid]);

  useEffect(() => {
    setPhotos(cache.get(uid)?.rows || []);
  }, [uid]);

  return { photos, refresh };
}
