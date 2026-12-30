/* eslint-env jest */
import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { AuthContext } from '../AuthContext';
import { OnboardingProvider, useOnboarding, useOnboardingControls } from '../useOnboarding';

const mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key) => mockStore[key] ?? null),
  setItem: jest.fn(async (key, value) => { mockStore[key] = value; }),
  removeItem: jest.fn(async (key) => { delete mockStore[key]; }),
}));
const mockSignOut = jest.fn(async () => {});
const mockCurrentUser = { providerData: [{ providerId: 'phone' }] };
jest.mock('@react-native-firebase/auth', () => jest.fn(() => ({ currentUser: mockCurrentUser, signOut: mockSignOut })));
jest.mock('@/hooks/AuthContext', () => ({ AuthContext: require('react').createContext(null) }));
jest.mock('@/lib/analytics', () => ({ trackStep: jest.fn() }));
jest.mock('@/lib/onboarding/api', () => ({
  completeOnboarding: jest.fn(async () => ({ ok: true, data: {} })),
  getSuggestions: jest.fn(async () => ({ ok: true, data: { items: [] } })),
  claimInvite: jest.fn(async () => ({ ok: true, data: { status: 'friends' } })),
}));
jest.mock('@/lib/onboarding/permissions', () => ({
  getNotifications: jest.fn(async () => ({ status: 'undetermined' })),
  getContacts: jest.fn(async () => ({ status: 'undetermined' })),
}));

const { trackStep } = require('@/lib/analytics');
const api = require('@/lib/onboarding/api');
const permissions = require('@/lib/onboarding/permissions');

const events = () => trackStep.mock.calls.map(([name, props]) => (props?.result ? `${name}:${props.result}` : name));
const settle = () => act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0); }); });
const active = { state: 'active' };
const PHONE_USER = { uid: 'u1', phoneNumber: '+15550100' };

// A tiny AuthContext: `auth.set({...})` changes it like the real one would.
async function start(initial = {}) {
  const auth = {
    value: { user: null, profile: null, loadingAuth: false, loadingProfile: false, ...initial },
    set(patch) { this.value = { ...this.value, ...patch }; view.rerender({}); },
  };
  const patchProfile = jest.fn((patch) => auth.set({ profile: { ...auth.value.profile, ...patch } }));
  const wrapper = ({ children }) => (
    <AuthContext.Provider value={{ ...auth.value, patchProfile }}>
      <OnboardingProvider>{children}</OnboardingProvider>
    </AuthContext.Provider>
  );
  const view = renderHook(() => ({ ...useOnboarding(), ...useOnboardingControls() }), { wrapper });
  await settle();
  return {
    get now() { return view.result.current; },
    get at() { return [view.result.current.phase, view.result.current.step]; },
    async auth(patch) { await act(async () => auth.set(patch)); await settle(); },
    async next(step, result, props) { await act(async () => view.result.current.advance(step, result, props)); await settle(); },
    async do(run) { await act(async () => run(view.result.current)); await settle(); },
    kill: view.unmount,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  Object.keys(mockStore).forEach((key) => delete mockStore[key]);
  permissions.getNotifications.mockResolvedValue({ status: 'undetermined' });
  permissions.getContacts.mockResolvedValue({ status: 'undetermined' });
  api.getSuggestions.mockResolvedValue({ ok: true, data: { items: [] } });
  api.completeOnboarding.mockResolvedValue({ ok: true, data: {} });
});

