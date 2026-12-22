import { useCallback, useEffect, useState } from 'react';

import { fetchUserTopPhotos } from '@/lib/api';
import { TOP_PHOTOS_LIMIT } from '@/components/profile/ProfilePhotos';

// Last result per uid, so reopening the profile tab shows the previous top photos instantly.
const cache = new Map();

// The viewer's own top-voted photos (same data other people see on this profile).
export function useTopPhotos(uid) {
  const [photos, setPhotos] = useState(() => cache.get(uid) || []);

  const refresh = useCallback(async () => {
    if (!uid) return;
    const rows = await fetchUserTopPhotos(uid, { limit: TOP_PHOTOS_LIMIT });
    cache.set(uid, rows);
    setPhotos(rows);
  }, [uid]);

  useEffect(() => {
    setPhotos(cache.get(uid) || []);
  }, [uid]);

  return { photos, refresh };
}
