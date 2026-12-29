// STUB: APP-A replaces this.
import React from 'react';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';

export default function PhoneLinkStep({ onSkip }) {
  return (
    <StepScreen
      testID="step-phone_link"
      heading="Help friends find you"
      accentWord="find"
      sub="Add your number so friends who have it can find you."
      footer={<RingButton label="Not now" onPress={() => onSkip()} testID="phone-link-skip" />}
    />
  );
}
