/* eslint-env jest */
// The payloads are what the backend sends (geoapp_backend/testing/utils/pushDestinations.test.js).
import { NOTIFICATION_TARGETS, buildNavigationTarget } from '../notificationTargets';

const PHOTO = '/view_photochallenge/[pinId]/view_photo/[photoId]';
const QUEST = '/view_photochallenge';
const pinId = 'pin1';
const photoId = 'photo1';

// type -> [payload, the screen it opens]
const CASES = {
  friend_request: [{ route: '/user_profile/[uid]', uid: 'sam' }, { pathname: '/user_profile/[uid]', params: { uid: 'sam' } }],
  contact_joined: [{ route: '/user_profile/[uid]', uid: 'ana' }, { pathname: '/user_profile/[uid]', params: { uid: 'ana' } }],
  invite_joined: [{ route: '/user_profile/[uid]', uid: 'ana' }, { pathname: '/user_profile/[uid]', params: { uid: 'ana' } }],
  challenge_photo_upload: [{ route: QUEST, pinId, photoId }, { pathname: PHOTO, params: { pinId, photoId } }],
  photo_comment: [{ route: QUEST, pinId, photoId }, { pathname: PHOTO, params: { pinId, photoId } }],
  photo_comment_mention: [{ route: QUEST, pinId, photoId }, { pathname: PHOTO, params: { pinId, photoId } }],
  quest_challenge_sent: [{ route: '/friends', pinId }, { pathname: QUEST, params: { pinId } }],
  quest_challenge_completed: [{ route: QUEST, pinId, photoId }, { pathname: PHOTO, params: { pinId, photoId } }],
  daily_prompt_drop: [
    { route: '/(tabs)/active_challenges', scope: 'daily', challengeId: 'c1' },
    { pathname: '/(tabs)/active_challenges', params: { scope: 'daily' } },
  ],
  daily_prompt_results: [
    { route: '/daily_prompt_results', challengeId: 'c1' },
    { pathname: '/daily_prompt_results', params: { challengeId: 'c1' } },
  ],
  test: [{}, null],
};

describe('notification targets', () => {
  it.each(Object.entries(CASES))('%s', (type, [payload, target]) => {
    expect(buildNavigationTarget({ type, notificationId: 'n1', ...payload })).toEqual(target);
  });

  it('every type this build handles has a case above', () => {
    expect(Object.keys(NOTIFICATION_TARGETS).sort()).toEqual(Object.keys(CASES).sort());
  });

  it('opens the quest when an older payload has no photo', () => {
    expect(buildNavigationTarget({ type: 'challenge_photo_upload', route: QUEST, pinId })).toEqual({ pathname: QUEST, params: { pinId } });
  });

  it('falls back to a known route for a type from a newer backend, and ignores unknown ones', () => {
    expect(buildNavigationTarget({ type: 'brand_new', route: '/friends' })).toEqual({ pathname: '/friends', params: {} });
    expect(buildNavigationTarget({ type: 'brand_new', route: '/nowhere' })).toBeNull();
    expect(buildNavigationTarget({ type: 'friend_request', route: '/user_profile/[uid]' })).toBeNull();
    expect(buildNavigationTarget(undefined)).toBeNull();
  });
});
