// Someone who signed up with Apple can add their number here: number, then code, on the same step.
import React, { useCallback, useState } from 'react';
import auth from '@react-native-firebase/auth';

import CodeForm from '@/components/onboarding/auth/CodeForm';
import { NUMBER_IN_USE } from '@/components/onboarding/auth/errors';
import NumberForm, { clearDraft } from '@/components/onboarding/auth/NumberForm';
import PillButton from '@/components/ui/PillButton';
import { syncPhone } from '@/lib/onboarding/api';

const SHOW_DONE_MS = 700;

export default function PhoneLinkStep({ active, onNext, onSkip, reduceMotion }) {
  const [codeSent, setCodeSent] = useState(false);

  const handleVerified = useCallback(() => {
    clearDraft();
    syncPhone(); // if this fails, claiming the handle saves the number too
    globalThis.setTimeout(() => onNext('linked'), SHOW_DONE_MS);
  }, [onNext]);

  const logOut = () => {
    auth().signOut().catch((error) => console.warn('Sign out failed during onboarding', error));
  };
  const notice = (error) => (error === NUMBER_IN_USE
    ? <PillButton label="Log out" variant="secondary" size="sm" onPress={logOut} testID="phone-link-logout" style={{ alignSelf: 'flex-start' }} />
    : null);

  if (codeSent) {
    return (
      <CodeForm
        testID="step-phone_link"
        active={active}
        reduceMotion={reduceMotion}
        doneText="Number added"
        onVerified={handleVerified}
        onBack={() => setCodeSent(false)}
        onSkip={() => onSkip()}
        notice={notice}
      />
    );
  }
  return (
    <NumberForm
      testID="step-phone_link"
      active={active}
      mode="link"
      heading="Help friends find you"
      accentWord="find"
      sub="Add your number so friends who have it can find you."
      buttonLabel="Text me a code"
      onSent={() => setCodeSent(true)}
      onSkip={() => onSkip()}
    />
  );
}
