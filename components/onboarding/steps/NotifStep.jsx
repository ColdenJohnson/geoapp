import React from 'react';
import NotifPreview from '@/components/onboarding/auth/NotifPreview';
import PermissionPrimer from '@/components/onboarding/PermissionPrimer';
import { requestNotifications } from '@/lib/onboarding/permissions';

const CARD = {
  title: 'Know when it’s your turn',
  accentWord: 'your',
  body: 'Friends will challenge you. Don’t find out three days late.',
  quietLabel: 'Don’t allow',
  loudLabel: 'Allow',
};
const DECLINES = [
  {
    icon: 'bell.slash.fill',
    title: 'You’ll miss the good stuff',
    accentWord: 'good',
    body: 'When a friend sends you a quest, tags you or wants to add you, you won’t hear about it.',
    quietLabel: 'Go without',
    loudLabel: 'Turn on notifications',
  },
  {
    icon: 'exclamationmark.triangle.fill',
    title: 'Sure about that?',
    accentWord: 'that',
    body: 'Here’s all we’d send:',
    points: ['Quests your friends dare you to do', 'Comments on your photos', 'Friends who join, and the daily quest'],
    quietLabel: 'I’m sure',
    loudLabel: 'OK, turn them on',
  },
];

export default function NotifStep({ onNext }) {
  return (
    <PermissionPrimer
      testID="step-notif"
      card={CARD}
      declines={DECLINES}
      request={requestNotifications}
      background={<NotifPreview />}
      onResult={onNext}
    />
  );
}
