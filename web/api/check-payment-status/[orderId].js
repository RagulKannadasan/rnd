const { getRazorpay } = require('../_lib/razorpay');
const { handleOptions, requireMethod } = require('../_lib/http');

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (!requireMethod(req, res, 'GET')) return;

  const { orderId } = req.query || {};
  if (!orderId) {
    return res.status(400).json({ error: 'Missing orderId parameter' });
  }

  const { razorpay } = getRazorpay();
  if (!razorpay) {
    return res.status(500).json({
      error: 'Payment service not available',
      message: 'Razorpay service is not properly configured on the server.',
    });
  }

  try {
    const qrCode = await razorpay.qrCode.fetch(orderId);

    if (qrCode && qrCode.payments && qrCode.payments.count > 0) {
      const payments = await razorpay.qrCode.fetchAllPayments(orderId);
      if (payments && payments.items && payments.items.length > 0) {
        const latestPayment = payments.items[0];
        return res.status(200).json({
          status: latestPayment.status,
          paymentId: latestPayment.id,
          orderId: latestPayment.order_id,
        });
      }
    }

    return res.status(200).json({ status: 'pending' });
  } catch (error) {
    console.error('Error checking payment status:', error);

    if (error.statusCode === 404) {
      return res.status(404).json({
        error: 'Order not found',
        message: 'The specified order could not be found.',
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
      error: 'Failed to check payment status',
      message: error.message || 'An unexpected error occurred while checking payment status.',
    });
  }
};
