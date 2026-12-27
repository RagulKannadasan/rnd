const Razorpay = require('razorpay');

function getRazorpayConfig() {
  const mode = (process.env.RAZORPAY_MODE || 'test').toLowerCase() === 'live' ? 'live' : 'test';
  const keyId = mode === 'live'
    ? process.env.RAZORPAY_KEY_ID_LIVE || process.env.RAZORPAY_KEY_ID
    : process.env.RAZORPAY_KEY_ID_TEST || process.env.RAZORPAY_KEY_ID;
  const keySecret = mode === 'live'
    ? process.env.RAZORPAY_KEY_SECRET_LIVE || process.env.RAZORPAY_KEY_SECRET
    : process.env.RAZORPAY_KEY_SECRET_TEST || process.env.RAZORPAY_KEY_SECRET;

  return { mode, keyId, keySecret };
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
