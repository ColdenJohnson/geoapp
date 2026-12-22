// How much of the bottom of the window the on-screen keyboard covers (0 when hidden).
// Screens add this as bottom padding inside their ScrollView instead of using KeyboardAvoidingView:
// KeyboardAvoidingView measures its own frame in onLayout, and when that measurement is missing or
// stale (a screen that swaps in after the camera, a tab that stayed mounted) it silently does nothing.
// This reads the keyboard's final frame from the event itself, so it works in every state.
import { useEffect, useState } from 'react';
import { Keyboard, Platform, useWindowDimensions } from 'react-native';

export function useKeyboardInset() {
  const { height: windowHeight } = useWindowDimensions();
  const [inset, setInset] = useState(0);

  useEffect(() => {
    // Android resizes the window for the keyboard (adjustResize), which already moves the content.
    if (Platform.OS !== 'ios') return undefined;
    const onFrame = (event) => {
      const top = event?.endCoordinates?.screenY;
      setInset(Number.isFinite(top) ? Math.max(0, Math.round(windowHeight - top)) : 0);
    };
    const subscriptions = [
      Keyboard.addListener('keyboardWillChangeFrame', onFrame),
      Keyboard.addListener('keyboardWillShow', onFrame),
      Keyboard.addListener('keyboardWillHide', () => setInset(0)),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [windowHeight]);

  return inset;
}
