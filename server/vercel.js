import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { newRun, publicRun, submit, requestHint } from './engine.js';
import { health } from './provider.js';

const COOKIE_PREFIX = 'quest_session';
const SESSION_TTL_MS = 60 * 60 * 1000;
const CHUNK_SIZE = 3200;
const MAX_CHUNKS = 8;
const ALLOWED_FOCUS = ['midpoint', 'boundaries', 'indexing', 'inspection_count', 'sortedness', 'termination', 'linear_search', 'incomplete_trace'];

function sessionKey() {
  const secret = process.env.SESSION_SECRET || process.env.GEMINI_API_KEY?.trim() || 'quest-lab-unconfigured-fallback';
  return createHash('sha256').update(`quest-lab-cookie-v1:${secret}`).digest();
}

function parseCookies(header) {
  const out = new Map();
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    out.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim());
  }
  return out;
}

function encodeSession(state) {
  const payload = deflateRawSync(Buffer.from(JSON.stringify({ state, touched: Date.now() })));
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', sessionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

function decodeSession(cookieHeader) {
  const cookies = parseCookies(cookieHeader);
  const count = Number(cookies.get(`${COOKIE_PREFIX}_n`) || 0);
  let token = '';
  if (count > 0 && count <= MAX_CHUNKS) {
    for (let i = 0; i < count; i++) {
      const part = cookies.get(`${COOKIE_PREFIX}_${i}`);
      if (!part) return null;
      token += part;
    }
  } else {
    token = cookies.get(COOKIE_PREFIX) || '';
  }
  if (!token) return null;
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < 28) return null;
    const decipher = createDecipheriv('aes-256-gcm', sessionKey(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const decrypted = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
    const parsed = JSON.parse(inflateRawSync(decrypted).toString('utf8'));
    if (!parsed?.state || typeof parsed.touched !== 'number') return null;
    if (Date.now() - parsed.touched > SESSION_TTL_MS) return null;
    return parsed.state;
  } catch {
    return null;
  }
}

function buildCookieHeaders(state, secure) {
  const token = encodeSession(state);
  const attrs = `HttpOnly; SameSite=Strict; Path=/; Max-Age=3600${secure ? '; Secure' : ''}`;
  if (token.length <= CHUNK_SIZE) {
    return [`${COOKIE_PREFIX}=${token}; ${attrs}`, `${COOKIE_PREFIX}_n=0; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure ? '; Secure' : ''}`];
  }
  const chunks = Math.ceil(token.length / CHUNK_SIZE);
  if (chunks > MAX_CHUNKS) throw Object.assign(new Error('Session state exceeded storage limit.'), { status: 413 });
  const headers = [`${COOKIE_PREFIX}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure ? '; Secure' : ''}`, `${COOKIE_PREFIX}_n=${chunks}; ${attrs}`];
  for (let i = 0; i < chunks; i++) {
    headers.push(`${COOKIE_PREFIX}_${i}=${token.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE)}; ${attrs}`);
  }
  return headers;
}

async function readJsonBody(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) {
    throw Object.assign(new Error('Send JSON.'), { status: 415 });
  }
  let body;
  try {
    if (req.body !== undefined) {
      if (typeof req.body === 'string') {
        if (Buffer.byteLength(req.body) > 32_000) throw Object.assign(new Error('Request too large. Use at most 6,000 characters.'), { status: 413 });
        body = JSON.parse(req.body || '{}');
      } else {
        body = req.body;
      }
    } else {
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (Buffer.byteLength(raw) > 32_000) throw Object.assign(new Error('Request too large. Use at most 6,000 characters.'), { status: 413 });
      }
      body = JSON.parse(raw || '{}');
    }
  } catch (error) {
    if (error.status) throw error;
    throw Object.assign(new Error('Invalid JSON.'), { status: 400 });
  }
  if (!body || Array.isArray(body) || typeof body !== 'object') {
    throw Object.assign(new Error('Expected a JSON object.'), { status: 400 });
  }
  return body;
}

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
}

function sendJson(res, status, data, cookies = []) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  res.writeHead(status, headers);
  res.end(JSON.stringify(data));
}

function checkSameOrigin(req) {
  if (req.headers['sec-fetch-site'] === 'cross-site') return 'Cross-site request rejected.';
  if (req.headers.origin) {
    const requestHost = req.headers['x-forwarded-host'] || req.headers.host;
    try {
      if (new URL(req.headers.origin).host !== requestHost) return 'Origin mismatch.';
    } catch {
      return 'Origin mismatch.';
    }
  }
  return null;
}

export function createVercelHandler(routeName, { evaluate, hintWriter, healthCheck = health } = {}) {
  return async function handler(req, res) {
    setSecurityHeaders(res);
    const secure = Boolean(req.socket?.encrypted || req.headers['x-forwarded-proto'] === 'https');
    try {
      if (routeName === 'health') {
        if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed.' });
        return sendJson(res, 200, await healthCheck());
      }

      if (routeName === 'run' && req.method === 'GET') {
        const state = decodeSession(req.headers.cookie);
        return state
          ? sendJson(res, 200, { ...publicRun(state), pending: false })
          : sendJson(res, 404, { error: 'No active run. Start a fresh quest.' });
      }

      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });

      const originError = checkSameOrigin(req);
      if (originError) return sendJson(res, 403, { error: originError });

      const body = await readJsonBody(req);

      if (routeName === 'run') {
        if (body.hintMode !== undefined && !['automatic', 'on_request'].includes(body.hintMode)) {
          return sendJson(res, 400, { error: 'Invalid hint mode.' });
        }
        const state = newRun({
          hintMode: body.hintMode || 'on_request',
          focus: ALLOWED_FOCUS.includes(body.focus) ? body.focus : null
        });
        return sendJson(res, 201, publicRun(state), buildCookieHeaders(state, secure));
      }

      const state = decodeSession(req.headers.cookie);
      if (!state) return sendJson(res, 404, { error: 'Your run expired or the server restarted. Start a new run.' });

      if (routeName === 'hint') {
        if (body.expectedTurn !== state.turns || body.expectedHints !== state.hints) {
          return sendJson(res, 409, { error: 'This run changed. Refresh to continue.', run: publicRun(state) });
        }
        await requestHint(state, hintWriter);
        return sendJson(res, 200, publicRun(state), buildCookieHeaders(state, secure));
      }

      if (routeName === 'turn') {
        if (!['answer', 'solution'].includes(body.action || 'answer')) {
          return sendJson(res, 400, { error: 'Unknown action.' });
        }
        if (body.expectedTurn !== state.turns) {
          return sendJson(res, 409, { error: 'This run changed. Refresh to continue.', run: publicRun(state) });
        }
        await submit(state, body.message, body.action || 'answer', evaluate, body.choice);
        return sendJson(res, 200, publicRun(state), buildCookieHeaders(state, secure));
      }

      return sendJson(res, 404, { error: 'Not found.' });
    } catch (error) {
      return sendJson(res, error.status || 500, {
        error: error.status ? error.message : 'Something went wrong. Please retry or start a new run.'
      });
    }
  };
}
