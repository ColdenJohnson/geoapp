// This is a test file to show how jest tests will hypothetically be set up in the future.
// To run all jest tests at once, run `npx jest`. Also good for later on is `npx jest --watchAll`(once testing built out a bit more).

// To run a specific test file, run `npx jest path/to/testfile.js`
jest.mock('axios');
jest.mock('@react-native-firebase/auth', () => jest.fn(() => ({ currentUser: null })));

const axios = require('axios');
const auth = require('@react-native-firebase/auth');

// Sent as X-Timezone on every request.
const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const BASE_URL =
  process.env.EXPO_PUBLIC_BASE_URL ||
  'https://geode-backend-834952308922.us-central1.run.app';

const createMockUser = () => ({
  uid: 'uid-42',
  getIdToken: jest.fn(() => Promise.resolve('token-42')),
});

const loadApi = () => {
  let api;
  jest.isolateModules(() => {
    api = require('../api');
  });
  return api;
};

beforeEach(() => {
  jest.clearAllMocks();
  auth.mockReturnValue({ currentUser: null });
});

describe('newChallenge', () => {
  it('creates a challenge with its initial photo in one request, without location', async () => {
    const mockUser = createMockUser();
    auth.mockReturnValue({ currentUser: mockUser });
    const { newChallenge } = loadApi();

    axios.post.mockResolvedValueOnce({ status: 200, data: { pinId: 'pin-1' } });

    await newChallenge('https://photo', 'Hello');

    expect(axios.post).toHaveBeenNthCalledWith(
      1,
      `${BASE_URL}/new_challenge`,
      {
        message: 'Hello',
        file_url: 'https://photo',
      },
      { headers: { 'X-App-Version': 'unknown', 'X-Timezone': TIME_ZONE, Authorization: 'Bearer token-42' } }
    );
    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(mockUser.getIdToken).toHaveBeenCalledTimes(1);
  });

  it('throws when backend omits pinId so the queue can retry', async () => {
    const mockUser = createMockUser();
    auth.mockReturnValue({ currentUser: mockUser });
    const { newChallenge } = loadApi();
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    axios.post.mockResolvedValueOnce({ status: 200, data: {} });

    await expect(newChallenge('file', 'msg')).rejects.toThrow('No pinId returned from server');
    expect(axios.post).toHaveBeenCalledTimes(1);
    errorSpy.mockRestore();
  });

  it('rethrows network failures', async () => {
    const mockUser = createMockUser();
    auth.mockReturnValue({ currentUser: mockUser });
    const { newChallenge } = loadApi();
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const networkError = Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });

    axios.post.mockRejectedValueOnce(networkError);

    await expect(newChallenge('file', 'msg')).rejects.toBe(networkError);
    errorSpy.mockRestore();
  });

  it('forwards client upload ids, thumbnail urls and the photo location', async () => {
    const mockUser = createMockUser();
    auth.mockReturnValue({ currentUser: mockUser });
    const { newChallenge } = loadApi();

    axios.post.mockResolvedValueOnce({ status: 200, data: { pinId: 'pin-3' } });

    const result = await newChallenge('https://photo-2', 'Hello again', {
      clientUploadId: 'queue-123',
      thumbUrl: 'https://thumb-2',
      photoLocation: { latitude: 1.5, longitude: 2.5, accuracy: 10 },
    });

    expect(axios.post).toHaveBeenCalledWith(
      `${BASE_URL}/new_challenge`,
      {
        message: 'Hello again',
        file_url: 'https://photo-2',
        client_upload_id: 'queue-123',
        thumb_url: 'https://thumb-2',
        photo_location: { latitude: 1.5, longitude: 2.5, accuracy: 10 },
      },
      { headers: { 'X-App-Version': 'unknown', 'X-Timezone': TIME_ZONE, Authorization: 'Bearer token-42' } }
    );
    expect(axios.post.mock.calls[0][1]).not.toHaveProperty('isGeoLocked');
    expect(result.photo.thumb_url).toBe('https://thumb-2');
  });
});

