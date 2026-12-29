const mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key) => mockStore[key] ?? null),
  setItem: jest.fn(async (key, value) => { mockStore[key] = value; }),
  removeItem: jest.fn(async (key) => { delete mockStore[key]; }),
}));
jest.mock('@/lib/onboarding/api', () => ({ claimInvite: jest.fn() }));

const Brightness = require('expo-brightness');
const { raiseBrightness, restoreBrightness } = require('../brightness');
const { claimPendingInvite, parseInviteCode } = require('../pendingInvite');
const { claimInvite } = require('../api');

beforeEach(() => {
  jest.clearAllMocks();
  Object.keys(mockStore).forEach((key) => delete mockStore[key]);
});

describe('brightness', () => {
  let level;
  beforeEach(() => {
    level = 0.4;
    Brightness.getBrightnessAsync.mockImplementation(async () => level);
    Brightness.setBrightnessAsync.mockImplementation(async (value) => { level = value; });
  });

  it('goes to full and back, also when leaving and returning quickly', async () => {
    raiseBrightness();
    restoreBrightness();
    raiseBrightness();
    await raiseBrightness();
    expect(level).toBe(1);
    await restoreBrightness();
    expect(level).toBe(0.4);
  });

  it('comes back at the next launch after a kill, even if that launch raises it again first', async () => {
    await raiseBrightness();
    await raiseBrightness(); // relaunched at the video, still at full
    await restoreBrightness();
    expect(level).toBe(0.4);
  });

  it('leaves a level the user has changed since alone', async () => {
    await raiseBrightness();
    level = 0.7;
    await restoreBrightness();
    expect(level).toBe(0.7);
    await restoreBrightness();
    expect(level).toBe(0.7);
  });
});

describe('invite links', () => {
  it.each([
    ['https://newside.quest/invite/k7m2p9x', 'k7m2p9x'],
    ['https://newside.quest/invite/K7M2P9X?utm=a', 'k7m2p9x'],
    ['sidequest://invite/k7m2p9x', 'k7m2p9x'],
    ['https://evil.example/invite/k7m2p9x', null],
    ['https://newside.quest/view_photochallenge?id=1', null],
    ['https://newside.quest/invite/short', null],
    [null, null],
  ])('%s -> %s', (url, code) => expect(parseInviteCode(url)).toBe(code));

  it('keeps the code until the server has answered', async () => {
    mockStore.onb_pending_invite_v1 = 'k7m2p9x';
    claimInvite.mockResolvedValueOnce({ ok: false, status: 0 }).mockResolvedValueOnce({ ok: false, status: 429 })
      .mockResolvedValueOnce({ ok: false, status: 404 });
    await claimPendingInvite();
    await claimPendingInvite();
    expect(mockStore.onb_pending_invite_v1).toBe('k7m2p9x');
    await claimPendingInvite();
    await claimPendingInvite();
    expect(claimInvite).toHaveBeenCalledTimes(3);
  });
});

describe('permissions', () => {
  const load = (isDev) => {
    let modules;
    const before = global.__DEV__;
    global.__DEV__ = isDev;
    jest.isolateModules(() => { modules = { permissions: require('../permissions'), dev: require('../dev'), contacts: require('expo-contacts') }; });
    return { ...modules, done: () => { global.__DEV__ = before; } };
  };

  it('simulates the prompt in dev: asks once, then remembers', async () => {
    mockStore.dev_onboarding_v1 = JSON.stringify({ simulate: true, answers: {} });
    const { permissions, dev, done } = load(true);
    expect(await permissions.getNotifications()).toEqual({ status: 'undetermined', simulated: true });
    const answer = permissions.requestNotifications();
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    expect(dev.getPrompt().kind).toBe('notifications');
    dev.getPrompt().answer('denied');
    expect(await answer).toEqual({ status: 'denied', simulated: true });
    expect(await permissions.requestNotifications()).toEqual({ status: 'denied', simulated: true });
    done();
  });

  it('can never simulate in a release build, whatever is stored', async () => {
    mockStore.dev_onboarding_v1 = JSON.stringify({ simulate: true, answers: { contacts: 'granted' } });
    const { permissions, dev, done } = load(false);
    expect((await permissions.requestNotifications()).simulated).toBe(false);
    expect((await permissions.requestContacts()).simulated).toBe(false);
    expect((await permissions.getContacts()).simulated).toBe(false);
    expect(await permissions.getFixtureContacts()).toBeNull();
    expect(dev.getPrompt()).toBeNull();
    done();
  });

  it('reports limited contacts access', async () => {
    const { permissions, contacts, done } = load(false);
    contacts.getPermissionsAsync.mockResolvedValueOnce({ status: 'granted', accessPrivileges: 'limited' });
    expect(await permissions.getContacts()).toEqual({ status: 'limited', simulated: false });
    done();
  });
});
