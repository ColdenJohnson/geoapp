const mockStore = new Map();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn((k) => Promise.resolve(mockStore.has(k) ? mockStore.get(k) : null)),
  setItem: jest.fn((k, v) => {
    mockStore.set(k, v);
    return Promise.resolve();
  }),
  removeItem: jest.fn((k) => {
    mockStore.delete(k);
    return Promise.resolve();
  }),
}));
jest.mock('expo-image', () => ({ Image: { prefetch: jest.fn(() => Promise.resolve(true)) } }));
jest.mock('../api', () => ({
  fetchGlobalDuelPool: jest.fn(),
  fetchPostUploadDuels: jest.fn(),
  refreshGlobalDuelToken: jest.fn(),
  fetchVoteWallet: jest.fn(),
  markVoteRewardsSeen: jest.fn(),
  isTokenFresh: (exp) => Date.parse(exp) - Date.now() > 15000,
}));

const flush = () => new Promise((r) => setImmediate(r));
const DAY = 24 * 60 * 60 * 1000;
const inDays = (d) => new Date(Date.now() + d * DAY).toISOString();
const pair = (a, b, { exp = inDays(7), thumb = true } = {}) => ({
  photos: [
    { _id: a, file_url: `https://f/${a}`, thumb_url: thumb ? `https://t/${a}` : undefined },
    { _id: b, file_url: `https://f/${b}` },
  ],
  photoIds: [a, b],
  pairKey: [a, b].sort().join(':'),
  voteToken: `tok-${a}${b}`,
  expiresAt: exp,
  kind: 'global',
});

let api;
let pool;
let wallet;
let Image;
function load() {
  jest.isolateModules(() => {
    api = require('../api');
    pool = require('../globalDuelQueue');
    wallet = require('../voteWallet');
    Image = require('expo-image').Image;
  });
}

beforeEach(() => {
  mockStore.clear();
  jest.clearAllMocks();
  load();
});

