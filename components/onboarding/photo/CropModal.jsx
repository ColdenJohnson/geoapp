// The round cropper as a screen of its own, for Edit profile. onDone gets the photo and what PhotoCropper's confirm() gives;
// it stays open while `busy`, because the effect is drawn in here.
import React, { useRef, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import QuietButton from '@/components/onboarding/profile/QuietButton';
import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';
import PhotoCropper, { EFFECTS_ROOM } from './PhotoCropper';

export default function CropModal({ photo: picked, busy, onCancel, onDone, onError }) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const cropper = useRef(null);
  const [stage, setStage] = useState(null);
  const last = useRef(null);
  if (picked) last.current = picked;
  const photo = last.current; // still there while the screen slides away

  return (
    <Modal visible={Boolean(picked)} animationType="slide" onRequestClose={busy ? undefined : onCancel}>
      <GestureHandlerRootView style={[styles.screen, { backgroundColor: colors.canvas, paddingTop: insets.top + space.s6, paddingBottom: insets.bottom + space.s2 }]}>
        <Text style={[type.title, styles.title, { color: colors.text }]}>Fit your photo</Text>
        <View testID="crop-stage" style={styles.stage} onLayout={(event) => setStage(event.nativeEvent.layout)}>
          {photo && stage ? (
            <PhotoCropper
              key={photo.uri}
              ref={cropper}
              photo={photo}
              size={Math.round(Math.min(stage.width * 0.8, stage.height - EFFECTS_ROOM * 2))}
              width={stage.width}
              height={stage.height}
              locked={busy}
              reduceMotion={reduceMotion}
              onError={onError}
            />
          ) : null}
        </View>
        <View style={styles.buttons}>
          <PillButton
            label="Looks good"
            onPress={() => { if (cropper.current) onDone(photo, cropper.current.confirm()); }}
            loading={busy}
            testID="crop-done"
          />
          <QuietButton label="Cancel" onPress={busy ? undefined : onCancel} testID="crop-cancel" />
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  title: { textAlign: 'center' },
  stage: { flex: 1 },
  buttons: { paddingHorizontal: space.s6, gap: space.s2 },
});
