// STUB: APP-C replaces this.
import React from 'react';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';

export default function InviteStep({ onSkip }) {
  return (
    <StepScreen
      testID="step-invite"
      heading="Side questing is more fun with friends"
      accentWord="friends"
      sub="Invite three and get going."
      footer={<RingButton label="Skip" onPress={() => onSkip({ opened: 0 })} testID="invite-skip" />}
    />
  );
}
