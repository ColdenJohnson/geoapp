// Block a user (••• menus). Uses POST /reports with target 'user': the server hides everything by a reported
// user (utils/hidden.js) and the report lands in our admin queue. Also unfriends them.
import { Alert } from 'react-native';

import { removeFriend, reportContent } from '@/lib/api';
import { removeFeedUser } from '@/lib/feedStore';

// `onDone(ok)` lets the caller toast "Blocked" / a failure.
export function blockUser(uid, onDone) {
  if (!uid) return;
  Alert.alert('Block this user?', "You won't see their posts or comments anymore, and we'll be notified to review their account.", [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Block',
      style: 'destructive',
      onPress: async () => {
        const ok = await reportContent('user', String(uid), 'Blocked');
        if (ok) {
          removeFeedUser(uid);
          removeFriend(uid); // 404 when they weren't a friend
        }
        onDone?.(ok);
      },
    },
  ]);
}
