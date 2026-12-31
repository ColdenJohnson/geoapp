import { Alert, ActivityIndicator, AppState, Linking, ScrollView, Text, View } from 'react-native';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { AuthContext } from '../hooks/AuthContext';
import { updateUserProfile, setUserHandle, deleteMyAccount } from '@/lib/api';
import { usePalette } from '@/hooks/usePalette';
import Avatar from '@/components/friends/Avatar';
import FieldEditorSheet from '@/components/editprofile/FieldEditorSheet';
import CropModal from '@/components/onboarding/photo/CropModal';
import usePhotoPicker, { BAD_PHOTO } from '@/components/onboarding/photo/usePhotoPicker';
import Chip from '@/components/ui/Chip';
import { GroupedList, ListRow } from '@/components/ui/GroupedList';
import IconButton from '@/components/ui/IconButton';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { PreferenceToggleRow } from '@/components/ui/PreferenceToggleRow';
import PressableScale from '@/components/ui/PressableScale';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';
import auth from '@react-native-firebase/auth';
import { goBackOrHome } from '@/lib/navigation';
import { getAutoSave, setAutoSave } from '@/lib/autoSavePhotos';
import { getNotifications, requestNotifications } from '@/lib/onboarding/permissions';
import { forgetPendingName } from '@/lib/profileName';
import { cropPhoto, sendProfilePhoto } from '@/lib/profilePhoto';
import { normalizeThemePreference } from '@/theme/themePreference';
import { getHandleValidationMessage, normalizeHandleInput } from '@/lib/handleValidation';

const BIO_MAX_LENGTH = 100;
// New profiles are created with this placeholder bio; show it as empty.
const DEFAULT_BIO = 'empty bio';

