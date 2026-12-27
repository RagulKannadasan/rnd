const crypto = require('crypto');

const CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let cachedCerts = null;
let certsExpiresAt = 0;

function getProjectId() {
  if (process.env.FIREBASE_PROJECT_ID) return process.env.FIREBASE_PROJECT_ID;
  if (process.env.REACT_APP_FIREBASE_PROJECT_ID) return process.env.REACT_APP_FIREBASE_PROJECT_ID;
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    try {
      const parsed = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
      if (parsed.project_id) return parsed.project_id;
    } catch {
      // ignore invalid JSON here; firestore helper logs it
    }
  }
  return null;
}

function base64UrlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(str.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64');
}

async function getGoogleCerts() {
  const now = Date.now();
  if (cachedCerts && now < certsExpiresAt) {
    return cachedCerts;
  }

  const res = await fetch(CERTS_URL, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public keys (${res.status})`);
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeMs = maxAgeMatch ? parseInt(maxAgeMatch[1], 10) * 1000 : 3600 * 1000;

  cachedCerts = await res.json();
  certsExpiresAt = now + Math.max(60000, maxAgeMs - 60000);
  return cachedCerts;
}

async function verifyIdToken(token) {
  if (!token || typeof token !== 'string') {
    throw new Error('Missing token');
  }

  const projectId = getProjectId();
  if (!projectId) {
    throw new Error('Firebase project ID is not configured on the server');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed token');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8'));
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm');
  }

  const certs = await getGoogleCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Unknown signing key');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signatureValid = verifier.verify(cert, base64UrlDecode(signatureB64));
  if (!signatureValid) {
    throw new Error('Invalid token signature');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) {
    throw new Error('Invalid token audience');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Invalid token issuer');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Invalid token subject');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Token expired');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Token issued in the future');
  }

  return {
    ...payload,
    uid: payload.sub,
  };
}

function getBearerToken(req) {
  const authHeader = (req.headers && (req.headers.authorization || req.headers.Authorization)) || '';
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  return authHeader.slice(7).trim() || null;
}

async function verifyAuth(req, res) {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Unauthorized', message: 'Authentication required' });
    return null;
  }

  try {
    return await verifyIdToken(token);
  } catch (error) {
    console.error('Auth verification failed:', error.message);
    res.status(401).json({ error: 'Unauthorized', message: 'Invalid or expired authentication token' });
    return null;
  }
}

async function requireAdmin(req, res) {
  const user = await verifyAuth(req, res);
  if (!user) return null;

  if (user.admin !== true) {
    res.status(403).json({ error: 'Forbidden', message: 'Admin privileges required' });
    return null;
  }

  return user;
}

module.exports = {
  getProjectId,
  verifyIdToken,
  verifyAuth,
  requireAdmin,
};
