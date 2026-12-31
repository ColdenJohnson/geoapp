// "Save my photos to camera roll" in Edit profile: off until the user turns it on, and never suggested anywhere.
// The photo is saved as it was taken, when it's posted.
import AsyncStorage from '@react-native-async-storage/async-storage';
import auth from '@react-native-firebase/auth';
import * as MediaLibrary from 'expo-media-library';

const storageKey = (uid) => `auto_save_photos_v1:${uid}`;
const ADD_ONLY = true; // never asks to see the user's photos

// On only while iOS still allows it.
export async function getAutoSave(uid) {
  if (!uid || await AsyncStorage.getItem(storageKey(uid)) !== '1') return false;
  return (await MediaLibrary.getPermissionsAsync(ADD_ONLY)).granted;
}

// Resolves to whether it is on now: turning it on asks for permission, which can be refused.
export async function setAutoSave(uid, on) {
  const isOn = on && (await MediaLibrary.requestPermissionsAsync(ADD_ONLY)).granted;
  if (isOn) await AsyncStorage.setItem(storageKey(uid), '1');
  else await AsyncStorage.removeItem(storageKey(uid));
  return isOn;
}

export async function autoSavePhoto(uri) {
  try {
    if (await getAutoSave(auth().currentUser?.uid)) await MediaLibrary.saveToLibraryAsync(uri);
  } catch (error) {
    console.warn('Photo not saved to the camera roll', error?.message);
  }
}
