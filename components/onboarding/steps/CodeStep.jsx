import React, { useCallback } from 'react';
import CodeForm from '@/components/onboarding/auth/CodeForm';
import { clearDraft } from '@/components/onboarding/auth/NumberForm';

// Signing in moves the flow on by itself, through the auth listener.
export default function CodeStep({ active, onNext, onBack, reduceMotion }) {
  const handleVerified = useCallback(() => {
    clearDraft();
    onNext('verified');
  }, [onNext]);
  return <CodeForm testID="step-code" active={active} reduceMotion={reduceMotion} onVerified={handleVerified} onBack={onBack} />;
}
