const store = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key) => store[key] ?? null),
  setItem: jest.fn(async (key, value) => { store[key] = value; }),
}));
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn(() => 'uuid-1') }));
jest.mock('@/lib/apiClient', () => ({ apiPost: jest.fn(async () => ({})) }));

const { apiPost } = require('@/lib/apiClient');
const { createSessionTracker, flushSteps, resetForTests, trackSignedIn, trackStep } = require('../analytics');

const sent = () => apiPost.mock.calls.flatMap(([, body]) => body.events.map((event) => event.name));
const settle = () => flushSteps(); // resolves after everything queued before it

beforeEach(() => {
  jest.clearAllMocks();
  apiPost.mockImplementation(async () => ({}));
  Object.keys(store).forEach((key) => delete store[key]);
  resetForTests();
});

describe('steps', () => {
  it('records each step once, with the time it happened', async () => {
    trackStep('login_viewed');
    trackStep('login_viewed');
    trackSignedIn({ providerData: [{ providerId: 'phone' }] }, true);
    await settle();
    expect(apiPost).toHaveBeenCalledTimes(1);
    expect(apiPost.mock.calls[0][1]).toEqual({
      anonId: 'uuid-1',
      events: [
        { name: 'login_viewed', at: expect.any(Number), props: undefined },
        { name: 'signed_in', at: expect.any(Number), props: { method: 'phone', new_account: true } },
      ],
    });
  });

  it('waits 2 seconds after the last step, then sends them together', async () => {
    jest.useFakeTimers();
    await trackStep('onb_notif_viewed', { flow: 1 });
    await jest.advanceTimersByTimeAsync(1500);
    await trackStep('onb_notif_done', { flow: 1, result: 'granted' });
    await jest.advanceTimersByTimeAsync(1500);
    expect(apiPost).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(600);
    expect(sent()).toEqual(['onb_notif_viewed', 'onb_notif_done']);
    jest.useRealTimers();
  });

  it('sends 40 steps recorded offline in chunks, and resends only the chunk that failed', async () => {
    for (let i = 0; i < 40; i += 1) trackStep(`onb_${i}`);
    apiPost.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('offline'));
    await settle();
    expect(apiPost.mock.calls.map(([, body]) => body.events.length)).toEqual([15, 15]);
    await settle();
    expect(apiPost.mock.calls.map(([, body]) => body.events.length)).toEqual([15, 15, 15, 10]);
    expect(new Set(sent()).size).toBe(40);
  });

  it('measures an install that has an onboarding event before signing in', async () => {
    trackStep('onb_notif_done');
    trackSignedIn({ providerData: [{ providerId: 'phone' }] }, true);
    await settle();
    expect(sent()).toEqual(['onb_notif_done', 'signed_in']);
  });

  it('does not measure installs that were already signed in when tracking arrived', async () => {
    trackSignedIn({ providerData: [] }, false);
    await trackStep('tip_quests');
    resetForTests(); // relaunch, then log out
    await trackStep('login_viewed');
    await settle();
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('keeps steps that failed to send, and sends them with the next one', async () => {
    apiPost.mockRejectedValueOnce(new Error('offline'));
    trackStep('login_viewed');
    await settle();
    resetForTests(); // relaunch
    trackStep('code_requested');
    await settle();
    expect(apiPost.mock.calls[1][1].events.map((event) => event.name)).toEqual(['login_viewed', 'code_requested']);
    trackStep('username_created');
    await settle();
    expect(apiPost.mock.calls[2][1].events.map((event) => event.name)).toEqual(['username_created']);
  });
});

it('saves a step at once while an earlier send is still waiting', async () => {
  let answer;
  apiPost.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
  trackStep('login_viewed');
  const sending = flushSteps();
  while (!answer) await new Promise(setImmediate); // eslint-disable-line no-await-in-loop
  await trackStep('code_requested');
  expect(Object.keys(JSON.parse(store.analytics_install_v1).steps)).toEqual(['login_viewed', 'code_requested']);
  answer({});
  await sending;
  await settle();
  expect(sent()).toEqual(['login_viewed', 'code_requested']);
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
