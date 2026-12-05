import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createVercelHandler } from '../server/vercel.js';
import { CHECKS } from '../server/provider.js';

function invoke(handler, { method = 'GET', body, preParsedBody, headers = {} } = {}) {
  return new Promise(resolve => {
    const req = Readable.from(body === undefined ? [] : [typeof body === 'string' ? body : JSON.stringify(body)]);
    if (preParsedBody !== undefined) req.body = preParsedBody;
    Object.assign(req, {
      url: '/api/test',
      method,
      headers: { host: 'quest-lab.vercel.app', 'x-forwarded-proto': 'https', 'content-type': 'application/json', ...headers },
      socket: { encrypted: true }
    });
    const res = {
      headers: {},
      status: 200,
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      writeHead(status, heads) { this.status = status; for (const [k, v] of Object.entries(heads)) this.setHeader(k, v); },
      end(data) { resolve({ status: this.status, headers: this.headers, text: String(data || ''), json() { return JSON.parse(this.text); } }); }
    };
    handler(req, res);
  });
}

function cookieHeader(setCookie) {
  const list = Array.isArray(setCookie) ? setCookie : [setCookie];
  return list
    .map(entry => entry.split(';')[0])
    .filter(pair => !pair.endsWith('=') && !pair.endsWith('=0'))
    .join('; ');
}

const wrong = async () => ({
  verdict: 'incorrect',
  gap: 'midpoint',
  checks: Object.fromEntries(CHECKS.map(k => [k, false])),
  evidence: 'Missing trace',
  hint: 'What is the middle of the current range?'
});

test('Vercel adapter persists encrypted session cookies across stateless invocations', async () => {
  const runHandler = createVercelHandler('run');
  const turnHandler = createVercelHandler('turn', { evaluate: wrong });
  const hintHandler = createVercelHandler('hint', {
    hintWriter: async () => ({ ...await wrong(), hint: 'Which range remains?', teachingFocus: 'boundaries' })
  });

  const created = await invoke(runHandler, { method: 'POST', preParsedBody: {} });
  assert.equal(created.status, 201);
  assert.match(created.headers['set-cookie'].join(' '), /HttpOnly/);
  assert.match(created.headers['set-cookie'].join(' '), /Secure/);

  let cookie = cookieHeader(created.headers['set-cookie']);
  const turn1 = await invoke(turnHandler, {
    method: 'POST',
    headers: { cookie },
    preParsedBody: { message: 'My trace', expectedTurn: 0 }
  });
  assert.equal(turn1.status, 200);
  assert.equal(turn1.json().turns, 1);
  assert.equal(turn1.json().hints, 0);
  assert.equal(turn1.json().hintAvailable, true);

  // Updated cookie with stale expectedTurn fails revision check
  cookie = cookieHeader(turn1.headers['set-cookie']);
  const stale = await invoke(turnHandler, {
    method: 'POST',
    headers: { cookie },
    preParsedBody: { message: 'Retry', expectedTurn: 0 }
  });
  assert.equal(stale.status, 409);

  // Updated cookie succeeds for hint request
  const hinted = await invoke(hintHandler, {
    method: 'POST',
    headers: { cookie },
    preParsedBody: { expectedTurn: 1, expectedHints: 0 }
  });
  assert.equal(hinted.status, 200);
  assert.equal(hinted.json().hints, 1);

  cookie = cookieHeader(hinted.headers['set-cookie']);
  const fetched = await invoke(runHandler, { method: 'GET', headers: { cookie } });
  assert.equal(fetched.status, 200);
  assert.equal(fetched.json().turns, 1);
  assert.equal(fetched.json().hints, 1);
});

test('Vercel adapter rejects tampered cookies and handles chunked large traces', async () => {
  const runHandler = createVercelHandler('run');
  const turnHandler = createVercelHandler('turn', { evaluate: wrong });

  const created = await invoke(runHandler, { method: 'POST', body: {} });
  let cookie = cookieHeader(created.headers['set-cookie']);

  const tampered = cookie.replace(/=([^;]+)/, (_, v) => `=${v.slice(0, -2)}AA`);
  const rejected = await invoke(runHandler, { method: 'GET', headers: { cookie: tampered } });
  assert.equal(rejected.status, 404);

  // Random incompressible text forces multi-chunk encrypted cookies
  const randomTrace = Array.from({ length: 4500 }, (_, i) => String.fromCharCode(65 + ((i * 37 + i * i) % 26))).join('');
  const largeTurn = await invoke(turnHandler, {
    method: 'POST',
    headers: { cookie },
    preParsedBody: { message: randomTrace, expectedTurn: 0 }
  });
  assert.equal(largeTurn.status, 200);
  assert.ok(largeTurn.headers['set-cookie'].some(c => c.startsWith('quest_session_n=')));

  cookie = cookieHeader(largeTurn.headers['set-cookie']);
  const restored = await invoke(runHandler, { method: 'GET', headers: { cookie } });
  assert.equal(restored.status, 200);
  assert.equal(restored.json().turns, 1);
});

test('Vercel adapter enforces origin, method, health, and JSON checks', async () => {
  const healthHandler = createVercelHandler('health', { healthCheck: async () => ({ ready: true, status: 'ready', model: 'gemini-3.8-flash' }) });
  const runHandler = createVercelHandler('run');

  const h = await invoke(healthHandler, { method: 'GET' });
  assert.equal(h.status, 200);
  assert.equal(h.json().ready, true);

  assert.equal((await invoke(healthHandler, { method: 'POST', body: {} })).status, 405);
  assert.equal((await invoke(runHandler, { method: 'POST', body: {}, headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await invoke(runHandler, { method: 'POST', body: '{bad' })).status, 400);
});