describe('addPhoto', () => {
  it('sends add photo request with auth headers', async () => {
    const mockUser = createMockUser();
    auth.mockReturnValue({ currentUser: mockUser });
    const { addPhoto } = loadApi();

    axios.post.mockResolvedValue({ status: 200 });

    await addPhoto('pin-2', 'https://photo');

    expect(axios.post).toHaveBeenCalledWith(
      `${BASE_URL}/add_photo`,
      { pinId: 'pin-2', file_url: 'https://photo' },
      { headers: { 'X-App-Version': 'unknown', 'X-Timezone': TIME_ZONE, Authorization: 'Bearer token-42' } }
    );
  });

  it('forwards client upload ids, thumbnail urls and the photo location', async () => {
    const mockUser = createMockUser();
    auth.mockReturnValue({ currentUser: mockUser });
    const { addPhoto } = loadApi();

    axios.post.mockResolvedValue({ status: 200 });

    await addPhoto('pin-10', 'https://photo-4', {
      clientUploadId: 'queue-abc',
      thumbUrl: 'https://thumb-4',
      photoLocation: { latitude: 44.5, longitude: -71.2 },
    });

    expect(axios.post).toHaveBeenCalledWith(
      `${BASE_URL}/add_photo`,
      {
        pinId: 'pin-10',
        file_url: 'https://photo-4',
        client_upload_id: 'queue-abc',
        thumb_url: 'https://thumb-4',
        photo_location: { latitude: 44.5, longitude: -71.2 },
      },
      { headers: { 'X-App-Version': 'unknown', 'X-Timezone': TIME_ZONE, Authorization: 'Bearer token-42' } }
    );
  });

  it('rethrows add photo failures so upload screens can surface backend messages', async () => {
    const mockUser = createMockUser();
    auth.mockReturnValue({ currentUser: mockUser });
    const { addPhoto } = loadApi();
    const backendError = Object.assign(new Error('forbidden'), {
      response: {
        status: 403,
        data: {
          error: 'Unable to upload this photo right now.',
        },
      },
    });

    axios.post.mockRejectedValue(backendError);

    await expect(addPhoto('pin-failed', 'https://photo-3')).rejects.toBe(backendError);
  });
});

describe('submitPostUploadVote', () => {
  it('posts the voteGlobalDuel body with the pair token', async () => {
    auth.mockReturnValue({ currentUser: createMockUser() });
    const { submitPostUploadVote } = loadApi();
    axios.post.mockResolvedValueOnce({ status: 200, data: { ok: true, counted: false } });

    const result = await submitPostUploadVote({ token: 'tok', winnerPhotoId: 'a', loserPhotoId: 'b' });

    expect(axios.post).toHaveBeenCalledWith(
      `${BASE_URL}/vote_duel_global`,
      { winnerPhotoId: 'a', loserPhotoId: 'b', voteToken: 'tok' },
      { headers: { 'X-Vote-Wallet': '1', 'X-App-Version': 'unknown', 'X-Timezone': TIME_ZONE, Authorization: 'Bearer token-42' } }
    );
    expect(result).toEqual({ ok: true, counted: false });
  });

  it('treats 4xx answers as done and rethrows network/5xx errors', async () => {
    auth.mockReturnValue({ currentUser: createMockUser() });
    const { submitPostUploadVote } = loadApi();
    axios.post.mockRejectedValueOnce(Object.assign(new Error('expired'), {
      response: { status: 403, data: { error: 'invalid_vote_token' } },
    }));
    await expect(submitPostUploadVote({ token: 't', winnerPhotoId: 'a', loserPhotoId: 'b' }))
      .resolves.toEqual({ ok: false, counted: false, error: 'invalid_vote_token' });

    const serverError = Object.assign(new Error('boom'), { response: { status: 503, data: {} } });
    axios.post.mockRejectedValueOnce(serverError);
    await expect(submitPostUploadVote({ token: 't', winnerPhotoId: 'a', loserPhotoId: 'b' })).rejects.toBe(serverError);

    const networkError = Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
    axios.post.mockRejectedValueOnce(networkError);
    await expect(submitPostUploadVote({ token: 't', winnerPhotoId: 'a', loserPhotoId: 'b' })).rejects.toBe(networkError);
  });
});