export default function EditProfileScreen() {
  const { user, profile, setProfile, setUser } = useContext(AuthContext);
  const [editing, setEditing] = useState(null); // 'name' | 'handle' | 'bio'
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const hideGallerySyncInFlightRef = useRef(false);
  const desiredHideGalleryRef = useRef(null);
  const acknowledgedHideGalleryRef = useRef(null);
  const themePreferenceSyncInFlightRef = useRef(false);
  const desiredThemePreferenceRef = useRef(null);
  const acknowledgedThemePreferenceRef = useRef(null);
  const router = useRouter();
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const isGalleryHidden = profile?.hide_gallery === true;
  const themePreference = normalizeThemePreference(profile?.theme_preference);

  useEffect(() => {
    const value = profile?.hide_gallery === true;
    acknowledgedHideGalleryRef.current = value;
    desiredHideGalleryRef.current = value;
  }, [profile?.hide_gallery]);

  useEffect(() => {
    const value = normalizeThemePreference(profile?.theme_preference);
    acknowledgedThemePreferenceRef.current = value;
    desiredThemePreferenceRef.current = value;
  }, [profile?.theme_preference]);

  const flushHideGalleryUpdates = useCallback(async () => {
    if (!user?.uid || hideGallerySyncInFlightRef.current) return;
    hideGallerySyncInFlightRef.current = true;
    try {
      while (
        typeof desiredHideGalleryRef.current === 'boolean' &&
        desiredHideGalleryRef.current !== acknowledgedHideGalleryRef.current
      ) {
        const target = desiredHideGalleryRef.current;
        const updated = await updateUserProfile(user.uid, { hide_gallery: target });
        if (!updated || typeof updated?.hide_gallery !== 'boolean') {
          const fallback = typeof acknowledgedHideGalleryRef.current === 'boolean'
            ? acknowledgedHideGalleryRef.current
            : false;
          desiredHideGalleryRef.current = fallback;
          setProfile((prev) => ({ ...(prev || {}), hide_gallery: fallback }));
          break;
        }
        const persisted = updated.hide_gallery === true;
        acknowledgedHideGalleryRef.current = persisted;
        setProfile(updated);
      }
    } finally {
      hideGallerySyncInFlightRef.current = false;
      if (
        typeof desiredHideGalleryRef.current === 'boolean' &&
        desiredHideGalleryRef.current !== acknowledgedHideGalleryRef.current
      ) {
        flushHideGalleryUpdates();
      }
    }
  }, [setProfile, user?.uid]);

  const onToggleHideGallery = useCallback((nextValue) => {
    if (!user?.uid) return;
    const optimisticValue = !!nextValue;
    desiredHideGalleryRef.current = optimisticValue;
    setProfile((prev) => ({ ...(prev || {}), hide_gallery: optimisticValue }));
    flushHideGalleryUpdates();
  }, [flushHideGalleryUpdates, setProfile, user?.uid]);

  const flushThemePreferenceUpdates = useCallback(async () => {
    if (!user?.uid || themePreferenceSyncInFlightRef.current) return;
    themePreferenceSyncInFlightRef.current = true;
    try {
      while (
        typeof desiredThemePreferenceRef.current === 'string' &&
        desiredThemePreferenceRef.current !== acknowledgedThemePreferenceRef.current
      ) {
        const target = normalizeThemePreference(desiredThemePreferenceRef.current);
        const updated = await updateUserProfile(user.uid, { theme_preference: target });
        if (!updated) {
          const fallback = normalizeThemePreference(acknowledgedThemePreferenceRef.current);
          desiredThemePreferenceRef.current = fallback;
          setProfile((prev) => ({ ...(prev || {}), theme_preference: fallback }));
          break;
        }
        const persisted = normalizeThemePreference(updated.theme_preference);
        acknowledgedThemePreferenceRef.current = persisted;
        setProfile(updated);
      }
    } finally {
      themePreferenceSyncInFlightRef.current = false;
      if (
        typeof desiredThemePreferenceRef.current === 'string' &&
        desiredThemePreferenceRef.current !== acknowledgedThemePreferenceRef.current
      ) {
        flushThemePreferenceUpdates();
      }
    }
  }, [setProfile, user?.uid]);

  const onSelectThemePreference = useCallback((nextValue) => {
    if (!user?.uid) return;
    const optimisticValue = normalizeThemePreference(nextValue);
    desiredThemePreferenceRef.current = optimisticValue;
    setProfile((prev) => ({ ...(prev || {}), theme_preference: optimisticValue }));
    flushThemePreferenceUpdates();
  }, [flushThemePreferenceUpdates, setProfile, user?.uid]);

  // The new photo shows at once; the small copy is made and uploaded behind it.
  const [picked, setPicked] = useState(null); // in the cropper
  const [localPhoto, setLocalPhoto] = useState(null);
  const [photoError, setPhotoError] = useState('');
  const { pick, busy: picking, error: pickError } = usePhotoPicker(setPicked);
  const savePhoto = async (photo, { rect, bake }) => {
    setPhotoError('');
    setUploading(true);
    try {
      const uri = await cropPhoto(user.uid, photo, rect, bake);
      setLocalPhoto(uri);
      setPicked(null);
      const sent = await sendProfilePhoto(user.uid, uri, (saved) => setProfile((prev) => ({ ...(prev || {}), ...saved })));
      if (!sent) setPhotoError('Your photo didn’t upload. We’ll try again next time you open the app.');
    } catch (e) {
      console.warn('Could not crop the photo', e?.message);
      setPicked(null);
      setPhotoError(BAD_PHOTO);
    } finally {
      setUploading(false);
    }
  };

  const [savingSuggest, setSavingSuggest] = useState(false);
  const onToggleSuggest = async (next) => {
    if (!user?.uid) return;
    const show = (value) => setProfile((prev) => ({ ...(prev || {}), suggest_to_strangers: value }));
    show(next);
    setSavingSuggest(true);
    if (!(await updateUserProfile(user.uid, { suggest_to_strangers: next }))) show(!next);
    setSavingSuggest(false);
  };

  // Notifications can be changed in Settings, so look again whenever the app comes back.
  const [notifications, setNotifications] = useState(null);
  useEffect(() => {
    const refresh = () => getNotifications().then(({ status }) => setNotifications(status)).catch(() => {});
    refresh();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') refresh(); });
    return () => subscription.remove();
  }, []);
  const onPressNotifications = async () => {
    if (notifications === 'undetermined') setNotifications((await requestNotifications()).status);
    else Linking.openSettings();
  };

  // Also looked at again when the app comes back, because the permission can be taken away in Settings.
  const [autoSave, setAutoSaveShown] = useState(false);
  useEffect(() => {
    const refresh = () => getAutoSave(user?.uid).then(setAutoSaveShown).catch(() => {});
    refresh();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') refresh(); });
    return () => subscription.remove();
  }, [user?.uid]);
  const onToggleAutoSave = async (next) => {
    setAutoSaveShown(next);
    const isOn = await setAutoSave(user.uid, next).catch(() => false);
    setAutoSaveShown(isOn);
    if (next && !isOn) {
      Alert.alert('Photos access is off', 'Allow SideQuest to add photos in Settings, then turn this on again.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open Settings', onPress: () => Linking.openSettings() },
      ]);
    }
  };

  // Each editor saves on its own. Resolves with an error message to keep the sheet open.
  const saveField = async (field, draft) => {
    if (!user?.uid) return 'Not signed in.';
    try {
      if (field === 'handle') {
        const resp = await setUserHandle(normalizeHandleInput(draft));
        if (!resp?.success) return resp?.error || 'Could not save.';
        setProfile((prev) => ({ ...(prev || {}), handle: resp.handle }));
        return undefined;
      }
      const updates = field === 'name' ? { display_name: draft } : { bio: draft.slice(0, BIO_MAX_LENGTH) };
      const updated = await updateUserProfile(user.uid, updates);
      if (!updated) return 'Could not save.';
      setProfile(updated);
      if (field === 'name') forgetPendingName(user.uid); // an older one must not come back
      return undefined;
    } catch (error) {
      console.error('Edit profile save failed:', error);
      return 'Could not save.';
    }
  };

  const confirmDeleteAccount = () => {
    if (deleting) return;
    Alert.alert(
      'Delete Account',
      'This will permanently delete your account. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive',
          onPress: async () => {
            try {
              setDeleting(true);
              const resp = await deleteMyAccount();
              console.log('Delete account backend response:', resp);
              if (resp?.success) {
                if (resp?.authDeleted === false) {
                  console.warn('Delete account completed without Firebase Auth deletion. Signing out locally so the account can be recreated on next login.');
                }
                await auth().signOut();
                await AsyncStorage.removeItem('user_token');
                setUser(null);
                console.log('Account deleted');
              } else {
                console.error('Delete failed:', resp?.error || 'Unknown');
              }
            } catch (e) {
              console.error('Delete account error:', e);
            } finally {
              setDeleting(false);
            }
          }
        }
      ]
    );
  };

  const signOut = useCallback(async () => {
    if (signingOut) return;
    try {
      setSigningOut(true);
      await auth().signOut();
      await AsyncStorage.removeItem('user_token');
      setUser(null);
    } catch (error) {
      console.error('Sign out failed:', error);
      Alert.alert('Sign Out', 'Unable to sign out right now.');
    } finally {
      setSigningOut(false);
    }
  }, [setUser, signingOut]);

  const bio = profile?.bio && profile.bio !== DEFAULT_BIO ? profile.bio.slice(0, BIO_MAX_LENGTH) : '';
  const handleValidate = (draft) => (normalizeHandleInput(draft) ? getHandleValidationMessage(draft) : 'Pick a username.');

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + space.s2,
          paddingBottom: insets.bottom + space.s10,
          paddingHorizontal: space.s4,
          width: '100%',
          maxWidth: 520,
          alignSelf: 'center',
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, paddingHorizontal: space.s1 }}>
          <IconButton name="chevron.left" onPress={() => goBackOrHome(router)} accessibilityLabel="Back" testID="screen-header-back" />
          <Text accessibilityRole="header" style={[type.title, { color: colors.text }]}>Edit profile</Text>
          <View style={{ width: 44 }} />
        </View>

        <View style={{ alignItems: 'center', marginTop: space.s6, marginBottom: space.s8 }}>
          <PressableScale
            onPress={() => pick('library')}
            disabled={picking || uploading}
            scaleTo={0.97}
            accessibilityLabel="Change photo"
            testID="edit-avatar"
          >
            <Avatar user={localPhoto ? { ...profile, photo_url: localPhoto } : profile} size={120} />
            {uploading ? (
              <View
                style={{
                  position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 60,
                  alignItems: 'center', justifyContent: 'center', backgroundColor: colors.overlay,
                }}
              >
                <ActivityIndicator color={colors.text} />
              </View>
            ) : null}
            <View
              style={{
                position: 'absolute', right: 0, bottom: 0, width: 36, height: 36, borderRadius: 18,
                alignItems: 'center', justifyContent: 'center',
                backgroundColor: colors.chip, borderWidth: 3, borderColor: colors.canvas,
              }}
            >
              <IconSymbol name="pencil" size={14} color={colors.text} weight="semibold" />
            </View>
          </PressableScale>
          {photoError || pickError ? (
            <Text style={[type.meta, { color: colors.danger, marginTop: space.s3, textAlign: 'center' }]}>{photoError || pickError}</Text>
          ) : null}
        </View>

        <GroupedList>
          <ListRow icon="person" label="Name" value={profile?.display_name || 'Add name'} onPress={() => setEditing('name')} testID="edit-name" />
          <ListRow icon="at" label="Username" value={profile?.handle ? `@${profile.handle}` : 'Pick one'} onPress={() => setEditing('handle')} testID="edit-handle" />
          <ListRow icon="text.alignleft" label="Bio" value={bio || 'Write about you…'} onPress={() => setEditing('bio')} testID="edit-bio" />
        </GroupedList>

        <GroupedList style={{ marginTop: space.s4 }}>
          <ListRow
            icon="circle.lefthalf.filled"
            label="Appearance"
            right={(
              <View style={{ flexDirection: 'row', gap: space.s2 }}>
                <Chip label="Dark" selected={themePreference === 'dark'} onPress={() => onSelectThemePreference('dark')} />
                <Chip label="Light" selected={themePreference === 'light'} onPress={() => onSelectThemePreference('light')} />
              </View>
            )}
          />
          <PreferenceToggleRow
            icon="eye.slash"
            label="Hide gallery"
            value={isGalleryHidden}
            onValueChange={onToggleHideGallery}
            disabled={!user?.uid}
          />
        </GroupedList>
        <Text style={[type.meta, { color: colors.textMuted, marginTop: space.s2, paddingHorizontal: space.s5 }]}>
          Hidden, friends only see your top photos.
        </Text>

        <GroupedList style={{ marginTop: space.s4 }}>
          <PreferenceToggleRow
            icon="person.2"
            label="Suggest me to new people"
            value={profile?.suggest_to_strangers !== false}
            onValueChange={onToggleSuggest}
            disabled={!user?.uid || savingSuggest}
            testID="edit-suggest"
          />
          <ListRow
            icon="bell"
            label="Notifications"
            value={notifications ? (notifications === 'granted' ? 'On' : 'Off') : ''}
            onPress={onPressNotifications}
            testID="edit-notifications"
          />
        </GroupedList>
        <Text style={[type.meta, { color: colors.textMuted, marginTop: space.s2, paddingHorizontal: space.s5 }]}>
          People new to SideQuest may see you as a suggested friend.
        </Text>

        <GroupedList style={{ marginTop: space.s4 }}>
          <PreferenceToggleRow
            icon="square.and.arrow.down"
            label="Save my photos to camera roll"
            value={autoSave}
            onValueChange={onToggleAutoSave}
            disabled={!user?.uid}
            testID="edit-auto-save"
          />
        </GroupedList>
        <Text style={[type.meta, { color: colors.textMuted, marginTop: space.s2, paddingHorizontal: space.s5 }]}>
          Photos you post are also saved to your phone.
        </Text>

        <GroupedList style={{ marginTop: space.s6 }}>
          <ListRow
            icon="rectangle.portrait.and.arrow.right"
            label={signingOut ? 'Signing out…' : 'Sign out'}
            chevron={false}
            onPress={signingOut ? () => {} : signOut}
          />
          <ListRow
            icon="trash"
            label={deleting ? 'Deleting…' : 'Delete account'}
            chevron={false}
            destructive
            onPress={deleting || signingOut ? () => {} : confirmDeleteAccount}
          />
        </GroupedList>
      </ScrollView>

      <CropModal
        photo={picked}
        busy={uploading}
        onCancel={() => setPicked(null)}
        onError={() => { setPicked(null); setPhotoError(BAD_PHOTO); }}
        onDone={savePhoto}
      />
      <FieldEditorSheet
        visible={editing === 'name'}
        title="Name"
        initialValue={profile?.display_name || ''}
        placeholder="Your name"
        onSave={(draft) => saveField('name', draft)}
        onClose={() => setEditing(null)}
      />
      <FieldEditorSheet
        visible={editing === 'handle'}
        title="Username"
        initialValue={profile?.handle || ''}
        placeholder="your_handle"
        prefix="@"
        autoCapitalize="none"
        validate={handleValidate}
        onSave={(draft) => saveField('handle', draft)}
        onClose={() => setEditing(null)}
      />
      <FieldEditorSheet
        visible={editing === 'bio'}
        title="Bio"
        initialValue={bio}
        placeholder="Write about you…"
        maxLength={BIO_MAX_LENGTH}
        multiline
        onSave={(draft) => saveField('bio', draft)}
        onClose={() => setEditing(null)}
      />
    </View>
  );
}
