// Proves jest.network.js: nothing in the suite can reach a real server. The suite used to send events to production.
// Uses a local server, so a broken guard fails here without contacting anything outside.
import axios from 'axios';

const http = require('http');
const tls = require('tls');

describe('network guard', () => {
  let server;
  let port;
  let connections = 0;

  beforeAll(async () => {
    server = http.createServer((req, res) => res.end('reached'));
    server.on('connection', () => { connections += 1; });
    await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    port = server.address().port;
  });
  afterAll(() => new Promise((resolve) => { server.close(resolve); }));

  const viaHttp = () => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, agent: false }, (res) => { res.resume(); resolve(); }).on('error', reject);
  });
  const viaTls = () => new Promise((resolve, reject) => {
    tls.connect({ host: '127.0.0.1', port }, resolve).on('error', reject);
  });

  it.each([
    ['http', viaHttp],
    ['tls', viaTls],
    ['fetch', () => fetch(`http://127.0.0.1:${port}`)],
    ['axios', () => axios.get(`http://127.0.0.1:${port}`, { timeout: 1000 })],
  ])('blocks %s before it connects', async (_name, request) => {
    await expect(request()).rejects.toBeTruthy();
    expect(connections).toBe(0);
  });
});
