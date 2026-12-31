// Runs next to the app while the guided first quest is on (`phase === 'guide'`), and draws nothing: every hint lives in the
// screen it is about, so nothing ever covers the app. This only gets the vote ready, and ends the tour for people who do
// their own thing instead.
import { useEffect } from 'react';
import { usePathname } from 'expo-router';

import { useOnboarding } from '@/hooks/useOnboarding';
import { FIRST_QUEST_ID, isFirstQuest } from '@/lib/firstQuest/quest';
import { prefetchPostUploadDuels } from '@/lib/postUploadDuels';
import { subscribeUploadQueue } from '@/lib/uploadQueue';

const QUESTS_PATH = '/active_challenges';
const WANDERED_OFF_MS = 2 * 60 * 1000;
const PHOTO_TYPES = ['add_photo', 'new_challenge', 'daily_submit'];

export default function FirstQuestGuide() {
  const { guideStep, finishGuide } = useOnboarding();
  const pathname = usePathname();
  const isWaiting = guideStep === 'card';
  const isAway = isWaiting && pathname !== QUESTS_PATH;

  useEffect(() => { prefetchPostUploadDuels(FIRST_QUEST_ID).catch(() => {}); }, []);

  // Two minutes on another tab: they'd rather look around. The card stays in the deck, without the tour.
  useEffect(() => {
    if (!isAway) return undefined;
    const timer = globalThis.setTimeout(() => finishGuide('skipped', 'wandered'), WANDERED_OFF_MS);
    return () => globalThis.clearTimeout(timer);
  }, [finishGuide, isAway]);

  // Posted some other way (the camera button): nothing left to explain.
  useEffect(() => {
    if (!isWaiting) return undefined;
    return subscribeUploadQueue((items) => {
      const posted = items.filter((item) => PHOTO_TYPES.includes(item?.type));
      if (!posted.length) return;
      if (posted.some((item) => isFirstQuest(item.pinId))) finishGuide('finished');
      else finishGuide('skipped', 'posted_elsewhere');
    });
  }, [finishGuide, isWaiting]);

  return null;
}
