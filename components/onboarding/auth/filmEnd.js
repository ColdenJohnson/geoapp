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

// The Date.now() values of `count` moments in that music: its notes, from the cue file. Without them, spread over the first half.
export function momentsAfter(cues, count) {
  const { accentsMs = [] } = cues.tail;
  const from = handoverOf(cues);
  const step = musicAfter(cues) / 2 / count;
  return Array.from({ length: count }, (_, i) => filmStart + (accentsMs.length >= count ? accentsMs[i] : from + (i + 1) * step));
}
