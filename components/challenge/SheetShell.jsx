// components/challenge/SheetShell.jsx
// Shared bottom-sheet frame for the quest/friend pickers: scrim, rounded (28) top corners on the surface
// color, drag handle, keyboard avoidance. Tap the scrim to dismiss.
import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';

export default function SheetShell({ visible, onClose, overlayTestID, children }) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable
          accessible={false} // else VoiceOver sees the whole sheet as one button
          style={{ flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' }}
          onPress={onClose}
          testID={overlayTestID}
        >
          <Pressable
            accessible={false}
            onPress={() => {}}
            style={{
              backgroundColor: colors.surface,
              borderTopLeftRadius: radii.card,
              borderTopRightRadius: radii.card,
              paddingHorizontal: space.s5,
              paddingTop: space.s2,
              paddingBottom: Math.max(insets.bottom, space.s4) + space.s2,
              maxHeight: '80%',
            }}
          >
            <View
              style={{
                width: 36,
                height: 4,
                borderRadius: 2,
                backgroundColor: colors.chip,
                alignSelf: 'center',
                marginBottom: space.s4,
              }}
            />
            {children}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
