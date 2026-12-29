// Picks a photo from the library or the camera, one at a time, and says what went wrong. Shared with Edit profile.
import { useCallback, useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';

import { pickPhoto } from '@/lib/profilePhoto';

export const BAD_PHOTO = 'That picture didn’t work. Try another one.';
const NO_CAMERA = 'Couldn’t open the camera. Choose from your library instead.';

export default function usePhotoPicker(onPicked) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const picking = useRef(false);

  const pick = useCallback(async (source) => {
    if (picking.current) return; // a double tap would open two pickers
    picking.current = true;
    setBusy(true);
    setError('');
    const { status, photo } = await pickPhoto(source);
    picking.current = false;
    setBusy(false);
    if (status === 'picked') onPicked(photo, source);
    if (status === 'failed') setError(source === 'camera' ? NO_CAMERA : BAD_PHOTO);
    if (status === 'denied') {
      Alert.alert('The camera is off for SideQuest', 'Turn it on in Settings, or choose a photo from your library.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open Settings', onPress: () => Linking.openSettings() },
      ]);
    }
  }, [onPicked]);

  return { pick, busy, error, setError };
}
