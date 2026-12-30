// The people we suggest to a new user. The contacts step starts the search and add friends shows it, so nobody waits twice.
// Kept in memory only.
import { syncContactsNow } from '@/lib/contactsSync';
import { getSuggestions } from '@/lib/onboarding/api';

const SYNC_WAIT_MS = 8000; // a huge address book on a slow connection must not hold the flow
const RETRY_MS = 1000;
const MAX_PRESELECTED = 8;
const SLOW = {};
const wait = (ms, value) => new Promise((resolve) => { globalThis.setTimeout(() => resolve(value), ms); });

async function fetchPeople(matches = []) {
  let result = await getSuggestions();
  if (!result.ok) {
    await wait(RETRY_MS);
    result = await getSuggestions();
  }
  if (!result.ok && !matches.length) return { ok: false, invitedBy: [], items: [] };
  const { invited_by: invitedBy = [], items = [] } = result.data || {};
  // Only when the server can't store contacts: it looked them up once instead.
  const known = new Set(items.map((item) => item.uid));
  let room = MAX_PRESELECTED - items.filter((item) => item.preselected).length;
  const found = matches.filter((match) => match?.uid && !known.has(match.uid))
    .map((match) => ({ ...match, degree: 1, reason: 'contact', preselected: (room -= 1) >= 0 }));
  return { ok: true, invitedBy, items: [...found, ...items] };
}

let current = null; // { uid, withContacts, promise }
export const forgetPeople = () => { current = null; };

// Resolves { ok, invitedBy, items, later }. `later`: a promise of the full list, if syncing contacts took too long to wait for.
export function findPeople({ uid, withContacts }) {
  // After a no, back and then yes to contacts, the search without them won't do.
  if (current?.uid === uid && (current.withContacts || !withContacts)) return current.promise;
  const promise = (async () => {
    const sync = withContacts ? syncContactsNow() : Promise.resolve(null);
    const synced = await Promise.race([sync, wait(SYNC_WAIT_MS, SLOW)]);
    const people = await fetchPeople(synced?.matches);
    return { ...people, later: synced === SLOW ? sync.then((result) => fetchPeople(result.matches)) : null };
  })();
  current = { uid, withContacts, promise };
  promise.then((people) => { if (!people.ok && current?.promise === promise) forgetPeople(); });
  return promise;
}

// People with some connection to the user, not the active strangers.
export const countKnown = ({ invitedBy, items }) => invitedBy.length + items.filter((item) => item.reason !== 'active').length;

// contact_name: what the user calls them in their contacts. Worth showing when their name here is another one.
export function reasonText({ reason, mutual_count: mutual, handle, contact_name: contactName, display_name: displayName }) {
  switch (reason) {
    case 'contact': return contactName && contactName !== displayName ? `${contactName} in your contacts` : 'In your contacts';
    case 'may_know': return 'You may know them';
    case 'mutual':
      if (!mutual) return '2nd degree';
      return mutual > 1 ? `${mutual} mutual friends` : '1 mutual friend';
    case 'extended': return '3rd degree';
    case 'active': return 'Out questing lately';
    default: return handle ? `@${handle}` : ''; // found by searching
  }
}

export const firstName = (person) => (person?.display_name || '').trim().split(/\s+/)[0] || (person?.handle ? `@${person.handle}` : 'them');
