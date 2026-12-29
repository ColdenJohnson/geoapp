// Full brightness for the video and the login page (SPEC 1.6). The user's own level goes to disk before it is raised, so it
// comes back even if the app is killed meanwhile.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Brightness from 'expo-brightness';

const KEY = 'onb_brightness_v1';
let queue = Promise.resolve(); // one change at a time: leaving and returning quickly must not save 100% as the user's level

const inOrder = (task) => {
  queue = queue.then(task).catch((error) => console.warn('Brightness', error?.message));
  return queue;
};

export const raiseBrightness = () => inOrder(async () => {
  if ((await AsyncStorage.getItem(KEY)) === null) {
    await AsyncStorage.setItem(KEY, String(await Brightness.getBrightnessAsync()));
  }
  await Brightness.setBrightnessAsync(1);
});

export const restoreBrightness = () => inOrder(async () => {
  const saved = await AsyncStorage.getItem(KEY);
  if (saved === null) return;
  // Below full: the user changed it since, so theirs wins.
  if ((await Brightness.getBrightnessAsync()) > 0.98) await Brightness.setBrightnessAsync(Number(saved));
  await AsyncStorage.removeItem(KEY);
});
