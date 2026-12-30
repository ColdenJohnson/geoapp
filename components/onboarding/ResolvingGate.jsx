// Signed in, but the profile isn't here yet. Quiet at first; after 8 s or a failed load it offers a retry. It never guesses:
// a profile that didn't load is not a new user (SPEC 1.4).
import React, { useContext, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import auth from '@react-native-firebase/auth';

import PillButton from '@/components/ui/PillButton';
import StepScreen from '@/components/onboarding/StepScreen';
import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';

const PATIENCE_MS = 8000;

export default function ResolvingGate() {
  const colors = usePalette();
  const { profileError, retryingProfile, retryProfile } = useContext(AuthContext);
  const [isSlow, setIsSlow] = useState(false);
  const [tried, setTried] = useState(false); // a load is running: tapping again would only start it over

  useEffect(() => {
    const timer = globalThis.setTimeout(() => setIsSlow(true), PATIENCE_MS);
    return () => globalThis.clearTimeout(timer);
  }, []);

  useEffect(() => { if (profileError) setTried(false); }, [profileError]);

  if (!profileError && !isSlow) return <View style={[styles.quiet, { backgroundColor: colors.canvas }]} />;
  return (
    <StepScreen
      heading="Can’t reach SideQuest"
      sub="Check your connection. Your account is fine."
      testID="resolving-failed"
      footer={(
        <>
          <PillButton label="Try again" loading={retryingProfile || (tried && !profileError)} onPress={() => { setTried(true); retryProfile(); }} />
          <PillButton
            label="Log out"
            variant="ghost"
            size="sm"
            onPress={() => auth().signOut().catch((error) => console.warn('Sign out failed', error))}
          />
        </>
      )}
    />
  );
}

const styles = StyleSheet.create({ quiet: { flex: 1 } });
