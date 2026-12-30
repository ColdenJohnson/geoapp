// Every onboarding request (SPEC 2). Resolves { ok: true, data } or { ok: false, error, status }; never throws.
import { apiGet, apiPost } from '@/lib/apiClient';

const CONFIG = { timeout: 10000 };

async function run(request) {
  try {
    const { data } = await request;
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: error?.response?.data?.error || error?.message || 'failed', status: error?.response?.status ?? 0 };
  }
}
const get = (path) => run(apiGet(path, CONFIG));
const post = (path, body = {}) => run(apiPost(path, body, CONFIG));

export const checkHandle = (handle) => get(`/handles/${encodeURIComponent(handle)}/available`);
export const claimHandle = (handle) => post('/user/handle', { handle, onboarding: 1 });
export const completeOnboarding = (outcome) => post('/onboarding/complete', { outcome });
export const syncPhone = () => post('/me/phone/sync');
// names: as long as numbers and in the same order, null where there is none. Older backends ignore them.
export const syncContacts = ({ syncId, region, numbers, names, last }) => (
  post('/contacts/sync', { sync_id: syncId, region, phone_numbers: numbers, names, last: Boolean(last) })
);
export const getSuggestions = ({ basedOn } = {}) => (
  get(basedOn?.length
    ? `/friends/suggestions?based_on=${basedOn.slice(0, 20).map(encodeURIComponent).join(',')}`
    : '/friends/suggestions?limit=60')
);
export const requestFriends = (uids) => post('/friends/requests/batch', { target_uids: uids });
export const getMyInvite = () => get('/invites/me');
export const recordInvite = (body) => post('/invites', body);
export const lookupInvite = (code) => get(`/invites/${encodeURIComponent(code)}`);
export const claimInvite = (code, via) => post('/invites/claim', { code, via });
export const devStartOver = () => post('/dev/start-over');
