// Where tapping an activity item goes: photo -> the photo, challenge -> the quest page,
// request -> the profile.
import { buildViewPhotoChallengeRoute, claimNavigation, openPhotoInstant } from '@/lib/navigation';

// Taps claim the navigation lock so a double tap can't stack the same screen twice (openPhotoInstant claims its own).
export function openActivityItem(router, item) {
  if (item.type === 'friend_request') {
    if (item.actor?.uid && claimNavigation()) router.push(`/user_profile/${item.actor.uid}`);
    return;
  }
  if (!item.pin?.id) return;
  if (item.type === 'challenge_received') {
    if (claimNavigation()) router.push(buildViewPhotoChallengeRoute({ pinId: item.pin.id, message: item.pin.prompt || '' }));
    return;
  }
  openPhotoInstant(router, { pinId: item.pin.id, photoId: item.photo?.id, questPage: !item.pin.daily_unpublished });
}
