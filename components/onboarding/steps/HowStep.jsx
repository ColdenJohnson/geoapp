// STUB: APP-B replaces this.
import React from 'react';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';

export default function HowStep({ onNext }) {
  return (
    <StepScreen
      testID="step-how"
      heading="Join a quest"
      accentWord="Join"
      sub="Swipe right"
      footer={<RingButton label="Got it" onPress={() => onNext('finished')} testID="how-next" />}
    />
  );
}
