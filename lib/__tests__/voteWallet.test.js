const mockStore = new Map();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn((k) => Promise.resolve(mockStore.has(k) ? mockStore.get(k) : null)),
  setItem: jest.fn((k, v) => {
    mockStore.set(k, v);
    return Promise.resolve();
  }),
}));
jest.mock('../api', () => ({
  fetchVoteWallet: jest.fn(),
  markVoteRewardsSeen: jest.fn(() => Promise.resolve(true)),
}));

let api;
let wallet;
beforeEach(() => {
  mockStore.clear();
  jest.clearAllMocks();
  jest.isolateModules(() => {
    api = require('../api');
    wallet = require('../voteWallet');
  });
});

describe('voteWallet balance', () => {
  it('is unknown (null) until cached or fetched, then shows the cached balance instantly', async () => {
    expect(wallet.getVoteBalance()).toBeNull();
    mockStore.set('vote_wallet_v1:u1', JSON.stringify({ balance: 7 }));
    await wallet.hydrateVoteWallet('u1');
    expect(wallet.getVoteBalance()).toBe(7);
  });

  it('refresh updates and caches the balance and returns unseen rewards', async () => {
    await wallet.hydrateVoteWallet('u1');
    const listener = jest.fn();
    wallet.subscribeVoteWallet(listener);
    api.fetchVoteWallet.mockResolvedValue({ balance: 3, unseenRewards: [{ id: 'r1' }] });
    await expect(wallet.refreshVoteWallet()).resolves.toEqual([{ id: 'r1' }]);
    expect(wallet.getVoteBalance()).toBe(3);
    expect(listener).toHaveBeenCalled();
    expect(JSON.parse(mockStore.get('vote_wallet_v1:u1'))).toEqual({ balance: 3 });
  });

  it('keeps the cached balance when the fetch fails', async () => {
    mockStore.set('vote_wallet_v1:u1', JSON.stringify({ balance: 2 }));
    await wallet.hydrateVoteWallet('u1');
    api.fetchVoteWallet.mockRejectedValue(new Error('offline'));
    await expect(wallet.refreshVoteWallet()).resolves.toEqual([]);
    expect(wallet.getVoteBalance()).toBe(2);
  });

  it('clamps balance at 0', () => {
    wallet.setVoteBalance(-1);
    expect(wallet.getVoteBalance()).toBe(0);
  });
});

describe('vote reward queue', () => {
  it('queues rewards in order, de-duplicates by id and marks seen on dismiss', () => {
    wallet.showVoteReward([{ id: 'a', amount: 1 }, { id: 'b', amount: 1 }], { markSeen: true });
    wallet.showVoteReward([{ id: 'a', amount: 1 }], { markSeen: true });
    expect(wallet.getActiveVoteReward().id).toBe('a');
    wallet.dismissActiveVoteReward();
    expect(api.markVoteRewardsSeen).toHaveBeenCalledWith(['a']);
    expect(wallet.getActiveVoteReward().id).toBe('b');
    wallet.dismissActiveVoteReward();
    expect(wallet.getActiveVoteReward()).toBeNull();
  });

  it('upload rewards bump the local balance and are not re-marked seen', () => {
    wallet.setVoteBalance(2);
    wallet.showVoteReward([{ id: 'u', amount: 1 }]);
    expect(wallet.getVoteBalance()).toBe(3);
    wallet.dismissActiveVoteReward();
    expect(api.markVoteRewardsSeen).not.toHaveBeenCalled();
  });

  it('holds rewards while the post-upload vote is open', () => {
    const release = wallet.holdVoteRewards();
    wallet.showVoteReward({ id: 'h' });
    expect(wallet.getActiveVoteReward()).toBeNull();
    release();
    expect(wallet.getActiveVoteReward().id).toBe('h');
  });
});

describe('voteWallet optimistic challenge rewards', () => {
  it("shows a challenge's +1 once and counts it once when the server's grant arrives", async () => {
    mockStore.set('vote_wallet_v1:u1', JSON.stringify({ balance: 3 }));
    await wallet.hydrateVoteWallet('u1');
    wallet.showVoteReward({ id: wallet.challengeRewardId('c1'), source: 'challenge_completed', amount: 1, challenge_id: 'c1' });
    wallet.showVoteReward([{ id: 'grant-1', source: 'challenge_completed', amount: 1, challenge_id: 'c1' }]);
    expect(wallet.getVoteBalance()).toBe(4);
    expect(wallet.getActiveVoteReward().id).toBe('challenge_completed:c1');
    wallet.dismissActiveVoteReward();
    expect(wallet.getActiveVoteReward()).toBeNull();
  });

  it('holdRewardPopups holds the pop-up and reports the hold for achievements', () => {
    wallet.showVoteReward({ id: 'r1', amount: 1 });
    const release = wallet.holdRewardPopups();
    expect(wallet.areRewardPopupsHeld()).toBe(true);
    expect(wallet.getActiveVoteReward()).toBeNull();
    release();
    expect(wallet.areRewardPopupsHeld()).toBe(false);
    expect(wallet.getActiveVoteReward().id).toBe('r1');
  });
});
