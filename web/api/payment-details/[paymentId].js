const { getRazorpay } = require('../_lib/razorpay');
const { handleOptions, requireMethod } = require('../_lib/http');

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (!requireMethod(req, res, 'GET')) return;

  const { paymentId } = req.query || {};
  if (!paymentId) {
    return res.status(400).json({ error: 'Missing paymentId parameter' });
  }

  const { razorpay } = getRazorpay();
  if (!razorpay) {
    return res.status(500).json({
      error: 'Payment service not available',
      message: 'Razorpay service is not properly configured on the server.',
    });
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
    console.error('Error fetching payment details:', error);

    if (error.statusCode === 404) {
      return res.status(404).json({
        error: 'Payment not found',
        message: 'The specified payment could not be found.',
        statusCode: 404,
      });
    }
    if (error.statusCode === 401) {
      return res.status(401).json({
        error: 'Authentication failed',
        message: 'Invalid Razorpay credentials.',
        statusCode: 401,
      });
    }
    return res.status(500).json({
      error: 'Failed to fetch payment details',
      message: error.message || 'An unexpected error occurred while fetching payment details.',
    });
  }
};
