// STUB (works, final card copy): APP-C owns this file.
import React from 'react';
import PermissionPrimer from '@/components/onboarding/PermissionPrimer';
import { requestContacts } from '@/lib/onboarding/permissions';

const CARD = {
  title: 'Find your friends',
  accentWord: 'Find',
  body: 'See who from your contacts is already out there.',
  footnote: 'Phone numbers are sent to SideQuest and stored hashed. Names stay on your phone.',
  quietLabel: 'Don’t allow',
  loudLabel: 'Find friends',
};
const DECLINES = [
  {
    icon: 'person.2.slash.fill',
    title: 'Side quests are better with friends',
    accentWord: 'better',
    body: 'Without contacts, you’ll have to look people up one handle at a time.',
    quietLabel: 'Go without',
    loudLabel: 'Find friends',
  },
  {
    icon: 'exclamationmark.triangle.fill',
    title: 'Go in alone?',
    accentWord: 'alone',
    body: 'What we do with your contacts:',
    points: ['Names stay on your phone', 'Numbers are stored hashed, to match you with friends', 'We tell you when someone you know joins'],
    quietLabel: 'I’m sure',
    loudLabel: 'OK, find friends',
  },
];
const ACCESS = { granted: 'full', limited: 'limited' };

export default function ContactsStep({ onNext, flow }) {
  return (
    <PermissionPrimer
      testID="step-contacts"
      card={CARD}
      declines={DECLINES}
      request={requestContacts}
      onResult={(result, props) => {
        flow.set('contacts', ACCESS[result] || 'none');
        onNext(result, props);
      }}
    />
  );
}
