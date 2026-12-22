/* eslint-env jest */
import { predictQuestChallengeAchievements } from '../achievements';

const catalog = [
  { id: 'photos_1', label: 'First Photo', icon: 'camera-alt', metric: 'photo_count', threshold: 1 },
  { id: 'quest_friend_1', label: 'Challenge Accepted', icon: 'flag', metric: 'quest_challenge_count', threshold: 1 },
  { id: 'quest_friend_10', label: 'Quest Champion', icon: 'flag', metric: 'quest_challenge_count', threshold: 10 },
];
const earned = (...ids) => ids.map((id) => ({ id, earned_at: '2026-01-01T00:00:00.000Z' }));

describe('predictQuestChallengeAchievements', () => {
  it('predicts the first challenge completion', () => {
    expect(predictQuestChallengeAchievements(catalog, { quest_challenge_count: 0, earned_achievements: [] }, 1))
      .toEqual([{ id: 'quest_friend_1' }]);
  });

  it('predicts a threshold crossed by the completed count, skipping earned ones', () => {
    const stats = { quest_challenge_count: 9, earned_achievements: earned('quest_friend_1') };
    expect(predictQuestChallengeAchievements(catalog, stats, 1)).toEqual([{ id: 'quest_friend_10' }]);
    expect(predictQuestChallengeAchievements(catalog, { ...stats, quest_challenge_count: 8 }, 1)).toEqual([]);
    expect(predictQuestChallengeAchievements(catalog, { ...stats, quest_challenge_count: 8 }, 2))
      .toEqual([{ id: 'quest_friend_10' }]);
  });

  it('infers a zero count only when no challenge achievement is earned (older stats)', () => {
    expect(predictQuestChallengeAchievements(catalog, { earned_achievements: [] }, 1)).toEqual([{ id: 'quest_friend_1' }]);
    expect(predictQuestChallengeAchievements(catalog, { earned_achievements: earned('quest_friend_1') }, 1)).toEqual([]);
  });

  it('predicts nothing without stats, a catalog or a completion', () => {
    expect(predictQuestChallengeAchievements(catalog, null, 1)).toEqual([]);
    expect(predictQuestChallengeAchievements(null, { quest_challenge_count: 0 }, 1)).toEqual([]);
    expect(predictQuestChallengeAchievements(catalog, { quest_challenge_count: 0 }, 0)).toEqual([]);
  });
});
