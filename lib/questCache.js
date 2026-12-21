import AsyncStorage from '@react-native-async-storage/async-storage';

// The ranked-quests cache the Quests tab persists: `ranked_quests_cache_<uid>` = {challenges, fetchedAt},
// where each challenge is already normalized ({pinId, prompt, creatorHandleRaw, teaserPhoto, ...}).
export const rankedQuestCacheKey = (uid) => `ranked_quests_cache_${uid}`;

// Returns {challenges, fetchedAt} or null when there is no usable cache.
export async function readRankedQuestCache(uid) {
  if (!uid) return null;
  try {
    const parsed = JSON.parse(await AsyncStorage.getItem(rankedQuestCacheKey(uid)));
    if (!Array.isArray(parsed?.challenges)) return null;
    return {
      challenges: parsed.challenges.filter((c) => c && typeof c === 'object' && c.pinId),
      fetchedAt: Number.isFinite(parsed.fetchedAt) ? parsed.fetchedAt : null,
    };
  } catch (error) {
    console.warn('Failed to read ranked quests cache', error);
    return null;
  }
}

export async function writeRankedQuestCache(uid, challenges) {
  if (!uid || !Array.isArray(challenges)) return;
  try {
    await AsyncStorage.setItem(rankedQuestCacheKey(uid), JSON.stringify({ challenges, fetchedAt: Date.now() }));
  } catch (error) {
    console.warn('Failed to write ranked quests cache', error);
  }
}
