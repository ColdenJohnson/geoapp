/* eslint-env jest */
// Queueing a photo to a quest the user was challenged on completes the challenge locally at once:
// the feed strip and Quests cache drop it and the "+1 vote" is queued, de-duplicated against the server's.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-native-firebase/auth', () => jest.fn(() => ({ currentUser: { uid: 'u1' } })));
jest.mock('@react-native-community/netinfo', () => ({
  fetch: jest.fn(async () => ({ isConnected: false, isInternetReachable: false })),
  addEventListener: jest.fn(() => () => {}),
}));
jest.mock('expo-file-system', () => ({
  documentDirectory: 'file:///docs/',
  getInfoAsync: jest.fn(async () => ({ exists: true })),
  makeDirectoryAsync: jest.fn(async () => {}),
  copyAsync: jest.fn(async () => {}),
  deleteAsync: jest.fn(async () => {}),
}));
jest.mock('expo-image', () => ({ Image: { prefetch: jest.fn(() => Promise.resolve(true)) } }));
jest.mock('@/lib/api', () => ({
  addPhoto: jest.fn(),
  newChallenge: jest.fn(),
  submitDailyPromptPhoto: jest.fn(),
  submitDailyPromptVote: jest.fn(),
  submitPostUploadVote: jest.fn(),
  fetchFeed: jest.fn(),
  fetchVoteWallet: jest.fn(),
  markVoteRewardsSeen: jest.fn(),
}));
jest.mock('@/lib/uploadHelpers', () => ({
  uploadImage: jest.fn(async () => 'https://img/full.jpg'),
  uploadThumbnail: jest.fn(async () => 'https://img/thumb.jpg'),
}));
jest.mock('@/lib/pinChallengeCache', () => ({
  readPinMetaCache: jest.fn(async () => ({ meta: null })),
  readPinPhotosCache: jest.fn(async () => ({ photos: [] })),
  updatePinPhotosCache: jest.fn(async () => {}),
  writePinMetaCache: jest.fn(async () => {}),
  writePinPhotosCache: jest.fn(async () => {}),
}));
jest.mock('@/lib/dailyVoteCache', () => ({ clearDailyVoteOptions: jest.fn() }));

const AsyncStorage = require('@react-native-async-storage/async-storage');
const NetInfo = require('@react-native-community/netinfo');
const api = require('@/lib/api');
const feed = require('@/lib/feedStore');
const wallet = require('@/lib/voteWallet');
const { rankedQuestCacheKey } = require('@/lib/questCache');
const queue = require('@/lib/uploadQueue');

const sender = { uid: 's1', handle: 'sam', display_name: 'Sam', photo_url: null };

async function settle() {
  for (let i = 0; i < 30; i += 1) await new Promise((resolve) => setImmediate(resolve));
}

beforeAll(async () => {
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  await AsyncStorage.setItem(feed.feedCacheKey('u1'), JSON.stringify({
    items: [],
    pendingChallenges: [
      { id: 'c1', pin_id: 'pin-1', prompt: 'Red door', sender },
      { id: 'c2', pin_id: 'pin-2', prompt: 'Blue bike', sender },
    ],
    suggestions: [],
    nextCursor: null,
  }));
  await AsyncStorage.setItem(rankedQuestCacheKey('u1'), JSON.stringify({
    challenges: [{ pinId: 'pin-1', prompt: 'Red door', challengeBanner: { challengeId: 'c1', senderUid: 's1', senderHandle: 'sam' } }],
    fetchedAt: 1,
  }));
  await AsyncStorage.setItem('vote_wallet_v1:u1', JSON.stringify({ balance: 3 }));
  await feed.hydrateFeed('u1');
  await wallet.hydrateVoteWallet('u1');
});

it('removes the challenge and queues +1 at enqueue time, then ignores the server copy', async () => {
  const item = await queue.enqueueAddPhotoUpload({ sourceUri: 'file:///tmp/a.jpg', pinId: 'pin-1' });

  expect(item.completedChallengeIds).toEqual(['c1']);
  expect(feed.getFeedState().pendingChallenges.map((ch) => ch.id)).toEqual(['c2']);
  const quests = JSON.parse(await AsyncStorage.getItem(rankedQuestCacheKey('u1'))).challenges;
  expect(quests[0].challengeBanner).toBeNull();
  expect(wallet.getVoteBalance()).toBe(4);
  // Held briefly so it doesn't pop over the camera before /vote_now takes its own hold.
  expect(wallet.getActiveVoteReward()).toBeNull();
  jest.advanceTimersByTime(1000);
  expect(wallet.getActiveVoteReward()).toMatchObject({
    id: 'challenge_completed:c1', source: 'challenge_completed', amount: 1, friend: sender, prompt: 'Red door',
  });
  wallet.dismissActiveVoteReward();

  // Back online: the upload lands with the server's grant for the same challenge.
  api.addPhoto.mockResolvedValue({
    success: true,
    photo: { _id: 'p1' },
    vote_rewards: [{ id: 'grant-1', source: 'challenge_completed', amount: 1, challenge_id: 'c1', pin_id: 'pin-1' }],
  });
  NetInfo.fetch.mockResolvedValue({ isConnected: true, isInternetReachable: true });
  await queue.processUploadQueue();
  await settle();

  expect(api.addPhoto).toHaveBeenCalled();
  expect(wallet.getActiveVoteReward()).toBeNull();
  expect(wallet.getVoteBalance()).toBe(4);
});

it('adds the first-photo +1 to the same pop-up when the quest is new to the user', async () => {
  NetInfo.fetch.mockResolvedValue({ isConnected: false, isInternetReachable: false });
  require('@/lib/pinChallengeCache').readPinMetaCache.mockResolvedValueOnce({ meta: { viewer_has_uploaded: false } });
  feed.getFeedState().pendingChallenges.push({ id: 'c3', pin_id: 'pin-3', prompt: 'Green car', sender });
  await queue.enqueueAddPhotoUpload({ sourceUri: 'file:///tmp/c.jpg', pinId: 'pin-3' });
  jest.advanceTimersByTime(1000);
  expect(wallet.getActiveVoteReward()).toMatchObject({ amount: 2, friend: sender });
  wallet.dismissActiveVoteReward();
  expect(wallet.getActiveVoteReward()).toBeNull();
});

it('leaves everything alone for a pin without a challenge', async () => {
  NetInfo.fetch.mockResolvedValue({ isConnected: false, isInternetReachable: false });
  const item = await queue.enqueueAddPhotoUpload({ sourceUri: 'file:///tmp/b.jpg', pinId: 'pin-9' });
  expect(item.completedChallengeIds).toEqual([]);
  expect(feed.getFeedState().pendingChallenges.map((ch) => ch.id)).toEqual(['c2']);
  expect(wallet.areRewardPopupsHeld()).toBe(false);
});
