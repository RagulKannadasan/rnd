const { getRazorpayConfig } = require('./_lib/razorpay');
const { isConfigured: isFirestoreAdminConfigured } = require('./_lib/firestore');
const { handleOptions, requireMethod } = require('./_lib/http');
const { verifyIdToken } = require('./_lib/auth');

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (!requireMethod(req, res, 'GET')) return;

  const base = {
    status: 'OK',
    timestamp: new Date().toISOString(),
  };

  // Expose config diagnostics only to authenticated admins
  const authHeader = (req.headers && (req.headers.authorization || req.headers.Authorization)) || '';
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    try {
      const user = await verifyIdToken(authHeader.slice(7).trim());
      if (user && user.admin === true) {
        const { mode, keyId, keySecret } = getRazorpayConfig();
        return res.status(200).json({
          ...base,
          mode,
          keyIdSet: !!keyId,
          razorpayInitialized: !!(keyId && keySecret),
          deepseekConfigured: !!process.env.DEEPSEEK_API_KEY,
          firestoreAdminConfigured: isFirestoreAdminConfigured(),
        });
      }
    } catch {
      // Fall through to minimal public health response
    }
  }

  return res.status(200).json(base);
};
