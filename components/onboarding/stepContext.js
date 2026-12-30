import { createContext } from 'react';

// What the host tells the shared components about the step around them. `leaving`: play the exit. `topOffset`: how far a sheet sits
// below the top of the screen. `onBack`: to the step before, undefined where that makes no sense.
export const StepContext = createContext({ active: true, leaving: false, reduceMotion: false, topOffset: 0 });
