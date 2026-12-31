// Everything about choosing and saving a profile photo, for onboarding and Edit profile: pick, crop to a small JPEG, then upload
// in the background. An upload that didn't make it is remembered on the phone and tried again by resumeProfilePhoto().
import AsyncStorage from '@react-native-async-storage/async-storage';
import auth from '@react-native-firebase/auth';
import storage from '@react-native-firebase/storage';
import * as FileSystem from 'expo-file-system';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { updateUserProfile } from '@/lib/api';
import { showGlobalToast } from '@/lib/globalToast';
import { JPEG_METADATA } from '@/lib/uploadHelpers';

export const PHOTO_SIZE = 400; // the largest one on screen is 132 pt, on a 3x phone
const QUALITY = 0.85;
const RETRY_AFTER_MS = [0, 2000, 8000];
const FAILED = 'Your photo didn’t upload. Tap to retry.';
const pendingKey = (uid) => `profile_photo_pending_v1:${uid}`;

// source: 'library' | 'camera'. Resolves { status: 'picked', photo: { uri, width, height } } or { status: 'canceled' | 'denied' | 'failed' }.
export async function pickPhoto(source) {
  try {
    const options = {
      mediaTypes: ['images'],
      quality: 1, // resized once, by cropPhoto
      // The original file: converting it first makes the picker slow to close.
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode?.Current,
    };
    let result;
    if (source === 'camera') {
      const { granted } = await ImagePicker.requestCameraPermissionsAsync();
      if (!granted) return { status: 'denied' };
      result = await ImagePicker.launchCameraAsync({ ...options, cameraType: ImagePicker.CameraType?.front });
    } else {
      // iOS shows its own picker, which needs no permission.
      result = await ImagePicker.launchImageLibraryAsync(options);
    }
    if (result.canceled) return { status: 'canceled' };
    const { uri, width, height } = result.assets?.[0] ?? {};
    return uri && width > 0 && height > 0 ? { status: 'picked', photo: { uri, width, height } } : { status: 'failed' };
  } catch (error) {
    console.warn('Could not pick a photo', error?.message);
    return { status: 'failed' };
  }
}

// rect: the square to keep, in pixels of the photo. bake: draws the chosen effect into a JPEG, base64 in and out.
// Resolves to a JPEG of at most 400 px that stays on the phone.
export async function cropPhoto(uid, photo, rect, bake) {
  const width = Math.min(PHOTO_SIZE, rect.width);
  const { uri, base64 } = await manipulateAsync(photo.uri, [{ crop: rect }, { resize: { width, height: width } }], {
    compress: bake ? 1 : QUALITY, format: SaveFormat.JPEG, base64: Boolean(bake),
  });
  // The cache can be emptied before a retry. A new name each time, because images are cached by name.
  const kept = `${FileSystem.documentDirectory}profile_${uid}_${Date.now()}.jpg`;
  if (bake) await FileSystem.writeAsStringAsync(kept, await bake(base64, QUALITY), { encoding: FileSystem.EncodingType.Base64 });
  else await FileSystem.moveAsync({ from: uri, to: kept });
  return kept;
}

const isStillSignedIn = (uid) => auth().currentUser?.uid === uid;
const wait = (ms) => new Promise((resolve) => { globalThis.setTimeout(resolve, ms); });
let latest = null; // { uri }: a newer photo replaces an upload that is still running

// Uploads in the background; `onSaved({ photo_url })` when the profile has it. Resolves to whether it worked.
export async function sendProfilePhoto(uid, uri, onSaved) {
  const job = { uri };
  latest = job;
  const isCurrent = () => latest === job && isStillSignedIn(uid);
  await AsyncStorage.setItem(pendingKey(uid), uri).catch(() => {});
  let url = null;
  /* eslint-disable no-await-in-loop */
  for (const delay of RETRY_AFTER_MS) {
    if (delay) await wait(delay);
    if (!isCurrent()) return false;
    try {
      if (!url) {
        const ref = storage().ref(`profile_photos/profile_${uid}_${Date.now()}_photo.jpg`);
        await ref.putFile(uri, JPEG_METADATA);
        url = await ref.getDownloadURL();
      }
      if (!isCurrent()) return false;
      if (await updateUserProfile(uid, { photo_url: url })) {
        if (!isCurrent()) return false;
        latest = null;
        await AsyncStorage.removeItem(pendingKey(uid)).catch(() => {});
        onSaved?.({ photo_url: url });
        return true;
      }
    } catch (error) {
      console.warn('Profile photo upload failed', error?.message);
    }
  }
  /* eslint-enable no-await-in-loop */
  if (latest === job) latest = null;
  return false;
}

// Tries again if the last photo never arrived, and says so if that fails too. For when the app itself is on screen.
export async function resumeProfilePhoto(uid, onSaved) {
  const uri = await AsyncStorage.getItem(pendingKey(uid)).catch(() => null);
  if (!uri || latest?.uri === uri) return;
  // An app update moves the folder, so look the file up by its name.
  const here = `${FileSystem.documentDirectory}${uri.split('/').pop()}`;
  const { exists } = await FileSystem.getInfoAsync(here).catch(() => ({ exists: false }));
  if (!exists) {
    await AsyncStorage.removeItem(pendingKey(uid)).catch(() => {});
    return;
  }
  const sent = await sendProfilePhoto(uid, here, onSaved);
  if (!sent && !latest && isStillSignedIn(uid)) {
    showGlobalToast(FAILED, 8000, () => { resumeProfilePhoto(uid, onSaved); });
  }
}
