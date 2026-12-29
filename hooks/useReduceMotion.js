// Live "Reduce Motion" setting. Reanimated's useReducedMotion only reads it at launch.
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { getDev, subscribeDev } from '@/lib/onboarding/dev';

export function useReduceMotion() {
  const [reduced, setReduced] = useState(false);
  const [forced, setForced] = useState(__DEV__ && getDev().reduceMotion);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (active) setReduced(value); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    const unsubscribe = __DEV__ ? subscribeDev(() => setForced(getDev().reduceMotion)) : null;
    return () => {
      active = false;
      subscription?.remove();
      unsubscribe?.();
    };
  }, []);

  return reduced || forced;
}
