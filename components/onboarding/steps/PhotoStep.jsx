// STUB: APP-B replaces this.
import React from 'react';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';

export default function PhotoStep({ onSkip }) {
  return (
    <StepScreen
      testID="step-photo"
      heading="Put a face to it"
      accentWord="face"
      sub="So friends know it’s really you."
      footer={<RingButton label="Later" onPress={() => onSkip()} testID="photo-skip" />}
    />
  );
}
