// STUB: APP-B replaces this. A plain field that claims the handle the new way, so the server records the onboarding.
import React, { useState } from 'react';
import { Alert, Text, TextInput } from 'react-native';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';
import { usePalette } from '@/hooks/usePalette';
import { claimHandle } from '@/lib/onboarding/api';
import { getHandleValidationMessage, normalizeHandleInput } from '@/lib/handleValidation';
import { radii, space } from '@/theme/tokens';
import { textStyles, type } from '@/theme/typography';

export default function HandleStep({ onNext, onBack, flow }) {
  const colors = usePalette();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const handle = normalizeHandleInput(text);

  const claim = async () => {
    setBusy(true);
    const result = await claimHandle(handle);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    flow.set('handle', result.data.handle || handle);
    onNext('claimed');
  };

  return (
    <StepScreen
      testID="step-handle"
      heading="Claim your handle"
      accentWord="Claim"
      sub="You can change it later."
      keyboard
      onBack={() => Alert.alert('Log out?', 'You can finish signing up any time.', [{ text: 'Stay', style: 'cancel' }, { text: 'Log out', onPress: onBack }])}
      footer={<RingButton label="Claim it" loading={busy} disabled={!handle || Boolean(getHandleValidationMessage(text))} onPress={claim} testID="handle-next" />}
    >
      <TextInput
        testID="handle-input"
        autoFocus
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="yourhandle"
        placeholderTextColor={colors.textMuted}
        value={text}
        onChangeText={(value) => { setText(value); setError(''); }}
        style={[textStyles.inputLarge, { height: 56, borderRadius: radii.media, paddingHorizontal: space.s4, backgroundColor: colors.surface, color: colors.text }]}
      />
      <Text style={[type.meta, { color: colors.danger, marginTop: space.s2 }]}>{error}</Text>
    </StepScreen>
  );
}
