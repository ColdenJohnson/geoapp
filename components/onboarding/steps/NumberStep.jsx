import React from 'react';
import Legal from '@/components/onboarding/auth/Legal';
import NumberForm from '@/components/onboarding/auth/NumberForm';

export default function NumberStep({ active, onNext, onBack }) {
  return (
    <NumberForm
      testID="step-number"
      active={active}
      mode="signin"
      heading="What’s your number?"
      accentWord="number"
      sub="We’ll text you a code."
      buttonLabel="Get me in"
      onSent={() => onNext('sent')}
      onBack={onBack}
      legal={<Legal />}
    />
  );
}
