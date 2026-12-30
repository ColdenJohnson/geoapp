// Plays a film's haptic cues (SPEC 8.3). Call the returned function on every frame with the film's position in ms.
import { playCue } from '@/lib/onboarding/feel';

const LEAD_MS = 30; // a haptic takes about this long to be felt
const LATE_MS = 120; // later than this it would land on the wrong picture

export function createCuePlayer(haptics) {
  let next = 0;
  return (now) => {
    while (next < haptics.length && haptics[next].t <= now + LEAD_MS) {
      if (now - haptics[next].t <= LATE_MS) playCue(haptics[next]);
      next += 1;
    }
  };
}
