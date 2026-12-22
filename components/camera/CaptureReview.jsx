// components/camera/CaptureReview.jsx
// The step after the shutter for the single-purpose capture flows (upload to a quest, new quest, daily
// prompt): the photo in a big rounded card, an optional caption/input, and ONE accent action.
// The action's haptic is left to the screen: it fires `success()` once the upload is actually queued.
import React from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, Text, TouchableWithoutFeedback, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import CapturePreview from '@/components/camera/CapturePreview';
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
  // `compact` leaves room for an input above the keyboard.
  const previewHeight = Math.round(Math.min(compact ? 300 : 560, windowHeight * (compact ? 0.3 : 0.58)));

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.canvas }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <View style={{ flex: 1 }}>
          <ScrollView
            contentContainerStyle={{
              flexGrow: 1,
              gap: space.s4,
              paddingHorizontal: space.s5,
              paddingTop: insets.top + space.s2,
              paddingBottom: insets.bottom + space.s4,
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
    </KeyboardAvoidingView>
  );
}
