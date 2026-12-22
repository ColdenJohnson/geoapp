export function goBackOrHome(router, fallbackPath = '/') {
  if (router?.canGoBack?.()) {
    router.back();
    return;
  }
  router.replace(fallbackPath);
}

export function buildViewPhotoChallengeRoute({
  pinId,
  message = '',
  createdByHandle = '',
  justUploaded = false,
} = {}) {
  const params = {
    pinId: pinId == null ? '' : String(pinId),
    message: typeof message === 'string' ? message : '',
    created_by_handle: typeof createdByHandle === 'string' ? createdByHandle : '',
  };
  if (justUploaded) params.justUploaded = '1';

  return {
    pathname: '/view_photochallenge',
    params,
  };
}

export function buildViewPhotoChallengePhotoRoute({
  pinId,
  photoId,
} = {}) {
  return {
    pathname: '/view_photochallenge/[pinId]/view_photo/[photoId]',
    params: {
      pinId: pinId == null ? '' : String(pinId),
      photoId: photoId == null ? '' : String(photoId),
    },
  };
}

// Route param that makes the photo route skip the native stack slide. app/_layout.jsx maps it
// to `animation: 'none'` via instantAnimationOptions.
export const INSTANT_PARAM = 'instant';

// Default options for every screen in the root Stack. The swipe-back gesture is only enabled on the
// focused (top) screen. On the new architecture react-native-screens doesn't mark a natively
// swiped-away screen as dismissed until JS has handled its onDismissed event. If a second swipe
// pops the screen underneath (e.g. quest beneath an instant photo) before JS processed the first
// pop, the JS update for the first pop still lists that screen, so native re-pushes it (a visible
// slide forward) and then pops it again. Disabling the gesture on covered screens makes the second
// swipe wait until JS has committed the first pop and the screen below has become the top.
export function stackScreenOptions({ navigation } = {}) {
  return { headerShown: false, gestureEnabled: navigation?.isFocused?.() ?? true };
}

export function instantAnimationOptions({ route } = {}) {
  return route?.params?.[INSTANT_PARAM] === '1' ? { animation: 'none' } : {};
}

// Double-tap guard for screens that push photo/quest screens: the first call claims the next
// NAVIGATION_LOCK_MS and repeat calls inside that window are ignored, so a double tap can't stack
// the same screens twice. Later taps (e.g. after going back) work normally.
export const NAVIGATION_LOCK_MS = 700;
let navigationLockedUntil = 0;

export function claimNavigation() {
  const now = Date.now();
  if (now < navigationLockedUntil) return false;
  navigationLockedUntil = now + NAVIGATION_LOCK_MS;
  return true;
}

// For tests that navigate several times in quick succession.
export function resetNavigationLock() {
  navigationLockedUntil = 0;
}

// Opens a specific photo with no slide, with its quest screen beneath it in history
// (back -> quest, back again -> where we came from). Both pushes are queued by expo-router and
// dispatched in one effect, so native-stack mounts both screens in a single transaction and only
// the top (photo) screen's animation applies. Without a photo it just opens the quest.
// Pass the `photo` object you already hold to seed the pin's photo cache, so the photo screen
// renders it immediately instead of waiting on the network.
export function openPhotoInstant(router, { pinId, photoId, photo, message, createdByHandle } = {}) {
  if (!router || pinId == null || pinId === '') return;
  if (!claimNavigation()) return;
  if (photo?._id) {
    // Required lazily: navigation.js is imported widely and shouldn't pull in AsyncStorage.
    require('@/lib/pinChallengeCache').primePinPhotoCache(pinId, { pin_id: pinId, ...photo });
  }
  router.push(buildViewPhotoChallengeRoute({ pinId, message, createdByHandle }));
  if (photoId == null || photoId === '') return;
  const photoRoute = buildViewPhotoChallengePhotoRoute({ pinId, photoId });
  router.push({ ...photoRoute, params: { ...photoRoute.params, [INSTANT_PARAM]: '1' } });
}
