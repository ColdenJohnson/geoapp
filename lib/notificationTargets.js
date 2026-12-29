// Which screen a push opens, by its `type`. The backend's list is utils/pushDestinations.js: add new types to both.
// A type this build doesn't know falls back to the payload's `route`.
import { buildViewPhotoChallengePhotoRoute } from '@/lib/navigation';

export const QUESTS_TAB = '/(tabs)/active_challenges';

const quest = ({ pinId }) => (pinId ? { pathname: '/view_photochallenge', params: { pinId } } : null);
const photo = ({ pinId, photoId }) => (pinId && photoId ? buildViewPhotoChallengePhotoRoute({ pinId, photoId }) : quest({ pinId }));
const person = ({ uid }) => (uid ? { pathname: '/user_profile/[uid]', params: { uid } } : null);
const dailyTab = () => ({ pathname: QUESTS_TAB, params: { scope: 'daily' } });

export const NOTIFICATION_TARGETS = {
  friend_request: person,
  contact_joined: person,
  invite_joined: person,
  challenge_photo_upload: photo,
  photo_comment: photo,
  photo_comment_mention: photo,
  quest_challenge_sent: quest, // its route is /friends, for builds up to 1.3.6
  quest_challenge_completed: photo,
  daily_prompt_drop: dailyTab,
  daily_prompt_results: ({ challengeId }) => (challengeId ? { pathname: '/daily_prompt_results', params: { challengeId } } : null),
  test: () => null, // just opens the app
};

const ROUTABLE_PATHS = new Set([
  '/',
  QUESTS_TAB,
  '/(tabs)/vote',
  '/(tabs)/profile',
  '/view_photochallenge',
  '/view_photochallenge/[pinId]/view_photo/[photoId]',
  '/user_profile/[uid]',
  '/friends',
  '/edit_profile',
  '/upload',
  '/enter_message',
  '/daily_prompt_results',
]);

function normalizeRoute(route) {
  if (typeof route !== 'string' || route.length === 0) return null;
  return route.startsWith('/') ? route : `/${route}`;
}

export function buildNavigationTarget(data) {
  const ids = {};
  for (const key of ['pinId', 'photoId', 'uid', 'challengeId', 'scope']) {
    if (data?.[key] != null) ids[key] = `${data[key]}`;
  }
  if (Object.hasOwn(NOTIFICATION_TARGETS, data?.type ?? '')) return NOTIFICATION_TARGETS[data.type](ids);

  const pathname = normalizeRoute(data?.route);
  if (!pathname || !ROUTABLE_PATHS.has(pathname)) {
    console.log('[push][client] Ignoring notification without a routable target', data);
    return null;
  }
  if (pathname === '/view_photochallenge') return photo(ids);
  const { photoId: _photoId, ...params } = ids;
  return { pathname, params };
}
