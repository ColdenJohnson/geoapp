// STUB: APP-A replaces this.
import React from 'react';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';

export default function NumberStep({ onNext, onBack }) {
  return (
    <StepScreen
      testID="step-number"
      heading="What’s your number?"
      accentWord="number"
      sub="We’ll text you a code."
      onBack={onBack}
      footer={<RingButton label="Text me" onPress={() => onNext('sent')} testID="number-next" />}
    />
  );
}
