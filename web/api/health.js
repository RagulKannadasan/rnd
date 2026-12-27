const { getRazorpayConfig } = require('./_lib/razorpay');
const { isConfigured: isFirestoreAdminConfigured } = require('./_lib/firestore');
const { handleOptions, requireMethod } = require('./_lib/http');

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (!requireMethod(req, res, 'GET')) return;

  const { mode, keyId, keySecret } = getRazorpayConfig();

  res.status(200).json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    mode,
    keyIdSet: !!keyId,
    razorpayInitialized: !!(keyId && keySecret),
    deepseekConfigured: !!process.env.DEEPSEEK_API_KEY,
    firestoreAdminConfigured: isFirestoreAdminConfigured(),
  });
};
