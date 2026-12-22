// Regression: Friends feed -> photo (quest beneath) -> two fast swipe-backs slid the quest back in.
// react-native-screens re-attached the natively popped quest from JS's delayed state update. The fix is
// patches/react-native-screens+4.11.1.patch (backport of 4.21+, which needs RN 0.81). patch-package only
// warns when a patch no longer applies, so this fails if an upgrade silently drops the fix.
const fs = require('fs');
const path = require('path');

const screensDir = path.dirname(require.resolve('react-native-screens/package.json'));

it('react-native-screens never re-attaches a natively dismissed screen', () => {
  const { version } = require('react-native-screens/package.json');
  const [major, minor] = version.split('.').map(Number);
  if (major > 4 || (major === 4 && minor >= 21)) return; // fixed upstream
  const stack = fs.readFileSync(path.join(screensDir, 'ios/RNSScreenStack.mm'), 'utf8');
  expect(stack).toContain('screen.controller.isRemovedFromParent && !screen.preventNativeDismiss');
});
