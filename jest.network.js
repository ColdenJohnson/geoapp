// Tests never use the network. Without this, a test that forgets to mock an API call reaches the real backend
// (the default base URL is production): the suite used to record usage events there.
// http, https, fetch and axios all open their connection here. It fails like being offline, so app code handles it.
const net = require('net');

net.Socket.prototype.connect = function blockedConnect() {
  return this.destroy(new Error('Network is blocked in tests (jest.network.js). Mock this call.'));
};
