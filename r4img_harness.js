// TEMPORARY, never committed.
import { router } from 'expo-router';
import auth from '@react-native-firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import { enqueueNewChallengeUpload, waitForUploadQueueItem } from '@/lib/uploadQueue';
const B = 'http://127.0.0.1:3661';
const log = (o) => fetch(`${B}/log`, { method: 'POST', body: JSON.stringify(o) }).catch(() => {});
const cmds = {
  go: async ({ to }) => router.push(to),
  back: async () => router.back(),
  login: async () => { auth().settings.appVerificationDisabledForTesting = true; const c = await auth().signInWithPhoneNumber('+16505553434'); await c.confirm('123456'); return 'ok'; },
  who: async () => auth().currentUser?.uid || null,
  post: async ({ message }) => {
    const { uri } = await FileSystem.downloadAsync(`${B}/test.jpg`, `${FileSystem.cacheDirectory}shot-${Date.now()}.jpg`);
    const item = await enqueueNewChallengeUpload({ sourceUri: uri, message });
    const r = await waitForUploadQueueItem(item.id);
    return { pinId: r?.pinId, photoId: r?.photo?._id, original_in_answer: 'original_url' in (r?.photo || {}) };
  },
  state: async () => ({
    auto: await AsyncStorage.getItem(`auto_save_photos_v1:${auth().currentUser?.uid}`),
    files: await FileSystem.readDirectoryAsync(`${FileSystem.documentDirectory}queued-uploads`).catch(() => []),
  }),
};
async function tick() {
  try {
    const text = await (await fetch(`${B}/cmd`)).text();
    if (text) { const c = JSON.parse(text); try { await log({ cmd: c.cmd, result: await cmds[c.cmd](c) }); } catch (e) { await log({ cmd: c.cmd, error: String(e) }); } }
  } catch {}
  setTimeout(tick, 700);
}
tick();
