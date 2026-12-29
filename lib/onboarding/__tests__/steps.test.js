import { getStep, resolvePhase, startOfPost, startOfPre, STEPS } from '../steps';

const base = { loadingAuth: false, device: { step: 'login' }, replay: null, user: null, loadingProfile: false, profile: null, progress: null };
const user = { uid: 'u1' };

describe('resolvePhase (SPEC 1.4)', () => {
  it.each([
    ['auth loading', { loadingAuth: true }, 'loading', null],
    ['device progress loading', { device: null }, 'loading', null],
    ['signed out', { device: { step: 'video' } }, 'pre', 'video'],
    ['profile loading or failed: never onboarding', { user, loadingProfile: true }, 'resolving', null],
    ['no handle, local progress still loading', { user, profile: { uid: 'u1' } }, 'resolving', null],
    ['no handle', { user, profile: { uid: 'u1' }, progress: { uid: 'u1', step: 'handle' } }, 'post', 'handle'],
    ['existing user, waits for nothing', { user, profile: { handle: 'jane' } }, 'off', null],
    ['still active', { user, profile: { handle: 'j', onboarding: { state: 'active' } }, progress: { uid: 'u1', step: 'how' } }, 'post', 'how'],
    ['another account’s progress', { user, profile: { handle: 'j', onboarding: { state: 'active' } }, progress: { uid: 'u2', step: 'how' } }, 'resolving', null],
    ['guide', { user, profile: { handle: 'j', onboarding: { state: 'active' } }, progress: { uid: 'u1', step: 'first_quest' } }, 'guide', 'first_quest'],
    ['done here, server not told yet', { user, profile: { handle: 'j', onboarding: { state: 'active' } }, progress: { uid: 'u1', step: 'first_quest', done: 'finished' } }, 'off', null],
    ['done', { user, profile: { handle: 'j', onboarding: { state: 'done' } } }, 'off', null],
  ])('%s', (_name, input, phase, step) => {
    expect(resolvePhase({ ...base, ...input })).toEqual({ phase, step });
  });
});

describe('where a launch starts (SPEC 1.5)', () => {
  it.each([
    [null, false, 'notif'],
    [null, true, 'login'], // used an older build and signed out
    [{ step: 'notif' }, true, 'notif'],
    [{ step: 'video' }, false, 'video'],
    [{ step: 'number' }, false, 'login'],
    [{ step: 'code' }, false, 'login'],
  ])('signed out, %p, old intro seen %p: %s', (device, seen, step) => {
    expect(startOfPre(device, seen)).toBe(step);
  });

  it.each([
    [null, {}, 'phone_link'],
    [{ step: 'handle' }, {}, 'handle'],
    [{ step: 'invite' }, {}, 'phone_link'], // the server says no handle
    [{ step: 'invite' }, { handle: 'j' }, 'invite'],
    [{ step: 'first_quest' }, { handle: 'j' }, 'first_quest'],
    [null, { handle: 'j' }, 'photo'], // reinstall
    [{ step: 'gone_in_a_later_version' }, { handle: 'j' }, 'photo'],
  ])('signed in, %p, profile %p: %s', (saved, profile, step) => {
    expect(startOfPost(saved, profile)).toBe(step);
  });
});

it('has the 15 steps of the spec, in order', () => {
  expect(STEPS.map((step) => step.id)).toEqual([
    'notif', 'video', 'login', 'number', 'code', 'phone_link', 'handle', 'name', 'photo', 'how', 'contacts', 'add_friends',
    'who_else', 'invite', 'first_quest',
  ]);
  expect(getStep('first_quest').phase).toBe('guide');
});
