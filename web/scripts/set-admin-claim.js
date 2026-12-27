// Zero-dependency script to grant Firebase custom claim `admin: true` to a user.
// Usage:
//   FIREBASE_SERVICE_ACCOUNT='{"project_id":...}' node scripts/set-admin-claim.js <user-email-or-uid>
//
// Requires `FIREBASE_SERVICE_ACCOUNT` env var (JSON string of your Firebase service account).

const crypto = require('crypto');

const target = process.argv[2];
if (!target) {
  console.error('Usage: node scripts/set-admin-claim.js <email-or-uid>');
  process.exit(1);
}

const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!rawSa) {
  console.error('Missing FIREBASE_SERVICE_ACCOUNT environment variable.');
  process.exit(1);
}

const sa = JSON.parse(rawSa);

function b64url(input) {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function getAccessToken() {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/identitytoolkit',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${payload}`);
  const sig = b64url(signer.sign(sa.private_key.replace(/\\n/g, '\n')));

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${payload}.${sig}`,
    }),
  });
  if (!res.ok) throw new Error(`OAuth failed: ${res.status} ${await res.text()}`);
  return (await res.json()).access_token;
}

async function run() {
  const token = await getAccessToken();
  const base = `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}`;
  const lookupBody = target.includes('@') ? { email: [target] } : { localId: [target] };

  const lookupRes = await fetch(`${base}/accounts:lookup`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(lookupBody),
  });
  const lookupData = await lookupRes.json();
  const user = lookupData.users && lookupData.users[0];
  if (!user) {
    console.error('User not found:', target);
    process.exit(1);
  }

  let existingClaims = {};
  if (user.customAttributes) {
    try { existingClaims = JSON.parse(user.customAttributes); } catch {}
  }

  const updateRes = await fetch(`${base}/accounts:update`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      localId: user.localId,
      customAttributes: JSON.stringify({ ...existingClaims, admin: true }),
    }),
  });
  if (!updateRes.ok) {
    throw new Error(`Update failed: ${updateRes.status} ${await updateRes.text()}`);
  }
  console.log(`Granted admin: true custom claim to ${user.email || user.localId} (uid: ${user.localId}).`);
  console.log('The user must sign out and sign back in for the new claim to appear in their ID token.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
