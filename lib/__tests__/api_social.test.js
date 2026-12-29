/* eslint-env jest */
jest.mock('@/lib/apiClient', () => ({
  apiGet: jest.fn(),
  apiPost: jest.fn(),
  apiPatch: jest.fn(),
  apiDelete: jest.fn(),
  PUBLIC_BASE_URL: 'https://api.test',
}));

const { apiGet } = require('@/lib/apiClient');
const { fetchFeed, fetchUserGalleryPage } = require('../api');

describe('fetchFeed', () => {
  beforeEach(() => jest.clearAllMocks());

  it('passes limit and the opaque cursor and normalizes the payload', async () => {
    apiGet.mockResolvedValue({ data: { items: [{ id: 'a' }], next_cursor: 'xyz', pending_challenges: [{ id: 'c' }], suggestions: [] } });
    const page = await fetchFeed({ cursor: 'abc==', limit: 15 });
    expect(apiGet).toHaveBeenCalledWith('/feed?limit=15&v=3&cursor=abc%3D%3D');
    expect(page).toEqual({ items: [{ id: 'a' }], nextCursor: 'xyz', pendingChallenges: [{ id: 'c' }], suggestions: [] });
  });

  it('throws on failure so cached data stays on screen', async () => {
    apiGet.mockRejectedValue(new Error('offline'));
    await expect(fetchFeed()).rejects.toThrow('offline');
  });
});

describe('fetchUserGalleryPage', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns photos and the next cursor', async () => {
    apiGet.mockResolvedValue({ data: { photos: [{ _id: 'p' }], nextCursor: '2026-01-01T00:00:00.000Z' } });
    const page = await fetchUserGalleryPage('u1', { cursor: 'c1', limit: 30 });
    expect(apiGet).toHaveBeenCalledWith('/user_gallery/u1?limit=30&cursor=c1');
    expect(page).toEqual({ photos: [{ _id: 'p' }], nextCursor: '2026-01-01T00:00:00.000Z', hidden: null });
  });

  it('maps a 403 to a hidden gallery instead of throwing', async () => {
    apiGet.mockRejectedValue({ response: { status: 403, data: { error: 'not_friends' } } });
    await expect(fetchUserGalleryPage('u1')).resolves.toEqual({ photos: [], nextCursor: null, hidden: 'not_friends' });
  });
});
