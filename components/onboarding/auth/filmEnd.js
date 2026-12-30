// How the video hands over to the login page: the film whose last picture is on screen, or nothing if it was skipped.
let film = null;
export const setFilmEnd = (video) => { film = video; };
export function takeFilmEnd() {
  const taken = film;
  film = null;
  return taken;
}

// When the login page takes over, in film time.
export const handoverOf = (cues) => cues.handoverMs ?? cues.durationMs;
// How long the music goes on after that.
export const musicAfter = (cues) => cues.tail.startMs + cues.tail.durationMs - handoverOf(cues);
