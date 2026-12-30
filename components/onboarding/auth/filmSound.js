// The film's players. The login page takes over the picture before the film's sound has ended (handoverMs in the cue file), and a
// calm tail goes on under the login, number and code pages, so the players outlive the film's screen and live here. As long as
// one of them exists, the user's own music waits (patches/expo-video).
import { AppState } from 'react-native';
import { createVideoPlayer } from 'expo-video';

import { musicAfter } from '@/components/onboarding/auth/filmEnd';

const FRAME_MS = 16;
const LEAD_MS = 200; // the time a phone needs to start the tail, until it is measured
const LEAD_MAX_MS = 400;
const FADE_MS = 400;
const FADE_STEPS = 10;
const LATE_MS = 3000; // a phone call can stop the sound without an end event: it is released this long after it should have ended

let sound = null; // the one that can still be controlled. film and tail in it are null once released

function release(s, name) {
  const player = s[name];
  if (!player) return;
  s[name] = null;
  player.pause();
  player.release();
}
// Never while its picture is on screen.
const releaseFilm = (s) => { if (s.viewGone && s.filmOver) release(s, 'film'); };

function end(s) {
  if (sound === s) sound = null;
  globalThis.clearInterval(s.watch);
  globalThis.clearInterval(s.fade);
  globalThis.clearTimeout(s.timer);
  s.appState.remove();
  s.filmOver = true;
  s.film?.pause();
  releaseFilm(s);
  release(s, 'tail');
}

// Loads both, without playing. The picture shows `film`.
export function openFilm(video) {
  closeFilm();
  const s = { cues: video.cues, film: createVideoPlayer(video.source), tail: createVideoPlayer(video.tail), leadMs: null };
  sound = s;
  s.film.audioMixingMode = 'doNotMix';
  s.tail.bufferOptions = { waitsToMinimizeStalling: false }; // starts sooner
  s.film.addListener('playToEnd', () => { s.filmOver = true; releaseFilm(s); });
  s.tail.addListener('playToEnd', () => end(s));
  s.tail.addListener('statusChange', ({ status }) => { if (status === 'error') release(s, 'tail'); });
  s.appState = AppState.addEventListener('change', (state) => {
    if (state !== 'background') return;
    if (s.handedOver) end(s);
    else if (s.tailOn) release(s, 'tail'); // the film goes on when the user comes back, but not the tail
  });
  return s;
}

// Starting a player takes 50 to 300 ms, depending on the phone. So the tail plays silently for a moment while the film begins, to
// see how long. Not earlier: it would stop the user's own music.
function rehearse(s) {
  if (!s.rehearsedAt) {
    s.rehearsedAt = Date.now();
    s.tail.volume = 0;
    s.tail.play();
  } else if (s.tail.currentTime) {
    s.leadMs = Math.min(LEAD_MAX_MS, Date.now() - s.rehearsedAt - s.tail.currentTime * 1000);
    s.tail.pause();
    s.tail.currentTime = 0;
  }
}

export function playFilm() {
  const s = sound;
  if (!s) return;
  s.playing = true;
  s.film.play();
  if (s.tailOn) {
    s.tail?.play();
    return;
  }
  // By the film's position, not by a timer: the film may stall.
  s.watch = globalThis.setInterval(() => {
    if (s.leadMs === null && s.tail?.status === 'readyToPlay') rehearse(s);
    if (s.film && s.film.currentTime * 1000 < s.cues.tail.startMs - (s.leadMs ?? LEAD_MS)) return;
    globalThis.clearInterval(s.watch);
    s.tailOn = true;
    if (!s.tail) return;
    s.tail.volume = s.cues.tail.volume;
    s.tail.play();
  }, FRAME_MS);
}

export function pauseFilm() {
  if (!sound) return;
  sound.playing = false;
  globalThis.clearInterval(sound.watch);
  sound.film.pause();
  if (!sound.tail) return;
  sound.tail.pause();
  if (sound.tailOn || sound.leadMs !== null) return;
  sound.rehearsedAt = 0; // again next time
  sound.tail.currentTime = 0;
}

export function muteFilm(muted) {
  if (!sound) return;
  sound.film.muted = muted;
  if (sound.tail) sound.tail.muted = muted;
}

// How much later than planned the tail started, going by where both are now. 0 while it isn't playing.
export function tailLateMs() {
  if (!sound?.tailOn || !sound.film || !sound.tail?.currentTime) return 0;
  return (sound.film.currentTime - sound.tail.currentTime) * 1000 - sound.cues.tail.startMs;
}

// The login page has the picture now, and the sound goes on. Not if it is muted: nobody could turn it on again.
export function handOver() {
  const s = sound;
  if (!s) return;
  s.handedOver = true;
  if (s.film.muted) end(s);
  else s.timer = globalThis.setTimeout(() => end(s), musicAfter(s.cues) + LATE_MS);
}

// Stops both for good, with a short fade if they can be heard.
export function closeFilm() {
  const s = sound;
  if (!s) return;
  if (!s.playing || s.film?.muted) {
    end(s);
    return;
  }
  sound = null; // nothing can start it again
  globalThis.clearInterval(s.watch);
  let left = FADE_STEPS;
  s.fade = globalThis.setInterval(() => {
    left -= 1;
    if (s.film) s.film.volume = left / FADE_STEPS;
    if (s.tailOn && s.tail) s.tail.volume = (s.cues.tail.volume * left) / FADE_STEPS;
    if (!left) end(s);
  }, FADE_MS / FADE_STEPS);
}

// The film's screen is gone.
export function detachFilm(s) {
  s.viewGone = true;
  if (sound === s && !s.handedOver) closeFilm();
  else releaseFilm(s);
}
