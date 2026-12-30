// The last stop of the tour: the quest page. After a moment it points at Back, and it ends for good when the user leaves,
// or comes back from looking at a photo.
import { useEffect, useRef, useState } from 'react';

import { useOnboarding } from '@/hooks/useOnboarding';
import { trackGuide } from '@/lib/firstQuest/guide';
import { light } from '@/lib/onboarding/feel';

const POINT_AFTER_MS = 2500;

export function usePageGuide({ isFirst, isFocused }) {
  const { phase, guideStep, finishGuide } = useOnboarding();
  const isGuided = isFirst && phase === 'guide' && guideStep === 'page';
  const isShown = isGuided && isFocused; // the vote has closed
  const [isPointing, setIsPointing] = useState(false);
  const seen = useRef(false);
  const latest = useRef({});
  latest.current = { isGuided, finishGuide };

  useEffect(() => {
    if (!isShown) return undefined;
    if (seen.current) { // back from a photo
      finishGuide('finished');
      return undefined;
    }
    seen.current = true;
    trackGuide('page_viewed');
    const timer = globalThis.setTimeout(() => { setIsPointing(true); light(); }, POINT_AFTER_MS);
    return () => globalThis.clearTimeout(timer);
  }, [finishGuide, isShown]);

  useEffect(() => () => { if (latest.current.isGuided) latest.current.finishGuide('finished'); }, []);

  return { isGuided, isShown, isPointing: isShown && isPointing };
}
