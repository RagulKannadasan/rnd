const crypto = require('crypto');
const { getRazorpayConfig } = require('./_lib/razorpay');
const { handleOptions, requireMethod, parseJsonBody, safeCompareHex } = require('./_lib/http');

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (!requireMethod(req, res, 'POST')) return;

  const { keySecret } = getRazorpayConfig();
  if (!keySecret) {
    return res.status(500).json({
      success: false,
      error: 'Payment service not available',
      message: 'Razorpay secret is not configured on the server.',
    });
  }

  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = await parseJsonBody(req);

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: 'Missing required payment verification fields',
      });
    }

    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (safeCompareHex(expectedSignature, razorpay_signature)) {
      return res.status(200).json({ success: true, message: 'Payment verified successfully' });
    }
    return res.status(400).json({ success: false, message: 'Invalid signature' });
  } catch (error) {
    console.error('Error verifying payment:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to verify payment',
      message: error.message,
    });
  }
};
