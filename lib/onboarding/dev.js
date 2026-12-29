// Dev-only state behind the DEV panel: which video plays, simulated permission prompts, reduced motion (SPEC 8.1).
// Everything here is only used inside `if (__DEV__)`.
import AsyncStorage from '@react-native-async-storage/async-storage';

export const DEV_KEY = 'dev_onboarding_v1'; // the one key that "start over" keeps

let state = { simulate: false, videoId: null, reduceMotion: false, hideChip: false, answers: {} };
let prompt = null; // the simulated system prompt on screen: { kind, answer }
const listeners = new Set();
const notify = () => listeners.forEach((listener) => listener());

const loaded = __DEV__
  ? AsyncStorage.getItem(DEV_KEY).then((raw) => { state = { ...state, ...JSON.parse(raw) }; notify(); }).catch(() => {})
  : Promise.resolve();

export const whenDevLoaded = () => loaded;
export const getDev = () => state;
export const getPrompt = () => prompt;
export function subscribeDev(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export async function setDev(patch) {
  await loaded;
  state = { ...state, ...patch };
  notify();
  await AsyncStorage.setItem(DEV_KEY, JSON.stringify(state));
}

// kind: 'notifications' | 'contacts'. Shows SimSystemPrompt and resolves to the answer, which is kept until "start over".
export function askSimulated(kind) {
  return new Promise((resolve) => {
    prompt = {
      kind,
      answer: (status) => {
        prompt = null;
        setDev({ answers: { ...state.answers, [kind]: status } }).then(() => resolve(status));
      },
    };
    notify();
  });
}

const FIRST = ['Ada', 'Ben', 'Chloe', 'Dev', 'Elle', 'Finn', 'Gia', 'Hugo', 'Iris', 'Jude', 'Kira', 'Leo', 'Maya', 'Noah', 'Opal'];
const LAST = ['Example', 'Sample'];
// 30 made-up people, in the shape expo-contacts returns. 555-01xx numbers are reserved for fiction.
export const FIXTURE_CONTACTS = LAST.flatMap((last, l) => FIRST.map((first, f) => {
  const n = String(l * FIRST.length + f).padStart(2, '0');
  return {
    id: `fixture-${n}`,
    name: `${first} ${last}`,
    firstName: first,
    lastName: last,
    phoneNumbers: [{ number: `(415) 555-01${n}`, countryCode: 'us', digits: `41555501${n}` }],
  };
}));
