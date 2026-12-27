const Razorpay = require('razorpay');

function getRazorpayConfig() {
  const mode = (process.env.RAZORPAY_MODE || 'test').toLowerCase() === 'live' ? 'live' : 'test';
  const keyId = mode === 'live'
    ? process.env.RAZORPAY_KEY_ID_LIVE
    : process.env.RAZORPAY_KEY_ID_TEST;
  const keySecret = mode === 'live'
    ? process.env.RAZORPAY_KEY_SECRET_LIVE
    : process.env.RAZORPAY_KEY_SECRET_TEST;

  // Allow generic keys only if their prefix matches the active mode
  const fallbackId = process.env.RAZORPAY_KEY_ID;
  const fallbackSecret = process.env.RAZORPAY_KEY_SECRET;
  const expectedPrefix = mode === 'live' ? 'rzp_live_' : 'rzp_test_';

  const resolvedKeyId = keyId || (fallbackId && fallbackId.startsWith(expectedPrefix) ? fallbackId : null);
  const resolvedKeySecret = keyId ? keySecret : (resolvedKeyId ? fallbackSecret : null);

  return { mode, keyId: resolvedKeyId, keySecret: resolvedKeySecret };
}

function getRazorpay() {
  const config = getRazorpayConfig();
  if (!config.keyId || !config.keySecret) {
    return { razorpay: null, config };
  }

  return {
    razorpay: new Razorpay({
      key_id: config.keyId,
      key_secret: config.keySecret,
    }),
    config,
  };
}

module.exports = { getRazorpay, getRazorpayConfig };
