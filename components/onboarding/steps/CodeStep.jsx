// STUB: APP-A replaces this.
import React from 'react';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';

export default function CodeStep({ onNext, onBack }) {
  return (
    <StepScreen
      testID="step-code"
      heading="Check your texts"
      accentWord="texts"
      sub="Sent to your phone"
      onBack={onBack}
      footer={<RingButton label="Continue" onPress={() => onNext('verified')} testID="code-next" />}
    />
  );
}
