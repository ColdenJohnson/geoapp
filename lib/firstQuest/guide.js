// What the guided first quest says (SPEC 6.4) and reports (SPEC 4.2).
import { trackStep } from '@/lib/analytics';
import { FLOW_VERSION } from '@/lib/onboarding/steps';

export const FIRST_QUEST_COVER = require('@/assets/onboarding/first-quest-cover.jpg');

export const COPY = {
  title: 'Your first side quest', // only until the server's title is here
  pill: 'Start here',
  hint: 'Swipe right to join',
  wrongWay: 'Other way. This one’s yours.',
  skip: 'Skip the tour',
  camera: 'Your first one can be anything.',
  cameraIdeas: ['Your shoes.', 'The sky.', 'Whatever’s in front of you.'],
  post: 'Post it',
  // The same words as the "how it works" step. Not "toward the best one": swiping right enlarges the LEFT photo.
  vote: 'Swipe to make the best one bigger',
  voteHint: 'Every photo has a score. Win a vote and it climbs, lose and it drops.',
  others: 'Everyone starts somewhere. Here’s how others did.',
  alone: 'You’re one of the first. More will show up here.',
  exit: 'Now go find something more interesting.',
};

export const trackGuide = (name) => trackStep(`onb_fq_${name}`, { flow: FLOW_VERSION });
