// The hype video (SPEC 8.2), "Same Sky". Install another with scripts/install-onboarding-video.sh.
export const VIDEO = {
  id: 'wall-5',
  source: require('./wall-5.mp4'),
  poster: require('./wall-5.poster.jpg'),
  end: require('./wall-5.end.jpg'), // the picture the login page starts from: at handoverMs, or the last one
  tail: require('./wall-5.tail.m4a'), // the music goes on with this on the login page
  cues: require('./wall-5.cues.json'), // { durationMs, handoverMs?, haptics, captions, end: { background, text }, tail: { startMs, durationMs, volume } }
  // CC BY asks for a visible credit. Nothing shows it now: the owner picks another place (TODO.md).
  credit: 'Ethereal Pulse by Surf House Productions | https://surf-house-productions.bandcamp.com | CC BY 4.0 https://creativecommons.org/licenses/by/4.0/',
};
