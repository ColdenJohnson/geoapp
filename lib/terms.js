// Terms and privacy policy, linked from the login and number steps. Apple's standard EULA applies on top (no custom EULA in App Store Connect).
import { Alert, Linking } from 'react-native';

const EULA_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';

const PRIVACY_URL = 'https://newside.quest/privacy';

const TERMS = `By using SideQuest you agree to Apple's standard EULA and to these rules:

There is no tolerance for objectionable content or abusive users. Don't post anything illegal, hateful, sexual, violent, harassing or spammy.

You can report content and block users from the ••• menu on a photo, or by holding down on a comment. We may remove content and accounts that break these rules.`;

export function showTerms() {
  Alert.alert('Terms of Use', TERMS, [
    { text: 'Full EULA', onPress: () => { Linking.openURL(EULA_URL); } },
    { text: 'OK', style: 'cancel' },
  ]);
}

export const showPrivacy = () => { Linking.openURL(PRIVACY_URL); };
