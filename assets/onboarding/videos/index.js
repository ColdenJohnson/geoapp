// The hype videos (SPEC 8.2). A release carries only the default; Metro drops the `if (__DEV__)` block, and with it the files.
// The video builder replaces <id>.mp4, <id>.poster.jpg and <id>.cues.json only.
import { getDev } from '@/lib/onboarding/dev';

export const DEFAULT_VIDEO_ID = 'shutter';

const VIDEOS = {
  shutter: { source: require('./shutter.mp4'), poster: require('./shutter.poster.jpg'), cues: require('./shutter.cues.json') },
};
if (__DEV__) {
  Object.assign(VIDEOS, {
    'one-prompt': { source: require('./one-prompt.mp4'), poster: require('./one-prompt.poster.jpg'), cues: require('./one-prompt.cues.json') },
    'left-the-house': { source: require('./left-the-house.mp4'), poster: require('./left-the-house.poster.jpg'), cues: require('./left-the-house.cues.json') },
    'same-quest': { source: require('./same-quest.mp4'), poster: require('./same-quest.poster.jpg'), cues: require('./same-quest.cues.json') },
    'the-wall': { source: require('./the-wall.mp4'), poster: require('./the-wall.poster.jpg'), cues: require('./the-wall.cues.json') },
  });
}

export const VIDEO_IDS = Object.keys(VIDEOS);
export const getSelectedVideoId = () => (__DEV__ && VIDEOS[getDev().videoId] ? getDev().videoId : DEFAULT_VIDEO_ID);
// { source, poster, cues: { durationMs, haptics, captions, skipFromMs, end: { background, text } } }
export const getSelectedVideo = () => VIDEOS[getSelectedVideoId()];
