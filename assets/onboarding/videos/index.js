// The hype videos (SPEC 8.2). A release carries only `shutter`; Metro drops the `if (__DEV__)` block, and with it the files.
// Install a film with scripts/install-onboarding-video.sh; it also saves the last frame (<id>.end.jpg).
import { getDev } from '@/lib/onboarding/dev';

export const DEFAULT_VIDEO_ID = __DEV__ ? 'the-wall' : 'shutter'; // the owner is still choosing

const VIDEOS = {
  shutter: { source: require('./shutter.mp4'), poster: require('./shutter.poster.jpg'), end: require('./shutter.end.jpg'), cues: require('./shutter.cues.json') },
};
if (__DEV__) {
  Object.assign(VIDEOS, {
    'one-prompt': { source: require('./one-prompt.mp4'), poster: require('./one-prompt.poster.jpg'), end: require('./one-prompt.end.jpg'), cues: require('./one-prompt.cues.json') },
    'left-the-house': { source: require('./left-the-house.mp4'), poster: require('./left-the-house.poster.jpg'), end: require('./left-the-house.end.jpg'), cues: require('./left-the-house.cues.json') },
    'same-quest': { source: require('./same-quest.mp4'), poster: require('./same-quest.poster.jpg'), end: require('./same-quest.end.jpg'), cues: require('./same-quest.cues.json') },
    'the-wall': { source: require('./the-wall.mp4'), poster: require('./the-wall.poster.jpg'), end: require('./the-wall.end.jpg'), cues: require('./the-wall.cues.json') },
  });
}

export const VIDEO_IDS = Object.keys(VIDEOS);
export const getSelectedVideoId = () => (__DEV__ && VIDEOS[getDev().videoId] ? getDev().videoId : DEFAULT_VIDEO_ID);
// { source, poster, end, cues: { durationMs, haptics, captions, skipFromMs, end: { background, text } } }
export const getSelectedVideo = () => VIDEOS[getSelectedVideoId()];
