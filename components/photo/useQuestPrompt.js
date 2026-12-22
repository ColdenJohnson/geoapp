// The quest prompt shown as the header chip. Use the hint (route param / primed photo) when there is
// one, else the pin's cached meta, else fetch the challenge once (and cache it for the quest screen).
import { useEffect, useState } from 'react';

import { fetchChallengeByPinId } from '@/lib/api';
import { readPinMetaCache, writePinMetaCache } from '@/lib/pinChallengeCache';

export default function useQuestPrompt(pinId, hint) {
  const [fetched, setFetched] = useState(null);

  useEffect(() => {
    if (hint || !pinId) return undefined;
    let cancelled = false;

    (async () => {
      const { meta } = await readPinMetaCache(pinId);
      if (meta?.message) {
        if (!cancelled) setFetched(meta.message);
        return;
      }
      const challenge = await fetchChallengeByPinId(pinId);
      if (!challenge) return;
      void writePinMetaCache(pinId, challenge);
      if (!cancelled && challenge.message) setFetched(challenge.message);
    })().catch((error) => {
      console.warn('Failed to load quest prompt for photo', pinId, error);
    });

    return () => {
      cancelled = true;
    };
  }, [hint, pinId]);

  return hint || fetched;
}