describe('fetch helpers', () => {
  it('fetchRankedQuests returns ordered quest items', async () => {
    const mockUser = createMockUser();
    auth.mockReturnValue({ currentUser: mockUser });
    const { fetchRankedQuests } = loadApi();

    axios.get.mockResolvedValue({ data: { items: [{ _id: 'quest-1' }, { _id: 'quest-2' }] } });

    await expect(fetchRankedQuests()).resolves.toEqual([{ _id: 'quest-1' }, { _id: 'quest-2' }]);
    expect(axios.get).toHaveBeenCalledWith(
      `${BASE_URL}/ranked_quests`,
      { headers: { 'X-App-Version': 'unknown', 'X-Timezone': TIME_ZONE, Authorization: 'Bearer token-42' } }
    );
  });

  it('fetchRankedQuests forwards includeRankingDebug when requested', async () => {
    const mockUser = createMockUser();
    auth.mockReturnValue({ currentUser: mockUser });
    const { fetchRankedQuests } = loadApi();

    axios.get.mockResolvedValue({ data: { items: [] } });

    await expect(fetchRankedQuests({ includeRankingDebug: true })).resolves.toEqual([]);
    expect(axios.get).toHaveBeenCalledWith(
      `${BASE_URL}/ranked_quests?includeRankingDebug=true`,
      { headers: { 'X-App-Version': 'unknown', 'X-Timezone': TIME_ZONE, Authorization: 'Bearer token-42' } }
    );
  });

  it('fetchPhotosByPinId returns payload', async () => {
    const { fetchPhotosByPinId } = loadApi();
    axios.get.mockResolvedValue({ data: [{ file_url: 'x' }] });

    await expect(fetchPhotosByPinId('pin-3')).resolves.toEqual([{ file_url: 'x' }]);
    expect(axios.get).toHaveBeenCalledWith(
      `${BASE_URL}/view_photos_by_pin/pin-3`,
      expect.objectContaining({ headers: expect.any(Object) })
    );
  });

  it('fetchChallengeByPinId returns null on error', async () => {
    const { fetchChallengeByPinId } = loadApi();
    axios.get.mockRejectedValue(new Error('boom'));

    await expect(fetchChallengeByPinId('pin')).resolves.toBeNull();
  });

  it('fetchPhotoComments returns normalized comment items', async () => {
    const { fetchPhotoComments } = loadApi();
    axios.get.mockResolvedValue({ data: { items: [{ _id: 'comment-1', text: 'hi' }] } });

    await expect(fetchPhotoComments('photo-1')).resolves.toEqual([{ _id: 'comment-1', text: 'hi' }]);
    expect(axios.get).toHaveBeenCalledWith(
      `${BASE_URL}/photos/photo-1/comments`,
      expect.objectContaining({ headers: expect.any(Object) })
    );
  });

  it('deletePhoto DELETEs the photo route', async () => {
    const mockUser = createMockUser();
    auth.mockReturnValue({ currentUser: mockUser });
    const { deletePhoto } = loadApi();
    axios.delete.mockResolvedValue({ data: { success: true, pin_deleted: false } });

    await expect(deletePhoto('photo-7')).resolves.toEqual({ success: true, pin_deleted: false });
    expect(axios.delete).toHaveBeenCalledWith(
      `${BASE_URL}/photos/photo-7`,
      { headers: { 'X-App-Version': 'unknown', 'X-Timezone': TIME_ZONE, Authorization: 'Bearer token-42' } }
    );
  });

  it('createPhotoComment POSTs the comment text', async () => {
    const mockUser = createMockUser();
    auth.mockReturnValue({ currentUser: mockUser });
    const { createPhotoComment } = loadApi();
    axios.post.mockResolvedValue({
      data: {
        comment: { _id: 'comment-2', text: 'nice shot' },
        stats: { comment_count: 5 },
        newly_earned_achievements: [{ id: 'opinionated', earned_at: '2026-04-18T00:00:00.000Z' }],
      }
    });

    await expect(createPhotoComment('photo-2', 'nice shot')).resolves.toEqual({
      comment: {
        _id: 'comment-2',
        text: 'nice shot',
      },
      stats: { comment_count: 5 },
      newly_earned_achievements: [{ id: 'opinionated', earned_at: '2026-04-18T00:00:00.000Z' }],
    });
    expect(axios.post).toHaveBeenCalledWith(
      `${BASE_URL}/photos/photo-2/comments`,
      { text: 'nice shot' },
      { headers: { 'X-App-Version': 'unknown', 'X-Timezone': TIME_ZONE, Authorization: 'Bearer token-42' } }
    );
  });

  it('likePhotoComment POSTs to the idempotent like route', async () => {
    const mockUser = createMockUser();
    auth.mockReturnValue({ currentUser: mockUser });
    const { likePhotoComment } = loadApi();
    axios.post.mockResolvedValue({ data: { comment: { _id: 'comment-9', like_count: 3 } } });

    await expect(likePhotoComment('comment-9')).resolves.toEqual({ _id: 'comment-9', like_count: 3 });
    expect(axios.post).toHaveBeenCalledWith(
      `${BASE_URL}/photo_comments/comment-9/like`,
      {},
      { headers: { 'X-App-Version': 'unknown', 'X-Timezone': TIME_ZONE, Authorization: 'Bearer token-42' } }
    );
  });

  it('unlikePhotoComment DELETEs the current user like', async () => {
    const mockUser = createMockUser();
    auth.mockReturnValue({ currentUser: mockUser });
    const { unlikePhotoComment } = loadApi();
    axios.delete.mockResolvedValue({ data: { comment: { _id: 'comment-9', like_count: 2 } } });

    await expect(unlikePhotoComment('comment-9')).resolves.toEqual({ _id: 'comment-9', like_count: 2 });
    expect(axios.delete).toHaveBeenCalledWith(
      `${BASE_URL}/photo_comments/comment-9/like`,
      { headers: { 'X-App-Version': 'unknown', 'X-Timezone': TIME_ZONE, Authorization: 'Bearer token-42' } }
    );
  });
});

