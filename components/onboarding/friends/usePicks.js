// Which people are picked, with the haptics of picking (SPEC 7.2).
import { useCallback, useState } from 'react';
import { medium, success, tick } from '@/lib/onboarding/feel';

const CREW = 5; // "Good crew"

export function usePicks(initial = () => []) {
  const [picks, setPicks] = useState(() => new Set(initial()));

  const change = useCallback((next, isAdding) => {
    if (isAdding && picks.size < CREW && next.size >= CREW) success();
    else if (isAdding && picks.size === 0) medium();
    else tick();
    setPicks(next);
  }, [picks]);

  const toggle = useCallback((uid) => {
    const next = new Set(picks);
    if (!next.delete(uid)) next.add(uid);
    change(next, next.size > picks.size);
  }, [change, picks]);
  const add = useCallback((uid) => change(new Set(picks).add(uid), true), [change, picks]);
  const setAll = useCallback((uids) => change(new Set(uids), uids.length > picks.size), [change, picks]);
  // Without a haptic: people who arrive preselected.
  const preselect = useCallback((uids) => setPicks((now) => new Set([...now, ...uids])), []);

  return { picks, toggle, add, setAll, preselect };
}

export { CREW };
