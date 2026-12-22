/* eslint-env jest */
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock('@/lib/api', () => ({ fetchSavedQuests: jest.fn() }));
jest.mock('@/lib/pinChallengeCache', () => ({ readPinCommentsCache: jest.fn() }));
jest.mock('@/lib/photoCommentRanking', () => ({ getTopRankedPhotoComment: jest.fn() }));

const { fetchSavedQuests } = require('@/lib/api');
const { isQuestSaved, setQuestSaved, subscribeQuestSaved, resetSessionChallengeCache } = require('../questModel');

describe('shared saved quests', () => {
  beforeEach(() => { jest.clearAllMocks(); resetSessionChallengeCache(null); resetSessionChallengeCache('u1'); });

  it('loads the saved list once for many quests', async () => {
    fetchSavedQuests.mockResolvedValue([{ _id: 'a' }]);
    expect(await isQuestSaved('b')).toBe(false);
    expect(await isQuestSaved('a')).toBe(true);
    await isQuestSaved('c');
    expect(fetchSavedQuests).toHaveBeenCalledTimes(1);
  });

  it('setQuestSaved updates the answer and tells the deck', async () => {
    fetchSavedQuests.mockResolvedValue([]);
    const listener = jest.fn();
    const off = subscribeQuestSaved(listener);
    setQuestSaved('x', true);
    expect(listener).toHaveBeenCalledWith('x', true);
    expect(await isQuestSaved('x')).toBe(true);
    setQuestSaved('x', false);
    expect(await isQuestSaved('x')).toBe(false);
    off();
  });
});