describe('vote endpoints', () => {
  it('fetchGlobalDuelPool normalizes new {pairs, balance} responses', async () => {
    const mockUser = createMockUser();
    auth.mockReturnValue({ currentUser: mockUser });
    const { fetchGlobalDuelPool } = loadApi();
    axios.get.mockResolvedValue({
      data: {
        balance: 4,
        remaining_votes: 4,
        pairs: [
          { token: 'pool-token', expires_at: '2026-03-16T00:00:00.000Z', photos: [{ _id: 'b' }, { _id: 'a' }] },
          { token: 'bad', expires_at: '2026-03-16T00:00:00.000Z', photos: [{ _id: 'c' }] },
        ],
      },
    });

    await expect(fetchGlobalDuelPool(8)).resolves.toEqual({
      balance: 4,
      refillInMs: null,
      freeDay: null,
      items: [
        {
          photos: [{ _id: 'b' }, { _id: 'a' }],
          photoIds: ['b', 'a'],
          pairKey: 'a:b',
          voteToken: 'pool-token',
          expiresAt: '2026-03-16T00:00:00.000Z',
          kind: 'global',
        },
      ],
    });
    expect(axios.get).toHaveBeenCalledWith(
      `${BASE_URL}/global_duels?count=8`,
      { headers: { 'X-App-Version': 'unknown', 'X-Timezone': TIME_ZONE, Authorization: 'Bearer token-42' } }
    );
  });

  it('fetchGlobalDuelPool still reads legacy {items} responses', async () => {
    const { fetchGlobalDuelPool } = loadApi();
    axios.get.mockResolvedValue({
      data: {
        remainingVotes: 15,
        items: [{ voteToken: 'legacy', expiresAt: '2026-03-16T00:00:00.000Z', photos: [{ _id: 'a' }, { _id: 'b' }] }],
      },
    });
    const result = await fetchGlobalDuelPool(8);
    expect(result.balance).toBeNull();
    expect(result.items[0]).toMatchObject({ voteToken: 'legacy', pairKey: 'a:b' });
  });

  it('fetchPostUploadDuels requests pairs for the pin', async () => {
    const { fetchPostUploadDuels } = loadApi();
    axios.get.mockResolvedValue({
      data: { pairs: [{ token: 't', expires_at: '2026-03-16T00:00:00.000Z', photos: [{ _id: 'a' }, { _id: 'b' }] }] },
    });
    const result = await fetchPostUploadDuels('pin-1', 3);
    expect(axios.get.mock.calls[0][0]).toBe(`${BASE_URL}/post_upload_duels?pin_id=pin-1&count=3`);
    expect(result.items[0]).toMatchObject({ voteToken: 't', kind: 'post_upload' });
  });

  it('fetchPostUploadDuels without a pin requests random post-upload pairs', async () => {
    const { fetchPostUploadDuels } = loadApi();
    axios.get.mockResolvedValue({ data: { pairs: [] } });
    await fetchPostUploadDuels(null, 3);
    expect(axios.get.mock.calls[0][0]).toBe(`${BASE_URL}/post_upload_duels?count=3`);
  });

  it('voteGlobalDuel posts payload and returns the balance', async () => {
    const mockUser = createMockUser();
    auth.mockReturnValue({ currentUser: mockUser });
    const { voteGlobalDuel } = loadApi();
    axios.post.mockResolvedValue({ data: { success: true, balance: 3 } });

    await expect(
      voteGlobalDuel({
        winnerPhotoId: 'w',
        loserPhotoId: 'l',
        voteToken: 'vtok',
      })
    ).resolves.toEqual({ success: true, counted: true, balance: 3, refillInMs: null, freeDay: null });
    expect(axios.post).toHaveBeenCalledWith(
      `${BASE_URL}/vote_duel_global`,
      {
        winnerPhotoId: 'w',
        loserPhotoId: 'l',
        voteToken: 'vtok',
      },
      { headers: { 'X-Vote-Wallet': '1', 'X-App-Version': 'unknown', 'X-Timezone': TIME_ZONE, Authorization: 'Bearer token-42' } }
    );
  });

  it('voteGlobalDuel maps 402 to no_votes with a zero balance', async () => {
    const { voteGlobalDuel } = loadApi();
    axios.post.mockRejectedValue(
      Object.assign(new Error('pay'), { response: { status: 402, data: { error: 'no_votes', balance: 0, next_refill_in_ms: 1500, free_votes_day: '2026-12-29' } } })
    );
    await expect(
      voteGlobalDuel({ winnerPhotoId: 'w', loserPhotoId: 'l', voteToken: 'vtok' })
    ).resolves.toEqual({ success: false, error: 'no_votes', status: 402, balance: 0, refillInMs: 1500, freeDay: '2026-12-29' });
  });

  it('voteGlobalDuel handles errors by returning default payload', async () => {
    const { voteGlobalDuel } = loadApi();
    const error = Object.assign(new Error('bad'), {
      response: { status: 500, data: { error: 'boom' } },
    });
    axios.post.mockRejectedValue(error);

    await expect(
      voteGlobalDuel({ winnerPhotoId: 'w', loserPhotoId: 'l', voteToken: 'vtok' })
    ).resolves.toEqual({ success: false, error: 'boom', status: 500, balance: null });
  });

  it('refreshGlobalDuelToken sends oldToken using the backend field name', async () => {
    const mockUser = createMockUser();
    auth.mockReturnValue({ currentUser: mockUser });
    const { refreshGlobalDuelToken } = loadApi();
    axios.post.mockResolvedValue({
      data: { voteToken: 'fresh-global-token', expiresAt: '2026-03-16T00:00:00.000Z' },
    });

    await expect(refreshGlobalDuelToken('a', 'b', 'old-global-token')).resolves.toEqual({
      voteToken: 'fresh-global-token',
      expiresAt: '2026-03-16T00:00:00.000Z',
    });
    expect(axios.post).toHaveBeenCalledWith(
      `${BASE_URL}/global_duel/refresh_token`,
      { photoAId: 'a', photoBId: 'b', oldToken: 'old-global-token' },
      { headers: { 'X-App-Version': 'unknown', 'X-Timezone': TIME_ZONE, Authorization: 'Bearer token-42' } }
    );
  });

  it('fetchVoteWallet returns balance and unseen rewards; markVoteRewardsSeen posts ids', async () => {
    const { fetchVoteWallet, markVoteRewardsSeen } = loadApi();
    axios.get.mockResolvedValue({ data: { balance: 2, next_refill_in_ms: 9000, free_votes_day: '2026-12-29', unseen_rewards: [{ id: 'r1', amount: 1 }] } });
    await expect(fetchVoteWallet()).resolves.toEqual({ balance: 2, refillInMs: 9000, freeDay: '2026-12-29', unseenRewards: [{ id: 'r1', amount: 1 }] });
    expect(axios.get.mock.calls[0][0]).toBe(`${BASE_URL}/votes/wallet`);

    axios.post.mockResolvedValue({ data: { ok: true } });
    await expect(markVoteRewardsSeen(['r1'])).resolves.toBe(true);
    expect(axios.post.mock.calls[0].slice(0, 2)).toEqual([`${BASE_URL}/votes/rewards/seen`, { ids: ['r1'] }]);
  });
});

