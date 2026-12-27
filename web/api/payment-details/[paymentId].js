const { getRazorpay } = require('../_lib/razorpay');
const { handleOptions, requireMethod } = require('../_lib/http');
const { requireAdmin } = require('../_lib/auth');

const PAYMENT_ID_RE = /^pay_[A-Za-z0-9]+$/;

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (!requireMethod(req, res, 'GET')) return;

  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const { paymentId } = req.query || {};
  if (!paymentId || !PAYMENT_ID_RE.test(paymentId)) {
    return res.status(400).json({ error: 'Invalid payment ID format' });
  }

  const { razorpay } = getRazorpay();
  if (!razorpay) {
    return res.status(500).json({ error: 'Payment service not available' });
  }

  try {
    const payment = await razorpay.payments.fetch(paymentId);

    return res.status(200).json({
      paymentMethodDetails: {
        method: payment.method || 'unknown',
        issuer: payment.issuer || null,
        card: payment.card
          ? {
              network: payment.card.network || null,
              type: payment.card.type || null,
              issuer: payment.card.issuer || null,
            }
          : null,
        bank: payment.bank || null,
        wallet: payment.wallet || null,
        vpa: payment.vpa || null,
      },
      amount: payment.amount,
      currency: payment.currency,
      status: payment.status,
    });
  } catch (error) {
    console.error('Error fetching payment details:', error.message);

    if (error.statusCode === 404) {
      return res.status(404).json({ error: 'Payment not found' });
    }
    if (error.statusCode === 401) {
      return res.status(401).json({ error: 'Authentication failed' });
    }
    return res.status(500).json({ error: 'Failed to fetch payment details' });
  }
};
