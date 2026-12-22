// components/camera/CaptureReview.jsx
// The step after the shutter for the single-purpose capture flows (upload to a quest, new quest, daily
// prompt): the photo in a big rounded card, an optional caption/input, and ONE accent action.
// The action's haptic is left to the screen: it fires `success()` once the upload is actually queued.
import React, { useEffect, useRef } from 'react';
import { Keyboard, ScrollView, Text, TouchableWithoutFeedback, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import CapturePreview from '@/components/camera/CapturePreview';
import { useKeyboardInset } from '@/components/camera/useKeyboardInset';
import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function CaptureReview({
  uri,
  onDiscard,
  discardTestID,
  discardLabel,
  caption,
  actionLabel,
  onAction,
  actionDisabled = false,
  loading = false,
  compact = false,
  children,
}) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const keyboardInset = useKeyboardInset();
  const scrollRef = useRef(null);
  // Once the keyboard is up (its inset is part of the content now), bring the input and the action into view.
  const keyboardWasUp = useRef(false);
  useEffect(() => {
    if (keyboardInset > 0) {
      keyboardWasUp.current = true;
      scrollRef.current?.scrollToEnd({ animated: true });
    } else if (keyboardWasUp.current) {
      // Keyboard gone: don't leave the preview scrolled up under the status bar.
      keyboardWasUp.current = false;
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    }
  }, [keyboardInset]);
  // `compact` leaves room for an input above the keyboard.
  const previewHeight = Math.round(Math.min(compact ? 300 : 560, windowHeight * (compact ? 0.3 : 0.58)));

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <View style={{ flex: 1 }}>
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={{
              flexGrow: 1,
              gap: space.s4,
              paddingHorizontal: space.s5,
              paddingTop: insets.top + space.s2,
              paddingBottom: (keyboardInset > 0 ? keyboardInset : insets.bottom) + space.s4,
            }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <CapturePreview
              uri={uri}
              onDiscard={onDiscard}
              discardTestID={discardTestID}
              discardLabel={discardLabel}
              disabled={loading}
              style={{ height: previewHeight, alignSelf: 'center' }}
            />
            {caption ? (
              <Text style={[type.title, { color: colors.text, textAlign: 'center' }]} numberOfLines={2}>{caption}</Text>
            ) : null}
            {children}
            <PillButton label={actionLabel} onPress={onAction} disabled={actionDisabled} loading={loading} haptic={null} />
          </ScrollView>
        </View>
      </TouchableWithoutFeedback>
    </View>
  );
}
