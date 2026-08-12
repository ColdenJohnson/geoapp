import { StyleSheet, TextInput, TouchableOpacity, Pressable, View, Text, Alert, ActivityIndicator, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { Image } from 'expo-image';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { AuthContext } from '../hooks/AuthContext';
import { updateUserProfile, setUserHandle, deleteMyAccount } from '@/lib/api';
import { usePalette } from '@/hooks/usePalette';
import { createFormStyles } from '@/components/ui/FormStyles';
import { CTAButton } from '@/components/ui/Buttons';
import { PreferenceToggleRow } from '@/components/ui/PreferenceToggleRow';
import { spacing } from '@/theme/tokens';
import emptyPfp from '@/assets/images/empty_pfp.png';
import * as ImagePicker from 'expo-image-picker';
import auth from '@react-native-firebase/auth';
import storage from '@react-native-firebase/storage';
import { goBackOrHome } from '@/lib/navigation';
import { normalizeThemePreference } from '@/theme/themePreference';
import { textStyles } from '@/theme/typography';
import { getHandleValidationMessage, normalizeHandleInput } from '@/lib/handleValidation';

const BIO_MAX_LENGTH = 100;

export default function EditProfileScreen() {
  const { user, profile, setProfile, setUser } = useContext(AuthContext);
  const [formDisplayName, setFormDisplayName] = useState('');
  const [formBio, setFormBio] = useState('');
  const [handleInput, setHandleInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [handleStatus, setHandleStatus] = useState(null);
  const defaultPrivacySyncInFlightRef = useRef(false);
  const desiredDefaultPrivateRef = useRef(null);
  const acknowledgedDefaultPrivateRef = useRef(null);
  const themePreferenceSyncInFlightRef = useRef(false);
  const desiredThemePreferenceRef = useRef(null);
  const acknowledgedThemePreferenceRef = useRef(null);
  const photoAttributionSyncInFlightRef = useRef(false);
  const desiredPhotoAttributionRef = useRef(null);
  const acknowledgedPhotoAttributionRef = useRef(null);
  const router = useRouter();
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const formStyles = useMemo(() => createFormStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const isDefaultPinPrivate = profile?.default_pin_private === true;
  const themePreference = normalizeThemePreference(profile?.theme_preference);
  const isPhotoAttribution = profile?.photo_attribution !== false;
  const trimmedHandleInput = normalizeHandleInput(handleInput);
  const isHandleChanged = trimmedHandleInput !== '' && trimmedHandleInput !== (profile?.handle || '');
  const handleValidationMessage = isHandleChanged ? getHandleValidationMessage(handleInput) : null;
  const isSaveDisabled = !!handleValidationMessage;

  useEffect(() => {
    setFormDisplayName(profile?.display_name || '');
    setFormBio((profile?.bio || '').slice(0, BIO_MAX_LENGTH));
    setHandleInput(profile?.handle || '');
  }, [profile?.display_name, profile?.bio, profile?.handle]);

  useEffect(() => {
    const value = profile?.default_pin_private === true;
    acknowledgedDefaultPrivateRef.current = value;
    desiredDefaultPrivateRef.current = value;
  }, [profile?.default_pin_private]);

  useEffect(() => {
    const value = normalizeThemePreference(profile?.theme_preference);
    acknowledgedThemePreferenceRef.current = value;
    desiredThemePreferenceRef.current = value;
  }, [profile?.theme_preference]);

  const flushDefaultPrivacyUpdates = useCallback(async () => {
    if (!user?.uid || defaultPrivacySyncInFlightRef.current) return;
    defaultPrivacySyncInFlightRef.current = true;
    try {
      while (
        typeof desiredDefaultPrivateRef.current === 'boolean' &&
        desiredDefaultPrivateRef.current !== acknowledgedDefaultPrivateRef.current
      ) {
        const target = desiredDefaultPrivateRef.current;
        const updated = await updateUserProfile(user.uid, { default_pin_private: target });
        if (!updated || typeof updated?.default_pin_private !== 'boolean') {
          const fallback = typeof acknowledgedDefaultPrivateRef.current === 'boolean'
            ? acknowledgedDefaultPrivateRef.current
            : false;
          desiredDefaultPrivateRef.current = fallback;
          setProfile((prev) => ({ ...(prev || {}), default_pin_private: fallback }));
          break;
        }
        const persisted = updated.default_pin_private === true;
        acknowledgedDefaultPrivateRef.current = persisted;
        setProfile(updated);
      }
    } finally {
      defaultPrivacySyncInFlightRef.current = false;
      if (
        typeof desiredDefaultPrivateRef.current === 'boolean' &&
        desiredDefaultPrivateRef.current !== acknowledgedDefaultPrivateRef.current
      ) {
        flushDefaultPrivacyUpdates();
      }
    }
  }, [setProfile, user?.uid]);

  const onToggleDefaultPinPrivacy = useCallback((nextValue) => {
    if (!user?.uid) return;
    const optimisticValue = !!nextValue;
    desiredDefaultPrivateRef.current = optimisticValue;
    setProfile((prev) => ({ ...(prev || {}), default_pin_private: optimisticValue }));
    flushDefaultPrivacyUpdates();
  }, [flushDefaultPrivacyUpdates, setProfile, user?.uid]);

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

  useEffect(() => {
    const value = profile?.photo_attribution !== false;
    acknowledgedPhotoAttributionRef.current = value;
    desiredPhotoAttributionRef.current = value;
  }, [profile?.photo_attribution]);

  const flushPhotoAttributionUpdates = useCallback(async () => {
    if (!user?.uid || photoAttributionSyncInFlightRef.current) return;
    photoAttributionSyncInFlightRef.current = true;
    try {
      while (
        typeof desiredPhotoAttributionRef.current === 'boolean' &&
        desiredPhotoAttributionRef.current !== acknowledgedPhotoAttributionRef.current
      ) {
        const target = desiredPhotoAttributionRef.current;
        const updated = await updateUserProfile(user.uid, { photo_attribution: target });
        if (!updated || typeof updated?.photo_attribution !== 'boolean') {
          const fallback = acknowledgedPhotoAttributionRef.current !== false;
          desiredPhotoAttributionRef.current = fallback;
          setProfile((prev) => ({ ...(prev || {}), photo_attribution: fallback }));
          break;
        }
        acknowledgedPhotoAttributionRef.current = updated.photo_attribution !== false;
        setProfile(updated);
      }
    } finally {
      photoAttributionSyncInFlightRef.current = false;
      if (
        typeof desiredPhotoAttributionRef.current === 'boolean' &&
        desiredPhotoAttributionRef.current !== acknowledgedPhotoAttributionRef.current
      ) {
        flushPhotoAttributionUpdates();
      }
    }
  }, [setProfile, user?.uid]);

  const onTogglePhotoAttribution = useCallback((nextValue) => {
    if (!user?.uid) return;
    const optimisticValue = !!nextValue;
    desiredPhotoAttributionRef.current = optimisticValue;
    setProfile((prev) => ({ ...(prev || {}), photo_attribution: optimisticValue }));
    flushPhotoAttributionUpdates();
  }, [flushPhotoAttributionUpdates, setProfile, user?.uid]);

  async function uploadImageToStorage(uri) {
    // Minimal: no compression here; reuse your existing pattern from Upload tab
    const resp = await fetch(uri);
    const blob = await resp.blob();
    const safeName = uri.split('/').pop() || 'photo.jpg';
    const fileName = `profile_${user?.uid || 'anon'}_${Date.now()}_${safeName}`;
    const ref = storage().ref(`profile_photos/${fileName}`);
    await ref.put(blob);
    const downloadURL = await ref.getDownloadURL();
    return downloadURL;
  }

  const pickAndUploadPhoto = async () => {
    try {
      if (!user?.uid) return;
      // Ask for permission
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (perm.status !== 'granted') {
        console.warn('Media library permission not granted');
        return;
      }
      // Launch picker
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.9,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset?.uri) return;
      setUploading(true);

      const url = await uploadImageToStorage(asset.uri);

      // Persist to your profile
      const updated = await updateUserProfile(user.uid, { photo_url: url });
      if (updated) setProfile(updated);
    } catch (e) {
      console.error('Profile photo upload failed:', e);
    } finally {
      setUploading(false);
    }
  };

  const saveChanges = () => {
    if (!user?.uid || handleValidationMessage) return;
    setHandleStatus(null);
    const uid = user.uid;
    const baseProfile = profile;
    const nextDisplayName = formDisplayName;
    const nextBio = formBio;
    const nextHandleInput = handleInput;
    router.back();

    void (async () => {
      try {
        let updatedProfile = baseProfile;

        const updates = {};
        if (nextDisplayName !== (baseProfile?.display_name || '')) updates.display_name = nextDisplayName;
        const normalizedBio = typeof nextBio === 'string' ? nextBio.slice(0, BIO_MAX_LENGTH) : '';
        if (normalizedBio !== (baseProfile?.bio || '')) updates.bio = normalizedBio;

        if (Object.keys(updates).length > 0) {
          const updated = await updateUserProfile(uid, updates);
          if (updated) updatedProfile = updated;
        }

        let trimmed = nextHandleInput.trim();
        if (trimmed.startsWith('@')) trimmed = trimmed.slice(1);
        if (trimmed && trimmed !== (baseProfile?.handle || '')) {
          const resp = await setUserHandle(trimmed);
          if (resp?.success) {
            updatedProfile = { ...(updatedProfile || baseProfile || {}), handle: resp.handle };
          }
        }

        if (updatedProfile) {
          setProfile(updatedProfile);
        }
      } catch (error) {
        console.error('Edit profile background save failed:', error);
      }
    })();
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

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: spacing['2xl'] + insets.top, paddingBottom: spacing['2xl'] }
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      >
        <View style={styles.body}>
          <Text style={styles.pageTitle}>Edit Profile</Text>

          {/* Profile Photo */}
          <View style={[formStyles.card, styles.headerCard]}>
            <TouchableOpacity onPress={pickAndUploadPhoto} disabled={uploading} style={styles.profileImageWrap}>
              <Image
                source={profile?.photo_url ? { uri: profile.photo_url } : emptyPfp}
                style={styles.profileImage}
                contentFit="cover"
                cachePolicy="memory-disk"
              />
              {uploading ? (
                <View style={styles.profileOverlay}>
                  <View style={styles.profileOverlayBackdrop} />
                  <View style={styles.profileOverlayContent}>
                    <ActivityIndicator size="small" color={colors.text} />
                    <Text style={styles.profileOverlayText}>Uploading...</Text>
                  </View>
                </View>
              ) : null}
            </TouchableOpacity>
          </View>

          <View style={[formStyles.card, styles.formCard]}>
            <Text style={styles.sectionTitle}>Display Name</Text>
            <TextInput
              style={formStyles.input}
              placeholder="Enter display name"
              value={formDisplayName}
              onChangeText={setFormDisplayName}
              placeholderTextColor={colors.textMuted}
              selectionColor={colors.primary}
              cursorColor={colors.text}
            />

            <Text style={styles.sectionTitle}>Unique Handle</Text>
            <TextInput
              style={[formStyles.input, handleValidationMessage && styles.invalidInput]}
              placeholder="your_handle"
              value={handleInput}
              onChangeText={(value) => {
                setHandleInput(value);
                if (handleStatus) setHandleStatus(null);
              }}
              autoCapitalize="none"
              autoCorrect={false}
              placeholderTextColor={colors.textMuted}
              selectionColor={colors.primary}
              cursorColor={colors.text}
            />
            {handleValidationMessage || handleStatus ? (
              <Text style={styles.statusText}>{handleValidationMessage || handleStatus}</Text>
            ) : null}

            <Text style={styles.sectionTitle}>Bio</Text>
            <TextInput
              style={[formStyles.input, styles.bioInput]}
              placeholder=""
              value={formBio}
              onChangeText={(value) => setFormBio(value.slice(0, BIO_MAX_LENGTH))}
              maxLength={BIO_MAX_LENGTH}
              multiline
              numberOfLines={2}
              scrollEnabled={false}
              placeholderTextColor={colors.textMuted}
              selectionColor={colors.primary}
              cursorColor={colors.text}
            />
            <Text style={styles.bioCounter}>{`${formBio.length}/${BIO_MAX_LENGTH}`}</Text>
          </View>

          <View style={[formStyles.card, styles.preferenceCard]}>
            <Text style={styles.sectionTitle}>Appearance</Text>
            <View style={styles.segmentedControl}>
              <Pressable
                onPress={() => onSelectThemePreference('dark')}
                disabled={!user?.uid}
                style={({ pressed }) => [
                  styles.segmentButton,
                  themePreference === 'dark' && styles.segmentButtonActive,
                  pressed && user?.uid ? styles.pressed : null,
                ]}
              >
                <Text style={[styles.segmentText, themePreference === 'dark' && styles.segmentTextActive]}>
                  Dark
                </Text>
              </Pressable>
              <Pressable
                onPress={() => onSelectThemePreference('light')}
                disabled={!user?.uid}
                style={({ pressed }) => [
                  styles.segmentButton,
                  themePreference === 'light' && styles.segmentButtonActive,
                  pressed && user?.uid ? styles.pressed : null,
                ]}
              >
                <Text style={[styles.segmentText, themePreference === 'light' && styles.segmentTextActive]}>
                  Light
                </Text>
              </Pressable>
            </View>
            <Text style={styles.preferenceHelp}>
              Theme is app-controlled and saved to your account for future devices.
            </Text>
          </View>

          <View style={[formStyles.card, styles.preferenceCard]}>
            <Text style={styles.sectionTitle}>Upload Defaults</Text>
            <PreferenceToggleRow
              label="New pins private by default"
              description="When enabled, new pins you create are friends-only unless you change privacy on that pin later."
              value={isDefaultPinPrivate}
              onValueChange={onToggleDefaultPinPrivacy}
              disabled={!user?.uid}
            />
          </View>

          <View style={[formStyles.card, styles.preferenceCard]}>
            <Text style={styles.sectionTitle}>Downloads</Text>
            <PreferenceToggleRow
              label="Save photo attribution"
              description="When enabled, photos you download include a SideQuest watermark."
              value={isPhotoAttribution}
              onValueChange={onTogglePhotoAttribution}
              disabled={!user?.uid}
            />
          </View>
        </View>

        <Pressable
          onPress={signOut}
          style={styles.secondaryActionPressable}
          disabled={signingOut}
        >
          <Text style={styles.deleteText}>{signingOut ? 'Signing Out...' : 'Sign Out'}</Text>
        </Pressable>

        <Pressable
          onPress={confirmDeleteAccount}
          style={styles.deletePressable}
          disabled={deleting || signingOut}
        >
          <Text style={styles.deleteText}>{deleting ? 'Deleting Account...' : 'Delete Account'}</Text>
        </Pressable>
      </ScrollView>
      
      <View style={[styles.footerActions, { paddingBottom: spacing.lg + insets.bottom }]}>
        <View style={styles.footerActionsInner}>
          <View style={styles.actionRow}>
            <CTAButton
              title="Cancel"
              onPress={() => goBackOrHome(router)}
              style={styles.actionButton}
              variant="primary"
            />
            <CTAButton
              title="Save"
              onPress={saveChanges}
              variant="filled"
              style={styles.actionButtonLast}
              disabled={isSaveDisabled}
            />
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    content: {
      flexGrow: 1,
      paddingHorizontal: spacing.xl,
      width: '100%',
      maxWidth: 520,
      alignSelf: 'center',
    },
    body: {
      flexGrow: 1,
    },
    pageTitle: {
      ...textStyles.pageTitleCompact,
      color: colors.primary,
      marginBottom: spacing.md,
      textAlign: 'center',
    },
    actionRow: {
      flexDirection: 'row',
    },
    footerActions: {
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.md,
    },
    footerActionsInner: {
      width: '100%',
      maxWidth: 520,
      alignSelf: 'center',
    },
    actionButton: {
      flex: 1,
      marginRight: spacing.sm,
    },
    actionButtonLast: {
      flex: 1,
      marginRight: 0,
    },
    headerCard: {
      alignItems: 'center',
      marginBottom: spacing.lg,
      paddingTop: spacing.xl,
      paddingBottom: spacing.lg,
    },
    profileImageWrap: {
      width: 108,
      height: 108,
      borderRadius: 54,
      marginBottom: spacing.md,
      overflow: 'hidden',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 8 },
      shadowRadius: 16,
      shadowOpacity: 0.12,
      elevation: 6,
    },
    profileImage: {
      width: '100%',
      height: '100%',
    },
    profileOverlay: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
    },
    profileOverlayBackdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.bg,
      opacity: 0.75,
    },
    profileOverlayContent: {
      alignItems: 'center',
      gap: 6,
    },
    profileOverlayText: {
      ...textStyles.buttonSmall,
      color: colors.text,
      letterSpacing: 0.6,
    },
    formCard: {
      paddingTop: spacing.lg,
    },
    preferenceCard: {
      marginTop: spacing.sm,
    },
    segmentedControl: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 4,
      borderRadius: 16,
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.border,
    },
    segmentButton: {
      flex: 1,
      minHeight: 44,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    segmentButtonActive: {
      backgroundColor: colors.surface,
    },
    segmentText: {
      ...textStyles.sectionTitleSm,
      color: colors.textMuted,
      letterSpacing: 0.9,
    },
    segmentTextActive: {
      color: colors.primary,
    },
    preferenceHelp: {
      ...textStyles.bodySmallStrong,
      color: colors.textMuted,
      lineHeight: 18,
      marginTop: spacing.sm,
    },
    pressed: {
      opacity: 0.92,
    },
    deletePressable: {
      marginTop: spacing.sm,
      alignSelf: 'center',
    },
    secondaryActionPressable: {
      marginTop: spacing.md,
      alignSelf: 'center',
    },
    deleteText: {
      ...textStyles.bodySmallStrong,
      color: colors.textMuted,
    },
    sectionTitle: {
      ...textStyles.sectionTitle,
      color: colors.text,
      marginBottom: spacing.sm,
      marginTop: spacing.md,
    },
    statusText: {
      ...textStyles.bodySmallStrong,
      color: colors.danger,
      marginBottom: spacing.sm,
    },
    invalidInput: {
      borderColor: colors.danger,
    },
    bioInput: {
      height: 80,
      paddingTop: spacing.sm,
      paddingBottom: spacing.sm,
      textAlignVertical: 'top',
    },
    bioCounter: {
      marginTop: spacing.xs,
      textAlign: 'right',
      color: colors.textMuted,
      ...textStyles.bodySmallStrong,
    },
  });
}