describe('globalDuelQueue persisted pool', () => {
  it('serves persisted pairs synchronously after hydrate, without waiting on the network', async () => {
    mockStore.set('global_duel_pool_v2:u1', JSON.stringify({ pool: [pair('a', 'b'), pair('c', 'd')], stash: [], consumed: [] }));
    api.fetchGlobalDuelPool.mockReturnValue(new Promise(() => {})); // network never answers
    await pool.hydrateGlobalDuelPool('u1');
    expect(pool.getCurrentGlobalDuelPair().pairKey).toBe('a:b');
    pool.ensurePreloadedGlobalDuels();
    expect(pool.getCurrentGlobalDuelPair().pairKey).toBe('a:b');
  });

  it('drops expired pairs on hydrate and persists the pruned pool', async () => {
    mockStore.set(
      'global_duel_pool_v2:u1',
      JSON.stringify({ pool: [pair('a', 'b', { exp: inDays(-1) }), pair('c', 'd')], stash: [], consumed: [] })
    );
    await pool.hydrateGlobalDuelPool('u1');
    expect(pool.getGlobalDuelPoolSize()).toBe(1);
    expect(pool.getCurrentGlobalDuelPair().pairKey).toBe('c:d');
    expect(JSON.parse(mockStore.get('global_duel_pool_v2:u1')).pool).toHaveLength(1);
  });

  it('first pair appears as soon as any pair arrives, fills the visible pool before the stash and persists per uid', async () => {
    await pool.hydrateGlobalDuelPool('u1');
    const listener = jest.fn();
    pool.subscribeGlobalDuelPool(listener);
    api.fetchGlobalDuelPool.mockResolvedValue({
      items: [pair('a', 'b'), pair('c', 'd'), pair('e', 'f'), pair('g', 'h'), pair('i', 'j'), pair('k', 'l')],
      balance: 5,
    });
    await pool.ensurePreloadedGlobalDuels();
    expect(listener).toHaveBeenCalled();
    expect(pool.getCurrentGlobalDuelPair().pairKey).toBe('a:b');
    expect(wallet.getVoteBalance()).toBe(5);
    const saved = JSON.parse(mockStore.get('global_duel_pool_v2:u1'));
    expect(saved.pool).toHaveLength(4);
    expect(saved.stash).toHaveLength(2);
  });

  it('never adds duplicates or pairs already voted on', async () => {
    await pool.hydrateGlobalDuelPool('u1');
    api.fetchGlobalDuelPool.mockResolvedValue({
      items: [pair('a', 'b'), pair('b', 'a'), pair('c', 'd')],
      balance: null,
    });
    await pool.ensurePreloadedGlobalDuels();
    expect(pool.getGlobalDuelPoolSize()).toBe(2);
    pool.advanceGlobalDuelQueue(); // votes a:b
    api.fetchGlobalDuelPool.mockResolvedValue({ items: [pair('a', 'b'), pair('c', 'd'), pair('x', 'y')], balance: null });
    await pool.ensurePreloadedGlobalDuels();
    const keys = [];
    while (pool.getCurrentGlobalDuelPair()) {
      keys.push(pool.getCurrentGlobalDuelPair().pairKey);
      pool.advanceGlobalDuelQueue();
    }
    expect(keys.slice(0, 2)).toEqual(['c:d', 'x:y']);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain('a:b');
  });

  it('refills in the background only when fewer than 4 pairs remain', async () => {
    const full = Array.from({ length: 8 }, (_, i) => pair(`p${i}`, `q${i}`));
    mockStore.set('global_duel_pool_v2:u1', JSON.stringify({ pool: full.slice(0, 5), stash: full.slice(5), consumed: [] }));
    await pool.hydrateGlobalDuelPool('u1');
    api.fetchGlobalDuelPool.mockResolvedValue({ items: [], balance: null });
    pool.advanceGlobalDuelQueue(); // 4 left
    expect(api.fetchGlobalDuelPool).not.toHaveBeenCalled();
    pool.advanceGlobalDuelQueue(); // 3 left
    await flush();
    expect(api.fetchGlobalDuelPool).toHaveBeenCalledTimes(1);
  });

  it('refreshes near-expiry tokens in parallel and keeps still-valid ones when refresh fails', async () => {
    mockStore.set(
      'global_duel_pool_v2:u1',
      JSON.stringify({ pool: [pair('a', 'b', { exp: inDays(0.5) }), pair('c', 'd', { exp: inDays(0.5) })], stash: [], consumed: [] })
    );
    await pool.hydrateGlobalDuelPool('u1');
    api.refreshGlobalDuelToken.mockImplementation((a) =>
      a === 'a' ? Promise.resolve({ voteToken: 'new-ab', expiresAt: inDays(7) }) : Promise.reject(new Error('x'))
    );
    api.fetchGlobalDuelPool.mockResolvedValue({ items: [], balance: null });
    await pool.ensurePreloadedGlobalDuels();
    expect(api.refreshGlobalDuelToken).toHaveBeenCalledTimes(2);
    // c:d kept its (still valid) token; a:b got the new one
    expect(pool.getCurrentGlobalDuelPair().voteToken).toBe('new-ab');
  });

  it('prefetches thumb then full image for the next pairs', async () => {
    mockStore.set('global_duel_pool_v2:u1', JSON.stringify({ pool: [pair('a', 'b')], stash: [], consumed: [] }));
    await pool.hydrateGlobalDuelPool('u1');
    const uris = Image.prefetch.mock.calls.map((c) => c[0]);
    expect(uris.indexOf('https://t/a')).toBeLessThan(uris.indexOf('https://f/a'));
    expect(uris).toContain('https://f/b');
  });

  it('restores a pair rejected for lack of votes back to the head', async () => {
    mockStore.set('global_duel_pool_v2:u1', JSON.stringify({ pool: [pair('a', 'b'), pair('c', 'd')], stash: [], consumed: [] }));
    await pool.hydrateGlobalDuelPool('u1');
    const head = pool.getCurrentGlobalDuelPair();
    pool.advanceGlobalDuelQueue();
    pool.restoreGlobalDuelPair(head);
    expect(pool.getCurrentGlobalDuelPair().pairKey).toBe('a:b');
  });
});

describe('postUploadDuels', () => {
  let post;
  beforeEach(() => {
    jest.isolateModules(() => {
      api = require('../api');
      pool = require('../globalDuelQueue');
      post = require('../postUploadDuels');
    });
  });

  it('prefers a pair prefetched for the pin, then falls back to pool and offline stash', async () => {
    mockStore.set('global_duel_pool_v2:u1', JSON.stringify({ pool: [pair('g', 'h')], stash: [pair('s', 't')], consumed: [] }));
    await pool.hydrateGlobalDuelPool('u1');
    api.fetchPostUploadDuels.mockResolvedValue({ items: [{ ...pair('p', 'q'), kind: 'post_upload' }], balance: null });
    api.fetchGlobalDuelPool.mockResolvedValue({ items: [], balance: null });

    expect(post.peekPostUploadPair('pin1').pairKey).toBe('g:h');
    await post.prefetchPostUploadDuels('pin1');
    const first = post.peekPostUploadPair('pin1');
    expect(first.pairKey).toBe('p:q');
    post.consumePostUploadPair(first);
    expect(post.peekPostUploadPair('pin1').pairKey).toBe('g:h');
    post.consumePostUploadPair(post.peekPostUploadPair('pin1'));
    expect(post.peekPostUploadPair('pin1').pairKey).toBe('s:t');
    await flush();
  });
});
