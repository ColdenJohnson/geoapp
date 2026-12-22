// Where tapping an activity item goes: photo -> the photo, challenge -> the quest page,
// request -> the profile.
import { buildViewPhotoChallengeRoute, openPhotoInstant } from '@/lib/navigation';

export function openActivityItem(router, item) {
  if (item.type === 'friend_request') {
    if (item.actor?.uid) router.push(`/user_profile/${item.actor.uid}`);
    return;
  }
  if (!item.pin?.id) return;
  if (item.type === 'challenge_received') {
    router.push(buildViewPhotoChallengeRoute({ pinId: item.pin.id, message: item.pin.prompt || '' }));
    return;
  }
  openPhotoInstant(router, { pinId: item.pin.id, photoId: item.photo?.id });
}
