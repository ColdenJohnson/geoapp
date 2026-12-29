// Where onboarding progress is kept on this device (SPEC 1.3).
import AsyncStorage from '@react-native-async-storage/async-storage';

const DEVICE_KEY = 'onb_device_v1'; // { step }: before login
const OLD_INTRO_KEY = 'app_intro_video_seen_v2'; // written by builds before 1.4.0
const progressKey = (uid) => `onb_progress_v1:${uid}`; // { step, flow, guideUploaded, done }: after login

async function read(key) {
  try {
    return JSON.parse(await AsyncStorage.getItem(key));
  } catch (error) {
    console.warn('Failed to read onboarding progress', error);
    return null;
  }
}

function write(key, value) {
  return Promise.resolve(AsyncStorage.setItem(key, JSON.stringify(value))).catch((error) => {
    console.warn('Failed to save onboarding progress', error);
  });
}

export const loadDevice = () => read(DEVICE_KEY);
export const saveDevice = (device) => write(DEVICE_KEY, device);
export const sawOldIntro = () => read(OLD_INTRO_KEY).then((seen) => seen === true);
export const loadProgress = (uid) => read(progressKey(uid));
export const saveProgress = ({ uid, ...progress }) => write(progressKey(uid), progress);
