// Where tapping an activity item goes: photo -> the photo, challenge -> straight to taking a photo for that quest
// (the upload flow, same params as the quest page's Join), request -> the profile.
import { claimNavigation, openPhotoInstant } from '@/lib/navigation';

export function openActivityItem(router, item) {
  if (item.type === 'friend_request') {
    if (item.actor?.uid) router.push(`/user_profile/${item.actor.uid}`);
    return;
  }
  if (!item.pin?.id) return;
  if (item.type === 'challenge_received') {
    if (!claimNavigation()) return;
    router.push({
      pathname: '/upload',
      params: { prompt: item.pin.prompt || '', pinId: item.pin.id, next: '/view_photochallenge' },
    });
    return;
  }
  openPhotoInstant(router, { pinId: item.pin.id, photoId: item.photo?.id });
}
