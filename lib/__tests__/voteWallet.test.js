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
    expect(JSON.parse(mockStore.get('vote_wallet_v1:u1'))).toMatchObject({ balance: 3 });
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

describe('refill time', () => {
  it('is counted from now, so a wrong phone clock does not matter', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000); // a phone that thinks it is 1970
    wallet.applyVoteWallet({ balance: 0, refillInMs: 5000, freeDay: '2026-12-29' });
    expect(wallet.getVoteRefillAt() - Date.now()).toBe(5000);
    wallet.applyVoteWallet({ balance: 10, refillInMs: null, freeDay: '2026-12-29' });
    expect(wallet.getVoteRefillAt()).toBeNull();
    now.mockRestore();
  });

  it('a cached 0 is trusted only until its refill was due', async () => {
    mockStore.set('vote_wallet_v1:u1', JSON.stringify({ balance: 0, refillAt: Date.now() + 60000 }));
    await wallet.hydrateVoteWallet('u1');
    expect(wallet.getVoteBalance()).toBe(0);
    mockStore.set('vote_wallet_v1:u2', JSON.stringify({ balance: 0, refillAt: Date.now() - 1 }));
    await wallet.hydrateVoteWallet('u2');
    expect(wallet.getVoteBalance()).toBeNull();
  });
});

describe('Vote tab dot', () => {
  const answer = (freeDay, balance = 10) => wallet.applyVoteWallet({ balance, refillInMs: null, freeDay });
  const coldStart = async () => {
    jest.isolateModules(() => {
      wallet = require('../voteWallet');
    });
    await wallet.hydrateVoteWallet('u1');
  };

  it('lights at a daily reset only, clears once the tab is opened, and survives cold starts', async () => {
    await wallet.hydrateVoteWallet('u1');
    answer('2026-12-29');
    expect(wallet.hasNewDailyVotes()).toBe(false); // first launch: no dot
    answer('2026-12-29', 5); // hourly refill
    expect(wallet.hasNewDailyVotes()).toBe(false);

    await coldStart();
    answer('2026-12-29');
    expect(wallet.hasNewDailyVotes()).toBe(false); // same day

    await coldStart();
    answer('2026-12-30');
    expect(wallet.hasNewDailyVotes()).toBe(true);
    await coldStart();
    expect(wallet.hasNewDailyVotes()).toBe(true); // still unopened

    wallet.markDailyVotesSeen();
    expect(wallet.hasNewDailyVotes()).toBe(false);
    await coldStart();
    answer('2026-12-30');
    expect(wallet.hasNewDailyVotes()).toBe(false);
  });

  it('an answer that arrives before the cache is read does not lose the last opened day', async () => {
    mockStore.set('vote_wallet_v1:u1', JSON.stringify({ balance: 1, freeDay: '2026-12-28', seenDay: '2026-12-28' }));
    const hydrating = wallet.hydrateVoteWallet('u1');
    answer('2026-12-29');
    await hydrating;
    expect(wallet.hasNewDailyVotes()).toBe(true);
    expect(wallet.getVoteBalance()).toBe(10);
  });

  it('an app update from a build without the dot starts without it', async () => {
    mockStore.set('vote_wallet_v1:u1', JSON.stringify({ balance: 7 }));
    await wallet.hydrateVoteWallet('u1');
    answer('2026-12-29');
    expect(wallet.hasNewDailyVotes()).toBe(false);
  });
});

describe('one pop-up per photo', () => {
  const challenge = { id: 'g1', source: 'challenge_completed', amount: 1, challenge_id: 'c1', pin_id: 'p1', friend: { handle: 'sam' } };
  const first = { id: 'g2', source: 'first_upload', amount: 1, pin_id: 'p1' };

  it('merges a challenge and a first photo in the same quest into +2', () => {
    wallet.setVoteBalance(3);
    wallet.showVoteReward([first, challenge]);
    expect(wallet.getActiveVoteReward()).toMatchObject({ amount: 2, friend: { handle: 'sam' }, parts: [first, challenge] });
    expect(wallet.getVoteBalance()).toBe(5);
    wallet.dismissActiveVoteReward();
    expect(wallet.getActiveVoteReward()).toBeNull();
  });

  it('merges a late server reward into a pop-up that is still waiting, and keeps other quests apart', () => {
    wallet.showVoteReward({ ...challenge, id: wallet.challengeRewardId('c1') });
    wallet.showVoteReward([challenge, first]);
    expect(wallet.getActiveVoteReward().amount).toBe(2);
    wallet.showVoteReward({ ...first, id: 'g3', pin_id: 'p2' });
    wallet.dismissActiveVoteReward();
    expect(wallet.getActiveVoteReward()).toMatchObject({ pin_id: 'p2', amount: 1 });
  });

  it('shows an optimistic first photo once when the server confirms it', () => {
    wallet.showVoteReward({ id: wallet.firstUploadRewardId('p1'), source: 'first_upload', amount: 1, pin_id: 'p1' });
    wallet.dismissActiveVoteReward();
    wallet.showVoteReward(first);
    expect(wallet.getActiveVoteReward()).toBeNull();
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

  it('the featured pop-up waits its turn, adds no votes and reports itself as seen', () => {
    const onSeen = jest.fn();
    wallet.setVoteBalance(3);
    wallet.showVoteReward([{ id: 'a', source: 'challenge_sender', amount: 1 }], { markSeen: true });
    wallet.showVoteReward({ id: 'daily_featured:c1', source: 'daily_featured', prompt: 'Red', onSeen }, { markSeen: true });
    wallet.showVoteReward({ id: 'f', source: 'first_upload', amount: 1, pin_id: 'p1' });
    const shown = [];
    for (let reward = wallet.getActiveVoteReward(); reward; reward = wallet.getActiveVoteReward()) {
      shown.push(reward.source);
      wallet.dismissActiveVoteReward();
    }
    expect(shown).toEqual(['challenge_sender', 'daily_featured', 'first_upload']);
    expect(wallet.getVoteBalance()).toBe(4);
    expect(onSeen).toHaveBeenCalledTimes(1);
    expect(api.markVoteRewardsSeen).toHaveBeenCalledTimes(1);
    expect(api.markVoteRewardsSeen).toHaveBeenCalledWith(['a']);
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
