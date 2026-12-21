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
} = {}) {
  const params = {
    pinId: pinId == null ? '' : String(pinId),
    message: typeof message === 'string' ? message : '',
    created_by_handle: typeof createdByHandle === 'string' ? createdByHandle : '',
  };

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

export function instantAnimationOptions({ route } = {}) {
  return route?.params?.[INSTANT_PARAM] === '1' ? { animation: 'none' } : {};
}

// Opens a specific photo with no slide, with its quest screen beneath it in history
// (back -> quest, back again -> where we came from). Both pushes are queued by expo-router and
// dispatched in one effect, so native-stack mounts both screens in a single transaction and only
// the top (photo) screen's animation applies. Without a photo it just opens the quest.
export function openPhotoInstant(router, { pinId, photoId, message, createdByHandle } = {}) {
  if (!router || pinId == null || pinId === '') return;
  router.push(buildViewPhotoChallengeRoute({ pinId, message, createdByHandle }));
  if (photoId == null || photoId === '') return;
  const photoRoute = buildViewPhotoChallengePhotoRoute({ pinId, photoId });
  router.push({ ...photoRoute, params: { ...photoRoute.params, [INSTANT_PARAM]: '1' } });
}