describe('a new user', () => {
  it('goes through every step in order, and ends', async () => {
    const app = await start();
    expect(app.at).toEqual(['pre', 'notif']);
    await app.next('notif', 'granted', { declines: 1 });
    expect(app.at).toEqual(['pre', 'video']);
    await app.next('video', 'skipped');
    expect(app.at).toEqual(['pre', 'login']);
    await app.next('login', 'phone');
    expect(app.at).toEqual(['pre', 'number']);
    await app.next('number', 'sent');
    expect(app.at).toEqual(['pre', 'code']);
    await app.auth({ user: PHONE_USER, loadingProfile: true }); // the auth listener, before the step's onNext
    expect(app.at).toEqual(['resolving', null]);
    await app.next('code', 'verified');
    await app.auth({ loadingProfile: false, profile: { uid: 'u1' } });
    expect(app.at).toEqual(['post', 'handle']); // has a number: no phone_link
    app.now.flow.set('handle', 'juno');
    await app.next('handle', 'claimed');
    expect(app.at).toEqual(['post', 'name']);
    app.now.flow.set('name', 'Juno');
    await app.next('name', 'saved');
    expect(app.at).toEqual(['post', 'photo']);
    await app.next('photo', 'skipped');
    await app.next('how', 'finished');
    expect(app.at).toEqual(['post', 'contacts']);
    await app.next('contacts', 'granted');
    api.getSuggestions.mockResolvedValue({ ok: true, data: { items: [{ uid: 'u9' }] } });
    app.now.flow.set('addedUids', ['u2']);
    await app.next('add_friends', 'added');
    expect(app.at).toEqual(['post', 'who_else']);
    expect(api.getSuggestions).toHaveBeenLastCalledWith({ basedOn: ['u2'] });
    expect(app.now.whoElse.items).toHaveLength(1);
    await app.next('who_else', 'none');
    await app.next('invite', 'skipped');
    expect(app.at).toEqual(['guide', 'first_quest']);
    expect(app.now.guideStep).toBe('card');
    await app.do((now) => now.finishGuide('finished'));
    expect(app.at).toEqual(['off', null]);
    expect(api.completeOnboarding).toHaveBeenCalledWith('finished');
    expect(events()).toEqual([
      'onb_notif_done:granted', 'onb_video_done:skipped', 'onb_login_done:phone', 'onb_number_done:sent', 'onb_code_done:verified',
      'onb_handle_done:claimed', 'username_created', 'onb_name_done:saved', 'onb_photo_done:skipped', 'onb_how_done:finished',
      'onb_contacts_done:granted', 'onb_add_friends_done:added', 'onb_who_else_done:none', 'onb_invite_done:skipped', 'onb_done:finished',
    ]);
    expect(trackStep).toHaveBeenCalledWith('onb_notif_done', { flow: 1, result: 'granted', declines: 1 });
  });

  it('reports permissions that were already answered, and skips conditional steps silently', async () => {
    permissions.getNotifications.mockResolvedValue({ status: 'granted' });
    permissions.getContacts.mockResolvedValue({ status: 'limited' });
    const app = await start();
    expect(app.at).toEqual(['pre', 'video']);
    await app.auth({ user: PHONE_USER, profile: { uid: 'u1', handle: 'j', photo_url: 'x', onboarding: active } });
    expect(app.at).toEqual(['post', 'how']); // reinstall, with a photo
    await app.next('how', 'finished');
    expect(app.at).toEqual(['post', 'contacts']); // allowed for an older text, so the new card is always shown
    expect(app.now.flow.get('contacts')).toBeUndefined();
    await app.next('contacts', 'limited');
    expect(app.at).toEqual(['post', 'add_friends']);
    await app.next('add_friends', 'nobody');
    expect(app.at).toEqual(['post', 'invite']); // nobody added: no "who else"
    expect(events()).toContain('onb_notif_done:already');
    expect(events().join()).not.toMatch(/who_else|photo/);
  });

  it('asks Apple users for a phone number, and keeps the name Apple gave before login', async () => {
    mockStore.onb_device_v1 = JSON.stringify({ step: 'login' });
    mockCurrentUser.providerData[0].providerId = 'apple.com';
    const app = await start();
    app.now.flow.set('appleName', 'Juno V');
    await app.auth({ user: { uid: 'u1' }, profile: { uid: 'u1' } });
    expect(app.at).toEqual(['post', 'phone_link']);
    expect(app.now.flow.get('appleName')).toBe('Juno V');
    expect(events()).toEqual(['onb_login_done:apple']);
    mockCurrentUser.providerData[0].providerId = 'phone';
  });

  it('ignores a late or repeated onNext', async () => {
    const app = await start();
    await app.next('notif', 'granted');
    await app.next('notif', 'declined');
    expect(app.at).toEqual(['pre', 'video']);
    expect(events()).toEqual(['onb_notif_done:granted']);
  });

  it('claims the invite that opened the app right after the handle, and retries at the next step', async () => {
    mockStore.onb_pending_invite_v1 = 'k7m2p9x';
    api.claimInvite.mockResolvedValueOnce({ ok: false, status: 0 });
    const app = await start({ user: PHONE_USER, profile: { uid: 'u1' } });
    app.now.flow.set('handle', 'juno');
    expect(api.claimInvite).not.toHaveBeenCalled();
    await app.next('handle', 'claimed');
    expect(api.claimInvite).toHaveBeenCalledWith('k7m2p9x', 'link');
    await app.next('name', 'saved');
    expect(api.claimInvite).toHaveBeenCalledTimes(2);
    await app.next('photo', 'skipped');
    expect(api.claimInvite).toHaveBeenCalledTimes(2);
  });

  it('goes back from the code and the number, and signs out from the handle', async () => {
    const app = await start();
    await app.next('notif', 'declined');
    await app.next('video', 'finished');
    await app.next('login', 'phone');
    await app.next('number', 'sent');
    await app.do((now) => now.goBack('code'));
    expect(app.at).toEqual(['pre', 'number']);
    await app.do((now) => now.goBack('number'));
    expect(app.at).toEqual(['pre', 'login']);
    await app.do((now) => now.goBack('login')); // the replay button
    expect(app.at).toEqual(['pre', 'video']);
    await app.next('video', 'finished');
    expect(app.at).toEqual(['pre', 'login']);
    await app.auth({ user: PHONE_USER, profile: { uid: 'u1' } });
    await app.do((now) => now.goBack('handle'));
    expect(mockSignOut).toHaveBeenCalled();
    await app.auth({ user: null, profile: null });
    expect(app.at).toEqual(['pre', 'login']);
  });
});

