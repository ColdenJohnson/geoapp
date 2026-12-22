/* eslint-env jest */
jest.mock('../apiClient', () => ({
  apiGet: jest.fn(async () => ({ data: [{ _id: 'p1' }] })),
  apiPost: jest.fn(async () => ({ data: { success: true } })),
  apiDelete: jest.fn(),
  apiPatch: jest.fn(),
  PUBLIC_BASE_URL: 'http://test',
}));

const { apiGet, apiPost } = require('../apiClient');
const api = require('../api');
const { recordResolvedPin, pendingPinIdFor } = require('../optimisticPins');

describe('api calls for a quest that is still being created', () => {
  beforeEach(() => jest.clearAllMocks());

  it('does not ask the server about a placeholder id', async () => {
    const pending = pendingPinIdFor('api-1');
    await expect(api.fetchPhotosByPinId(pending)).resolves.toEqual([]);
    await expect(api.fetchChallengeByPinId(pending)).resolves.toBeNull();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('uses the real id once the placeholder resolved', async () => {
    recordResolvedPin('api-2', 'real-2');
    await api.fetchPhotosByPinId(pendingPinIdFor('api-2'));
    expect(apiGet).toHaveBeenCalledWith('/view_photos_by_pin/real-2');
  });

  it('sends a challenge for a placeholder to the real pin once it exists', async () => {
    const sending = api.sendQuestChallenge(pendingPinIdFor('api-3'), 'friend-1');
    recordResolvedPin('api-3', 'real-3');
    await sending;
    expect(apiPost).toHaveBeenCalledWith('/quests/challenge', { pinId: 'real-3', recipientUid: 'friend-1' });
  });
});
