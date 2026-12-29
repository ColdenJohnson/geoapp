// STUB: APP-B replaces this.
import React, { useContext, useState } from 'react';
import { TextInput } from 'react-native';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';
import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { updateUserProfile } from '@/lib/api';
import { radii, space } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

export default function NameStep({ onNext, flow }) {
  const colors = usePalette();
  const { user } = useContext(AuthContext);
  const [name, setName] = useState(flow.get('appleName') || flow.get('handle') || '');

  const save = () => {
    flow.set('name', name.trim());
    updateUserProfile(user.uid, { display_name: name.trim() });
    onNext('saved');
  };

  return (
    <StepScreen
      testID="step-name"
      heading="What do friends call you?"
      accentWord="call"
      sub="This is the name they’ll see."
      keyboard
      footer={<RingButton label="That’s me" disabled={!name.trim()} onPress={save} testID="name-next" />}
    >
      <TextInput
        testID="name-input"
        autoFocus
        maxLength={40}
        placeholder="Your name"
        placeholderTextColor={colors.textMuted}
        value={name}
        onChangeText={setName}
        style={[textStyles.inputLarge, { height: 56, borderRadius: radii.media, paddingHorizontal: space.s4, backgroundColor: colors.surface, color: colors.text }]}
      />
    </StepScreen>
  );
}