describe('profile helpers', () => {
  it('fetchUsersByUID returns profile data', async () => {
    const { fetchUsersByUID } = loadApi();
    axios.get.mockResolvedValue({ data: { display_name: 'Jane' } });

    await expect(fetchUsersByUID('uid-1')).resolves.toEqual({ display_name: 'Jane' });
  });

  it('updateUserProfile PATCHes and returns payload', async () => {
    const { updateUserProfile } = loadApi();
    axios.patch.mockResolvedValue({ data: { display_name: 'New' } });

    await expect(updateUserProfile('uid-1', { display_name: 'New' })).resolves.toEqual({ display_name: 'New' });
    expect(axios.patch).toHaveBeenCalledWith(
      `${BASE_URL}/update_user_profile/uid-1`,
      { display_name: 'New' },
      expect.objectContaining({ headers: expect.any(Object) })
    );
  });

  it('deleteMyAccount returns default success even if response empty', async () => {
    const { deleteMyAccount } = loadApi();
    axios.delete.mockResolvedValue({});

    await expect(deleteMyAccount()).resolves.toEqual({ success: true });
  });

  it('registerPushToken posts token payload with auth header', async () => {
    const mockUser = createMockUser();
    auth.mockReturnValue({ currentUser: mockUser });
    const { registerPushToken } = loadApi();
    axios.post.mockResolvedValue({ status: 200 });

    await registerPushToken({
      token: 'expo-token',
      platform: 'ios',
      timezoneOffsetMinutes: -300,
      uid: 'uid-1',
    });

    expect(axios.post).toHaveBeenCalledWith(
      `${BASE_URL}/register_push_token`,
      {
        token: 'expo-token',
        platform: 'ios',
        timezoneOffsetMinutes: -300,
        uid: 'uid-1',
      },
      { headers: { 'X-App-Version': 'unknown', 'X-Timezone': TIME_ZONE, Authorization: 'Bearer token-42' } }
    );
  });
});
