// Friends of the people who were just added. Nothing is required here.
import React, { useEffect, useRef, useState } from 'react';

import FooterFade from '@/components/onboarding/friends/FooterFade';
import PeopleGrid from '@/components/onboarding/friends/PeopleGrid';
import { sendRequests } from '@/components/onboarding/friends/sendRequests';
import { useMe } from '@/components/onboarding/friends/useMe';
import { usePicks } from '@/components/onboarding/friends/usePicks';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';

const NOBODY = [];

export default function WhoElseStep({ onNext, onViewed, preload, flow }) {
  const { refreshFriends } = useMe(flow);
  // The host clears `preload` as soon as this step is over, while it is still on its way out.
  const people = useRef(NOBODY);
  if (preload?.items?.length) people.current = preload.items;
  const items = people.current;
  const { picks, toggle, setAll, preselect } = usePicks();
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!items.length) return;
    preselect(items.filter((item) => item.preselected).map((item) => item.uid));
    onViewed({ shown: Math.min(items.length, 99) });
  }, [items, onViewed, preselect]);

  const handleContinue = async () => {
    if (sending) return;
    let added = [];
    if (picks.size) {
      setSending(true);
      added = await sendRequests([...picks]);
      if (added.length) {
        flow.set('addedUids', Array.from(new Set([...(flow.get('addedUids') || []), ...added])));
        refreshFriends({ force: true });
      }
    }
    onNext(added.length ? 'added' : 'none', { added: Math.min(added.length, 99) });
  };

  return (
    <StepScreen
      testID="step-who_else"
      heading="Who else do you know?"
      accentWord="else"
      sub="Based on who you just added."
      footer={(
        <>
          <FooterFade />
          <RingButton
            label={picks.size ? `Add ${picks.size} more` : 'Continue'}
            loading={sending}
            onPress={handleContinue}
            testID="who-else-next"
          />
        </>
      )}
    >
      <PeopleGrid
        people={items}
        selected={picks}
        onToggle={toggle}
        onSelectAll={(on) => setAll(on ? items.map((item) => item.uid) : [])}
        columns={items.length === 3 ? 3 : 2}
      />
    </StepScreen>
  );
}
