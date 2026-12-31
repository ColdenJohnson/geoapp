// The full camera file of photos you posted, for "Save photo" on your own photos. Only on this phone, in the cache
// folder: iOS may clear it, and then the normal photo is downloaded. Nothing here may ever get in the way of a post.
import auth from '@react-native-firebase/auth';
import * as FileSystem from 'expo-file-system';

const ROOT = `${FileSystem.cacheDirectory}kept-photos/`;
const MAX_BYTES = 500 * 1000 * 1000; // roughly 150 to 250 photos; the oldest go first
const dirOf = (uid) => `${ROOT}${uid}/`;
const fileOf = (uid, photoId) => `${dirOf(uid)}${photoId}.jpg`;
const currentUid = () => auth().currentUser?.uid || null;
const deleteFile = (uri) => FileSystem.deleteAsync(uri, { idempotent: true });
const objectOf = (url) => String(url).split('?')[0];

async function removeOldest(dir) {
  const files = await Promise.all((await FileSystem.readDirectoryAsync(dir)).map(async (name) => {
    const { size = 0, modificationTime = 0 } = await FileSystem.getInfoAsync(`${dir}${name}`);
    return { uri: `${dir}${name}`, size, modificationTime };
  }));
  let total = 0;
  for (const { uri, size } of files.sort((a, b) => b.modificationTime - a.modificationTime)) {
    total += size;
    if (total > MAX_BYTES) await deleteFile(uri); // eslint-disable-line no-await-in-loop
  }
}

// Moves the queue's copy of a posted photo here. `photo` is the server's answer. It can be another photo than this one
// (a second try at a daily quest gets the first submission back), so the link has to match.
export async function keepPhoto(photo, uri, fileUrl) {
  const uid = photo?.created_by || photo?.uid;
  if (!photo?._id || !uri || uid !== currentUid() || objectOf(photo.file_url) !== objectOf(fileUrl)) return;
  try {
    await FileSystem.makeDirectoryAsync(dirOf(uid), { intermediates: true });
    await FileSystem.moveAsync({ from: uri, to: fileOf(uid, photo._id) });
    if (currentUid() !== uid) await deleteFile(dirOf(uid)); // signed out meanwhile
    else await removeOldest(dirOf(uid));
  } catch (error) {
    console.warn('Full-size photo not kept', error?.message);
  }
}

export async function keptPhotoUri(photoId) {
  const uid = currentUid();
  if (!uid) return null;
  const uri = fileOf(uid, photoId);
  return (await FileSystem.getInfoAsync(uri).catch(() => null))?.exists ? uri : null;
}

export async function forgetPhoto(photoId) {
  const uid = currentUid();
  if (uid) await deleteFile(fileOf(uid, photoId)).catch(() => {});
}

// On sign-out (uid: null) and on every sign-in: only the signed-in user's photos stay.
export async function forgetOtherUsersPhotos(uid) {
  try {
    if (!(await FileSystem.getInfoAsync(ROOT)).exists) return;
    const others = (await FileSystem.readDirectoryAsync(ROOT)).filter((name) => name !== uid);
    await Promise.all(others.map((name) => deleteFile(`${ROOT}${name}`)));
  } catch (error) {
    console.warn('Full-size photos not cleared', error?.message);
  }
}
