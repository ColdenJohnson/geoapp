// The new user, as the friends steps show them. The photo may still be uploading, so the local file comes first.
import { useContext, useMemo } from 'react';
import { AuthContext } from '@/hooks/AuthContext';

export function useMe(flow) {
  const { user, profile, refreshFriends } = useContext(AuthContext);
  const uid = user?.uid;
  const photo = flow.get('photoUri') || profile?.photo_url || null;
  const name = flow.get('name') || profile?.display_name || profile?.handle || '';
  const me = useMemo(() => ({ uid, photo_url: photo, display_name: name, handle: profile?.handle }), [uid, photo, name, profile?.handle]);
  return { me, phoneNumber: user?.phoneNumber, refreshFriends };
}
