// How the video hands over to the login page: the film whose last picture is on screen, or nothing if it was skipped.
let film = null;
let filmStart = 0; // Date.now() at the film's first picture, going by where it was at the handover (and later by as much as its tail was late)
export const setFilmEnd = (video, positionMs = 0) => {
  film = video;
  filmStart = Date.now() - positionMs;
};
export function takeFilmEnd() {
  const taken = film;
  film = null;
  return taken;
}

// When the login page takes over, in film time.
export const handoverOf = (cues) => cues.handoverMs ?? cues.durationMs;
// How long the music goes on after that.
export const musicAfter = (cues) => cues.tail.startMs + cues.tail.durationMs - handoverOf(cues);

// When the next beat of the film's music is, as a Date.now() value. Just missed one? Then that one: now.
const JUST_MISSED_MS = 120;
export function nextBeat(beatMs) {
  const beat = Math.ceil((Date.now() - filmStart - JUST_MISSED_MS) / beatMs);
  return filmStart + beat * beatMs;
}
