// How the video hands over to the login page: the film whose last frame is on screen, or nothing if it was skipped.
let film = null;
export const setFilmEnd = (video) => { film = video; };
export function takeFilmEnd() {
  const taken = film;
  film = null;
  return taken;
}
