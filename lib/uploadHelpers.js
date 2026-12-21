import * as FileSystem from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import storage from '@react-native-firebase/storage';

const DEFAULT_WIDTH = 1024;
const DEFAULT_COMPRESS = 0.5;
const THUMB_WIDTH = 400;
const THUMB_COMPRESS = 0.6;

function sanitizeStorageSegment(value, fallback = 'upload') {
  const input = typeof value === 'string' && value.trim() ? value.trim() : fallback;
  return input.replace(/[^a-zA-Z0-9._-]+/g, '_');
}

function extractFileExtension(uri) {
  const match = typeof uri === 'string' ? uri.match(/\.([a-zA-Z0-9]+)(?:\?|$)/) : null;
  return match?.[1] ? `.${match[1].toLowerCase()}` : '.jpg';
}

export async function compressImage(uri, options = {}) {
  const { width = DEFAULT_WIDTH, compress = DEFAULT_COMPRESS } = options;
  const result = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width } }],
    { compress, format: ImageManipulator.SaveFormat.JPEG }
  );
  return result.uri;
}

function deleteTempFile(uri) {
  return FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
}

// Resize/compress into a temp JPEG, upload it to `<folder>/<name>`, then delete the temp file.
async function uploadResized(uri, folder, fileName, { width, compress }) {
  const resizedUri = await compressImage(uri, { width, compress });
  try {
    const response = await fetch(resizedUri);
    const blob = await response.blob();
    const ref = storage().ref(`${folder}/${fileName}`);
    await ref.put(blob);
    return await ref.getDownloadURL();
  } finally {
    await deleteTempFile(resizedUri);
  }
}

function buildFileName(uri, uploadKey) {
  const key = typeof uploadKey === 'string' ? uploadKey.trim() : '';
  return key
    ? `${sanitizeStorageSegment(key)}${extractFileExtension(uri)}`
    : `${Date.now()}_${sanitizeStorageSegment(uri.split('/').pop(), `photo${extractFileExtension(uri)}`)}`;
}

export async function uploadImage(uri, options = {}) {
  return uploadResized(uri, 'images', buildFileName(uri, options?.uploadKey), {
    width: DEFAULT_WIDTH,
    compress: DEFAULT_COMPRESS,
  });
}

// Small JPEG for grids/feeds. Best effort: returns null on failure so the main upload still goes through.
export async function uploadThumbnail(uri, options = {}) {
  try {
    return await uploadResized(uri, 'thumbs', buildFileName(uri, options?.uploadKey), {
      width: THUMB_WIDTH,
      compress: THUMB_COMPRESS,
    });
  } catch (error) {
    console.warn('Thumbnail upload failed; continuing without it', error);
    return null;
  }
}
