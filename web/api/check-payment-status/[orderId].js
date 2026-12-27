const { getRazorpay } = require('../_lib/razorpay');
const { handleOptions, requireMethod } = require('../_lib/http');
const { verifyAuth } = require('../_lib/auth');

const QR_ID_RE = /^qr_[A-Za-z0-9]+$/;

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (!requireMethod(req, res, 'GET')) return;

  const user = await verifyAuth(req, res);
  if (!user) return;

  const { orderId } = req.query || {};
  if (!orderId || !QR_ID_RE.test(orderId)) {
    return res.status(400).json({ error: 'Invalid QR order ID format' });
  }

  const { razorpay } = getRazorpay();
  if (!razorpay) {
    return res.status(500).json({ error: 'Payment service not available' });
  }

  try {
    const qrCode = await razorpay.qrCode.fetch(orderId);
    const ownerId = qrCode && qrCode.notes && qrCode.notes.userId;

    if (user.admin !== true && ownerId !== user.uid) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    if (qrCode && Number(qrCode.payments_count_received) > 0) {
      const payments = await razorpay.qrCode.fetchAllPayments(orderId);
      const items = (payments && payments.items) || [];
      const capturedPayment = items.find((p) => p.status === 'captured' || p.status === 'authorized');
      const selected = capturedPayment || items[0];

      if (selected) {
        return res.status(200).json({
          status: selected.status,
          paymentId: selected.id,
          orderId: selected.order_id || null,
        });
      }
    }

    return res.status(200).json({ status: 'pending' });
  } catch (error) {
    console.error('Error checking payment status:', error.message);

    if (error.statusCode === 404) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (error.statusCode === 401) {
      return res.status(401).json({ error: 'Authentication failed' });
    }
    return res.status(500).json({ error: 'Failed to check payment status' });
  }
};