describe('back after the handle', () => {
  const at = async (step, { profile, flow } = {}) => {
    mockStore['onb_progress_v1:u1'] = JSON.stringify({ step, flow });
    return start({ user: PHONE_USER, profile: { uid: 'u1', handle: 'j', onboarding: active, ...profile } });
  };
  const back = async (app) => { await app.do((now) => now.goBack(app.at[1])); return app.at[1]; };

  it('goes from the invite to the name, and not to the handle, which is claimed', async () => {
    const app = await at('invite');
    expect(await back(app)).toBe('add_friends');
    expect(await back(app)).toBe('contacts');
    expect(await back(app)).toBe('how');
    expect(await back(app)).toBe('photo');
    expect(await back(app)).toBe('name');
    expect(await back(app)).toBe('name');
    expect(events()).toEqual([]);
    await app.next('name', 'saved');
    expect(app.at).toEqual(['post', 'photo']);
  });

  it('passes the contacts card if iOS says no, and a photo from before this sign-up', async () => {
    permissions.getContacts.mockResolvedValue({ status: 'denied' });
    const app = await at('add_friends', { profile: { photo_url: 'x' } });
    expect(await back(app)).toBe('how');
    expect(await back(app)).toBe('name');
  });

  it('goes back to a photo that was just picked', async () => {
    expect(await back(await at('how', { profile: { photo_url: 'x' }, flow: { photoUri: 'file:///p.jpg' } }))).toBe('photo');
  });
});

describe('killed and reopened', () => {
  it.each([
    ['notif', 'notif'], ['video', 'video'], ['login', 'login'], ['number', 'login'], ['code', 'login'],
  ])('at %s: %s', async (killedAt, resumesAt) => {
    mockStore.onb_device_v1 = JSON.stringify({ step: killedAt });
    expect((await start()).at).toEqual(['pre', resumesAt]);
  });

  it.each(['name', 'photo', 'how', 'contacts', 'add_friends', 'invite'])('at %s: same step', async (killedAt) => {
    mockStore['onb_progress_v1:u1'] = JSON.stringify({ step: killedAt, flow: { handle: 'j' } });
    const app = await start({ user: PHONE_USER, profile: { uid: 'u1', handle: 'j', onboarding: active } });
    expect(app.at).toEqual(['post', killedAt]);
    expect(app.now.flow.get('handle')).toBe('j');
    expect(events()).toEqual([]);
  });

  it('after claiming, before it was saved here: goes on to the name', async () => {
    mockStore['onb_progress_v1:u1'] = JSON.stringify({ step: 'handle' });
    const app = await start({ user: PHONE_USER, profile: { uid: 'u1', handle: 'j', onboarding: active } });
    expect(app.at).toEqual(['post', 'name']);
  });

  it('in the guide: back to the card, or over once the photo was queued', async () => {
    const auth = { user: PHONE_USER, profile: { uid: 'u1', handle: 'j', onboarding: active } };
    mockStore['onb_progress_v1:u1'] = JSON.stringify({ step: 'first_quest' });
    const app = await start(auth);
    await app.do((now) => now.setGuideStep('camera'));
    app.kill();
    const second = await start(auth);
    expect([second.now.phase, second.now.guideStep]).toEqual(['guide', 'card']);
    await second.do((now) => now.setGuideStep('vote'));
    second.kill();
    const third = await start(auth);
    expect(third.at).toEqual(['off', null]);
    expect(api.completeOnboarding).toHaveBeenCalledWith('finished');
  });

  it('tells the server at the next launch when it couldn’t before, without showing anything again', async () => {
    api.completeOnboarding.mockResolvedValue({ ok: false, status: 0 });
    const auth = { user: PHONE_USER, profile: { uid: 'u1', handle: 'j', onboarding: active } };
    mockStore['onb_progress_v1:u1'] = JSON.stringify({ step: 'first_quest', done: 'skipped' });
    const app = await start(auth);
    expect(app.at).toEqual(['off', null]);
    app.kill();
    await start(auth);
    expect(api.completeOnboarding.mock.calls).toEqual([['skipped'], ['skipped']]);
  });
});

describe('an existing user', () => {
  it('sees nothing, at launch or after a fetch, and sends no events', async () => {
    const app = await start({ user: PHONE_USER, loadingProfile: true });
    expect(app.at).toEqual(['resolving', null]);
    await app.auth({ loadingProfile: false, profile: { uid: 'u1', handle: 'jane' } });
    expect(app.at).toEqual(['off', null]);
    expect(events()).toEqual([]);
    expect(mockStore['onb_progress_v1:u1']).toBeUndefined();
  });

  it('starts at login after signing out, also when an older build showed them its intro', async () => {
    mockStore.app_intro_video_seen_v2 = 'true';
    expect((await start()).at).toEqual(['pre', 'login']);
    const app = await start({ user: PHONE_USER, profile: { uid: 'u1', handle: 'jane' } });
    await app.auth({ user: null, profile: null });
    expect(app.at).toEqual(['pre', 'login']);
  });

  it('is never onboarded because a profile failed to load', async () => {
    const app = await start({ user: PHONE_USER, loadingProfile: true, profileError: true });
    expect(app.at).toEqual(['resolving', null]);
  });
});
