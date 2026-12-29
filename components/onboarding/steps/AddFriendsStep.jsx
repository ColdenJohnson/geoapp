// STUB: APP-C replaces this. Loads the suggestions to prove the request, and lets everyone through.
import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';
import { usePalette } from '@/hooks/usePalette';
import { getSuggestions } from '@/lib/onboarding/api';
import { type } from '@/theme/typography';

export default function AddFriendsStep({ onNext, onViewed, flow }) {
  const colors = usePalette();
  const [result, setResult] = useState(null);

  useEffect(() => {
    getSuggestions().then((loaded) => {
      const items = loaded.data?.items || [];
      setResult(loaded);
      onViewed({ shown: items.length, preselected: items.filter((item) => item.preselected).length, top_tier: items[0]?.reason || 'none' });
    });
  }, [onViewed]);

  return (
    <StepScreen
      testID="step-add_friends"
      heading="Add your friends"
      accentWord="friends"
      sub="Pick at least one. More is better."
      footer={(
        <RingButton
          label="Continue"
          loading={!result}
          testID="add-friends-next"
          onPress={() => { flow.set('addedUids', []); onNext(result.ok ? 'nobody' : 'failed', { added: 0 }); }}
        />
      )}
    >
      <Text style={[type.body, { color: colors.textMuted }]}>
        {result ? `Stub: ${result.ok ? `${result.data.items?.length ?? 0} suggestions` : `couldn’t load (${result.status})`}` : ''}
      </Text>
    </StepScreen>
  );
}
