import React from 'react';
import PermissionPrimer from '@/components/onboarding/PermissionPrimer';
import { requestNotifications } from '@/lib/onboarding/permissions';

const CARD = {
  icon: 'message.fill',
  dot: true,
  title: 'Please turn on notifications',
  body: 'Friends will challenge you. Don’t find out three days late.',
  quietLabel: 'Don’t allow',
  loudLabel: 'Allow',
};
const DECLINE = {
  emoji: '😢',
  title: 'You’ll miss the good stuff',
  body: 'Pinky promise we won’t spam you',
  quietLabel: 'I’m sure',
  loudLabel: 'Turn on notifications',
};

export default function NotifStep({ onNext }) {
  return <PermissionPrimer testID="step-notif" stepId="notif" card={CARD} declines={[DECLINE]} request={requestNotifications} onResult={onNext} />;
}
