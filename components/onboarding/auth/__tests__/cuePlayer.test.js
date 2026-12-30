/* eslint-env jest, node */
import * as Haptics from 'expo-haptics';
import CoreHaptics from 'react-native-haptic-feedback';
import { createCuePlayer } from '../cuePlayer';
import { __resetHapticsForTests, tap } from '@/lib/haptics';
import { tick } from '@/lib/onboarding/feel';

const fs = require('fs');
const path = require('path');

// The real cue files, so a new film is covered as soon as it is installed.
const DIR = path.join(__dirname, '../../../../assets/onboarding/videos');
const films = fs.readdirSync(DIR).filter((name) => name.endsWith('.cues.json'))
  .map((name) => JSON.parse(fs.readFileSync(path.join(DIR, name), 'utf8')));

const fired = () => [Haptics.selectionAsync, Haptics.impactAsync, Haptics.notificationAsync, CoreHaptics.triggerPattern]
  .reduce((sum, fn) => sum + fn.mock.calls.length, 0);

let now;
beforeEach(() => {
  jest.clearAllMocks();
  __resetHapticsForTests();
  now = 1_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
});
afterEach(() => Date.now.mockRestore());

// Plays a film with a frame every `frame` ms.
function watch(film, frame) {
  const step = createCuePlayer(film.haptics);
  for (let at = 0; at <= film.durationMs; at += frame) {
    now = 1_000_000 + at;
    step(at);
  }
}

describe.each(films.map((film) => [film.id, film]))('%s', (_, film) => {
  it('plays every cue once at 60 fps', () => {
    watch(film, 1000 / 60);
    expect(fired()).toBe(film.haptics.length);
  });

  it('plays every cue on a slow phone, where late frames bring cues together', () => {
    watch(film, 100);
    expect(fired()).toBe(film.haptics.length);
  });
});

it('covers films with cues under 120 ms apart, which the throttle for screens would drop', () => {
  const closest = films.map(({ haptics }) => Math.min(...haptics.slice(1).map((cue, i) => cue.t - haptics[i].t)));
  expect(Math.min(...closest)).toBeLessThan(120);
});

it('still throttles the haptics of screens', () => {
  tap();
  now += 100;
  tap(); // lib/haptics: 120 ms
  expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  tick();
  now += 40;
  tick(); // lib/onboarding/feel: 60 ms
  expect(Haptics.selectionAsync).toHaveBeenCalledTimes(2);
});

it('drops cues that are over 120 ms late, and plays none twice', () => {
  const step = createCuePlayer([{ t: 0, k: 'heavy' }, { t: 400, k: 'light' }]);
  step(390);
  step(395);
  expect(Haptics.impactAsync.mock.calls).toEqual([['light']]);
});
