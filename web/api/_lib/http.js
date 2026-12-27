const crypto = require('crypto');

const ALLOWED_METHODS = 'GET,POST,OPTIONS';
const MAX_BODY_BYTES = 1024 * 1024; // 1 MB

function getAllowedOrigins() {
  const raw = process.env.ALLOWED_ORIGIN || '';
  return raw
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function setCors(req, res) {
  const origin = req && req.headers ? req.headers.origin : null;
  const host = req && req.headers ? req.headers.host : null;
  const allowed = getAllowedOrigins();

  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', ALLOWED_METHODS);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-razorpay-signature');

  if (!origin) return;

  // Always allow same-origin requests
  const sameOriginHttp = host && origin === `http://${host}`;
  const sameOriginHttps = host && origin === `https://${host}`;
  if (sameOriginHttp || sameOriginHttps || allowed.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  } else if (process.env.NODE_ENV !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
}

function handleOptions(req, res) {
  setCors(req, res);
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

function requireMethod(req, res, method) {
  if (req.method !== method) {
    res.setHeader('Allow', method);
    res.status(405).json({ error: 'Method not allowed', message: `Use ${method}` });
    return false;
  }
  return true;
}

async function readRawBody(req, options = {}) {
  const { maxBytes = MAX_BODY_BYTES, strictRaw = false } = options;

  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > maxBytes) {
      const err = new Error('Payload too large');
      err.statusCode = 413;
      throw err;
    }
    return req.body;
  }

  if (typeof req.body === 'string') {
    const buf = Buffer.from(req.body, 'utf8');
    if (buf.length > maxBytes) {
      const err = new Error('Payload too large');
      err.statusCode = 413;
      throw err;
    }
    return buf;
  }

  if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
    if (strictRaw) {
      const err = new Error('Raw request body unavailable for signature verification');
      err.statusCode = 400;
      throw err;
    }
    return Buffer.from(JSON.stringify(req.body), 'utf8');
  }

  if (req.readableEnded) {
    return Buffer.alloc(0);
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        const err = new Error('Payload too large');
        err.statusCode = 413;
        req.destroy();
        reject(err);
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function parseJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  const raw = await readRawBody(req);
  if (!raw.length) {
    return {};
  }
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch {
    const err = new Error('Invalid JSON payload');
    err.statusCode = 400;
    throw err;
  }
}

function safeCompareHex(expectedHex, providedHex) {
  if (typeof expectedHex !== 'string' || typeof providedHex !== 'string') {
    return false;
  }
  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(providedHex, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function sanitizeText(value, maxLength = 200) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLength);
}

module.exports = {
  setCors,
  handleOptions,
  requireMethod,
  readRawBody,
  parseJsonBody,
  safeCompareHex,
  sanitizeText,
};
