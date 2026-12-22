#!/usr/bin/env node
// Server half of scripts/reset-new-user.sh: deletes the e2e_tester account so the next login with
// the Firebase test number creates a brand-new uid. Docs: docs/NEW_USER_TESTING.md.
//   node scripts/reset-new-user.js            delete app data (local backend) + the Firebase user
//   node scripts/reset-new-user.js --whoami   print the tester's current uid (deletes nothing)
// Only ever touches the test number, and only against a local/LAN backend.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const TEST_PHONE = '+16505553434';
const TEST_CODE = '123456';
const ROOT = path.join(__dirname, '..');
const IDT = 'https://identitytoolkit.googleapis.com/v1';

function fail(message) {
  console.error(`reset-new-user: ${message}`);
  process.exit(1);
}

// The uncommented EXPO_PUBLIC_BASE_URL in .env.local, i.e. the backend the app talks to.
function readEnvBaseUrl() {
  const file = path.join(ROOT, '.env.local');
  if (!fs.existsSync(file)) return null;
  const line = fs.readFileSync(file, 'utf8').split('\n').find((l) => /^\s*EXPO_PUBLIC_BASE_URL\s*=/.test(l));
  return line ? line.split('=').slice(1).join('=').trim().replace(/^["']|["']$/g, '') : null;
}

// Local or private-LAN hosts only: never prod (Cloud Run, startside.quest) or any public host.
function isLocalBackend(url) {
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  return host === 'localhost'
    || host === '127.0.0.1'
    || /^10\./.test(host)
    || /^192\.168\./.test(host)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
}

async function idt(method, body, apiKey, attempt = 1) {
  let response;
  try {
    response = await fetch(`${IDT}/${method}?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (error) {
    // Connection resets to googleapis happen now and then (proxy/VPN); retry a couple of times.
    if (attempt < 3) return idt(method, body, apiKey, attempt + 1);
    fail(`${method} unreachable (${error.cause?.code || error.message})`);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${method}: ${data?.error?.message || response.status}`);
  return data;
}

async function signInTestNumber(apiKey) {
  const { sessionInfo } = await idt('accounts:sendVerificationCode', { phoneNumber: TEST_PHONE }, apiKey);
  return idt('accounts:signInWithPhoneNumber', { sessionInfo, code: TEST_CODE }, apiKey);
}

async function main() {
  const whoami = process.argv.includes('--whoami');
  const baseUrl = process.env.RESET_BACKEND_URL || readEnvBaseUrl() || 'http://localhost:3500';
  if (!whoami && !isLocalBackend(baseUrl)) fail(`refusing: backend ${baseUrl} is not local/LAN (switch .env.local to dev)`);
  const apiKey = execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Print :API_KEY', path.join(ROOT, 'GoogleService-Info.plist')])
    .toString().trim();

  const session = await signInTestNumber(apiKey);
  if (session.phoneNumber && session.phoneNumber !== TEST_PHONE) fail(`signed in as ${session.phoneNumber}, not the test number`);

  if (whoami) {
    if (session.isNewUser) {
      // Signing in just created the account; undo it so the app's first login still counts as new.
      await idt('accounts:delete', { idToken: session.idToken }, apiKey);
      console.log('No tester account exists yet (log in through the app first).');
    } else {
      console.log(`uid=${session.localId}`);
    }
    return;
  }

  const oldUid = session.localId;
  if (session.isNewUser) {
    console.log('No existing tester account; removing the one this sign-in just created.');
  } else {
    console.log(`Deleting tester uid=${oldUid} via ${baseUrl}/delete_account`);
    const response = await fetch(`${baseUrl}/delete_account`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${session.idToken}` },
    }).catch((error) => fail(`backend ${baseUrl} unreachable (${error.message}); is nodemon running?`));
    const body = await response.json().catch(() => ({}));
    if (!response.ok) fail(`DELETE /delete_account -> ${response.status} ${JSON.stringify(body)}`);
    console.log(`  app data deleted (backend authDeleted=${body.authDeleted})`);
    console.log(`OLD_UID=${oldUid}`);
  }

  // Fallback: the backend's Admin deleteUser can fail locally; the user can always delete itself.
  try {
    await idt('accounts:delete', { idToken: session.idToken }, apiKey);
    console.log('  Firebase user deleted');
  } catch (error) {
    if (!/USER_NOT_FOUND/.test(error.message)) throw error;
    console.log('  Firebase user already gone');
  }
}

main().catch((error) => fail(`${error.message}${error.cause ? ` (${error.cause.code || error.cause.message})` : ''}`));
