const crypto = require('crypto');

let cachedToken = null;
let tokenExpiresAt = 0;

function getServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
      return null;
    }
    return parsed;
  } catch (error) {
    console.error('Invalid FIREBASE_SERVICE_ACCOUNT JSON:', error.message);
    return null;
  }
}

function isConfigured() {
  return !!getServiceAccount();
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getAccessToken(serviceAccount) {
  const nowMs = Date.now();
  if (cachedToken && nowMs < tokenExpiresAt) {
    return cachedToken;
  }

  const now = Math.floor(nowMs / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now,
  }));

  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  const privateKey = serviceAccount.private_key.replace(/\\n/g, '\n');
  const signature = base64UrlEncode(signer.sign(privateKey));
  const assertion = `${signingInput}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Google OAuth token exchange failed (${tokenRes.status}): ${errText}`);
  }

  const tokenData = await tokenRes.json();
  cachedToken = tokenData.access_token;
  const expiresInMs = (Number(tokenData.expires_in) || 3600) * 1000;
  tokenExpiresAt = nowMs + Math.max(60000, expiresInMs - 120000);
  return cachedToken;
}

function toFirestoreValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { nullValue: null };
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (typeof value === 'string') return { stringValue: value };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(toFirestoreValue) } };
  }
  if (typeof value === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

function fromFirestoreValue(val) {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return val.stringValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    return ((val.arrayValue && val.arrayValue.values) || []).map(fromFirestoreValue);
  }
  if ('mapValue' in val) {
    const out = {};
    const fields = (val.mapValue && val.mapValue.fields) || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function docToObject(doc) {
  const out = { id: doc.name ? doc.name.split('/').pop() : null };
  const fields = doc.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

function encodeFields(data) {
  const fields = {};
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) {
      fields[key] = toFirestoreValue(value);
    }
  }
  return fields;
}

function baseUrl(serviceAccount) {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(serviceAccount.project_id)}/databases/(default)/documents`;
}

async function addDocument(collectionName, data) {
  const serviceAccount = getServiceAccount();
  if (!serviceAccount) return null;

  const accessToken = await getAccessToken(serviceAccount);
  const url = `${baseUrl(serviceAccount)}/${encodeURIComponent(collectionName)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: encodeFields(data) }),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore REST write failed (${res.status}): ${errText}`);
  }

  const doc = await res.json();
  return { id: doc.name ? doc.name.split('/').pop() : null, name: doc.name };
}

async function setDocument(collectionName, docId, data, { merge = false } = {}) {
  const serviceAccount = getServiceAccount();
  if (!serviceAccount) return null;

  const accessToken = await getAccessToken(serviceAccount);
  const params = new URLSearchParams();
  if (merge) {
    for (const key of Object.keys(data)) {
      if (data[key] !== undefined) {
        params.append('updateMask.fieldPaths', key);
      }
    }
  }

  const qs = params.toString();
  const url = `${baseUrl(serviceAccount)}/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}${qs ? `?${qs}` : ''}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: encodeFields(data) }),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore REST set failed (${res.status}): ${errText}`);
  }

  const doc = await res.json();
  return { id: docId, name: doc.name };
}

async function getDocument(collectionName, docId) {
  const serviceAccount = getServiceAccount();
  if (!serviceAccount) return null;

  const accessToken = await getAccessToken(serviceAccount);
  const url = `${baseUrl(serviceAccount)}/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10000),
  });

  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore REST read failed (${res.status}): ${errText}`);
  }

  return docToObject(await res.json());
}

async function listCollection(collectionName, pageSize = 500) {
  const serviceAccount = getServiceAccount();
  if (!serviceAccount) return [];

  const accessToken = await getAccessToken(serviceAccount);
  const docs = [];
  let pageToken = '';

  do {
    const params = new URLSearchParams({ pageSize: String(Math.min(pageSize, 1000)) });
    if (pageToken) params.set('pageToken', pageToken);
    const url = `${baseUrl(serviceAccount)}/${encodeURIComponent(collectionName)}?${params.toString()}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Firestore REST list failed (${res.status}): ${errText}`);
    }

    const data = await res.json();
    for (const doc of data.documents || []) {
      docs.push(docToObject(doc));
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken && docs.length < 2000);

  return docs;
}

async function queryByField(collectionName, fieldPath, value, op = 'EQUAL') {
  const serviceAccount = getServiceAccount();
  if (!serviceAccount) return [];

  const accessToken = await getAccessToken(serviceAccount);
  const url = `${baseUrl(serviceAccount)}:runQuery`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collectionName }],
        where: {
          fieldFilter: {
            field: { fieldPath },
            op,
            value: toFirestoreValue(value),
          },
        },
      },
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore REST query failed (${res.status}): ${errText}`);
  }

  const rows = await res.json();
  return rows.filter((row) => row.document).map((row) => docToObject(row.document));
}

module.exports = {
  isConfigured,
  addDocument,
  setDocument,
  getDocument,
  listCollection,
  queryByField,
  toFirestoreValue,
  fromFirestoreValue,
};
