// STUB: APP-C replaces this.
import React, { useEffect } from 'react';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';
export default function WhoElseStep({ onNext, onViewed, preload }) {
  const count = preload?.items?.length ?? 0;
  useEffect(() => onViewed({ shown: count }), [count, onViewed]);

  return (
    <StepScreen
      testID="step-who_else"
      heading="Who else do you know?"
      accentWord="else"
      sub="Based on who you just added."
      footer={<RingButton label="Continue" onPress={() => onNext('none', { added: 0 })} testID="who-else-next" />}
    />
  );
}
