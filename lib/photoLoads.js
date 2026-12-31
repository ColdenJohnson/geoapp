// Counts where shown photos came from: memory, disk or the network. Only the totals go to our backend, with the
// session heartbeat (lib/analytics.js), for the dashboard's Costs tab. A photo loaded ahead counts as "disk".
let counts = {};

const FROM = { memory: 'memory', disk: 'disk', none: 'network' };

// For <Image onLoad>. Photos still being uploaded are local files and don't count.
export function countPhotoLoad(event) {
  const from = FROM[event?.cacheType];
  if (from && /^https?:/.test(event.source?.url || '')) counts[from] = (counts[from] || 0) + 1;
}

// Undefined when there is nothing to report, so the field is left out of the request.
export function takePhotoLoads() {
  const taken = counts;
  counts = {};
  return Object.keys(taken).length ? taken : undefined;
}

// Sending failed: report them next time.
export function returnPhotoLoads(taken) {
  for (const [from, count] of Object.entries(taken || {})) counts[from] = (counts[from] || 0) + count;
}
