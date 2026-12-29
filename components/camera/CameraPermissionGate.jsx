// components/camera/CameraPermissionGate.jsx
// Shown by every capture screen until camera access is granted.
import React from 'react';
import { Linking, Text, View } from 'react-native';

import PillButton from '@/components/ui/PillButton';
import ScreenHeader from '@/components/ui/ScreenHeader';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

// First quest only: `denied` = iOS won't ask again, so the button goes to Settings; `onLater` = a way on without it.
export default function CameraPermissionGate({ onRequest, denied = false, onLater = null }) {
  const colors = usePalette();
  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScreenHeader back safeArea />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.s3, paddingHorizontal: space.s8, paddingBottom: space.s16 }}>
        <IconSymbol name="camera.fill" size={44} color={colors.textMuted} />
        <Text style={[type.displayM, { color: colors.text, textAlign: 'center' }]}>Camera access needed</Text>
        <Text style={[type.body, { color: colors.textMuted, textAlign: 'center' }]}>SideQuest only takes live photos.</Text>
        <PillButton
          label={denied ? 'Open Settings' : 'Continue'}
          onPress={denied ? () => Linking.openSettings() : onRequest}
          style={{ marginTop: space.s3 }}
        />
        {onLater ? <PillButton label="Not now" variant="ghost" onPress={onLater} testID="camera-gate-later" /> : null}
      </View>
    </View>
  );
}
