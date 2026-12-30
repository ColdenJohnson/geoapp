// "Your first side quest": a system quest only new users get, and can post to once (geoapp_backend/utils/firstQuest.js).
// Rules only: no storage, no network.
export const FIRST_QUEST_ID = '6a53f1e50000000000000001';
export const isFirstQuest = (pinId) => String(pinId ?? '') === FIRST_QUEST_ID;

// The server says no for good: already posted, posted and deleted since, or no longer offered. Trying again can't help.
export const isFirstQuestRefusal = (item, error) => (
  item?.type === 'add_photo' && isFirstQuest(item.pinId) && [403, 409].includes(Number(error?.response?.status))
);

const FILL_TO = 6; // photos and empty tiles together: about one screen

// What the quest page shows: the viewer's own photo first, then empty tiles while there are few photos.
export function firstQuestTiles(photos, uid) {
  const isMine = (photo) => photo?.optimistic === true || Boolean(uid && photo?.created_by === uid);
  const mine = photos.filter(isMine);
  const others = photos.filter((photo) => !isMine(photo));
  const empty = Array.from({ length: Math.max(0, FILL_TO - photos.length) }, (_, index) => ({ _id: `empty-${index}`, empty: true, index }));
  return { mine, others, isAlone: mine.length > 0 && others.length === 0, tiles: [...mine, ...others, ...empty] };
}
