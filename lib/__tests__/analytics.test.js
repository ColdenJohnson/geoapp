const store = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key) => store[key] ?? null),
  setItem: jest.fn(async (key, value) => { store[key] = value; }),
}));
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn(() => 'uuid-1') }));
jest.mock('@/lib/apiClient', () => ({ apiPost: jest.fn(async () => ({})) }));

const { apiPost } = require('@/lib/apiClient');
const { createSessionTracker, resetForTests, trackSignedIn, trackStep } = require('../analytics');

const sent = () => apiPost.mock.calls.flatMap(([, body]) => body.events.map((event) => event.name));
const settle = () => trackStep('login_viewed'); // resolves after everything queued before it

beforeEach(() => {
  jest.clearAllMocks();
  apiPost.mockImplementation(async () => ({}));
  Object.keys(store).forEach((key) => delete store[key]);
  resetForTests();
});

describe('steps', () => {
  it('records each step once, with the time it happened', async () => {
    await trackStep('login_viewed');
    await trackStep('login_viewed');
    trackSignedIn({ providerData: [{ providerId: 'phone' }] }, true);
    await settle();
    expect(sent()).toEqual(['login_viewed', 'signed_in']);
    expect(apiPost.mock.calls[1][1]).toEqual({
      anonId: 'uuid-1',
      events: [{ name: 'signed_in', at: expect.any(Number), props: { method: 'phone', new_account: true } }],
    });
  });

  it('does not measure installs that were already signed in when tracking arrived', async () => {
    trackSignedIn({ providerData: [] }, false);
    await trackStep('tip_quests');
    resetForTests(); // relaunch, then log out
    await trackStep('login_viewed');
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('keeps steps that failed to send, and sends them with the next one', async () => {
    apiPost.mockRejectedValueOnce(new Error('offline'));
    await trackStep('login_viewed');
    resetForTests(); // relaunch
    await trackStep('code_requested');
    expect(apiPost.mock.calls[1][1].events.map((event) => event.name)).toEqual(['login_viewed', 'code_requested']);
    await trackStep('username_created');
    expect(apiPost.mock.calls[2][1].events.map((event) => event.name)).toEqual(['username_created']);
  });
});

describe('sessions', () => {
  it('counts foreground time only, and starts a new session after 30 minutes away', () => {
    let time = 0;
    let ids = 0;
    const beats = [];
    const tracker = createSessionTracker({ send: (body) => beats.push([body.sessionId, body.activeSeconds]), now: () => time, newId: () => `s${(ids += 1)}` });
    tracker.open();
    time += 60000; tracker.beat();
    time += 30000; tracker.leave();
    tracker.leave(); // nothing new to say
    time += 10 * 60000; tracker.open(); // back after 10 minutes: same session
    time += 5000; tracker.leave();
    time += 31 * 60000; tracker.open();
    expect(beats).toEqual([['s1', 0], ['s1', 60], ['s1', 90], ['s1', 90], ['s1', 95], ['s2', 0]]);
  });
});
