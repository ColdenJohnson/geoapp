export function normalizeAchievementCatalog(items) {
  if (!Array.isArray(items)) return [];
  return items
    .map((achievement) => {
      const id = typeof achievement?.id === 'string' ? achievement.id.trim() : '';
      const label = typeof achievement?.label === 'string' ? achievement.label.trim() : '';
      const description =
        typeof achievement?.description === 'string' ? achievement.description.trim() : '';
      const icon = typeof achievement?.icon === 'string' ? achievement.icon.trim() : '';
      const metric = typeof achievement?.metric === 'string' ? achievement.metric.trim() : '';
      const threshold = Number(achievement?.threshold);
      const unlocksEmoji = typeof achievement?.unlocks_emoji === 'string' ? achievement.unlocks_emoji : '';
      if (!id || !label || !icon || !metric || !Number.isFinite(threshold)) {
        return null;
      }
      return {
        id,
        label,
        ...(description ? { description } : {}),
        icon,
        metric,
        threshold,
        ...(unlocksEmoji ? { unlocks_emoji: unlocksEmoji } : {}),
      };
    })
    .filter(Boolean);
}

export function getAchievementDefinition(catalog, id) {
  if (!Array.isArray(catalog) || typeof id !== 'string' || !id) return null;
  return catalog.find((achievement) => achievement?.id === id) || null;
}

export function getEarnedAchievementIds(earnedAchievements) {
  if (!Array.isArray(earnedAchievements)) return [];
  return earnedAchievements
    .map((achievement) => (typeof achievement?.id === 'string' ? achievement.id : null))
    .filter(Boolean);
}

const QUEST_CHALLENGE_METRIC = 'quest_challenge_count';

/**
 * Challenge achievements that completing `completedCount` more friend challenges will unlock,
 * predicted from the cached stats so they can show before the upload lands. Only the
 * quest_challenge_count metric: it moves exactly by the challenges completed, unlike e.g. elo.
 */
export function predictQuestChallengeAchievements(catalog, stats, completedCount) {
  if (!Array.isArray(catalog) || !stats || !(completedCount > 0)) return [];
  const earned = new Set(getEarnedAchievementIds(stats.earned_achievements));
  const candidates = catalog.filter((achievement) => achievement?.metric === QUEST_CHALLENGE_METRIC);
  // Stats from older servers lack the count; with no challenge achievement earned yet it's still 0
  // (the server awards them whenever stats are built), otherwise it's unknown and we don't guess.
  const current = Number.isFinite(stats.quest_challenge_count)
    ? stats.quest_challenge_count
    : candidates.some((achievement) => earned.has(achievement.id)) ? null : 0;
  if (current === null) return [];
  return candidates
    .filter((achievement) => !earned.has(achievement.id) && achievement.threshold <= current + completedCount)
    .map((achievement) => ({ id: achievement.id }));
}
