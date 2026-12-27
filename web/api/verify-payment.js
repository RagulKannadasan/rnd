const crypto = require('crypto');
const { getRazorpay } = require('./_lib/razorpay');
const { handleOptions, requireMethod, parseJsonBody, safeCompareHex } = require('./_lib/http');
const { verifyAuth } = require('./_lib/auth');
const { isConfigured, getDocument, setDocument } = require('./_lib/firestore');
const { resolveCatalogItem } = require('./_lib/catalog');

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (!requireMethod(req, res, 'POST')) return;

  const user = await verifyAuth(req, res);
  if (!user) return;

  const { razorpay, config } = getRazorpay();
  if (!razorpay || !config.keySecret) {
    return res.status(500).json({
      success: false,
      error: 'Payment service not available',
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
      .createHmac('sha256', config.keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (!safeCompareHex(expectedSignature, razorpay_signature)) {
      return res.status(400).json({ success: false, message: 'Invalid signature' });
    }

    // Verify authoritative payment state directly with Razorpay
    const [order, payment] = await Promise.all([
      razorpay.orders.fetch(razorpay_order_id),
      razorpay.payments.fetch(razorpay_payment_id),
    ]);

    if (!payment || payment.order_id !== razorpay_order_id) {
      return res.status(400).json({ success: false, message: 'Payment does not match order' });
    }
    if (!['captured', 'authorized'].includes(payment.status)) {
      return res.status(400).json({ success: false, message: `Payment status is ${payment.status}` });
    }

    const orderNotes = (order && order.notes) || {};
    if (orderNotes.userId && orderNotes.userId !== user.uid) {
      return res.status(403).json({ success: false, message: 'Order does not belong to this user' });
    }

    if (payment.amount !== order.amount || payment.currency !== order.currency) {
      return res.status(400).json({ success: false, message: 'Payment amount or currency mismatch' });
    }

    let booking = null;
    if (isConfigured()) {
      // Idempotent booking keyed by razorpay_payment_id prevents duplicates with webhook retries
      const existing = await getDocument('bookings', razorpay_payment_id);
      if (existing) {
        booking = existing;
      } else {
        const userDoc = (await getDocument('users', user.uid)) || {};
        const item = await resolveCatalogItem(orderNotes.eventId, orderNotes.eventName);
        const now = new Date();
        const eventDate = item && item.eventDate ? new Date(item.eventDate) : now;
        const planExpiresAt = item && item.durationDays
          ? new Date(now.getTime() + item.durationDays * 24 * 60 * 60 * 1000)
          : null;

        const bookingData = {
          userId: user.uid,
          eventId: (item && item.eventId) || orderNotes.eventId || 'unknown',
          eventName: (item && item.eventName) || orderNotes.eventName || 'Event',
          eventDate: Number.isNaN(eventDate.getTime()) ? now : eventDate,
          eventTime: (item && item.eventTime) || '07:00 AM',
          eventLocation: (item && item.eventLocation) || 'C3 Cafe, City Park',
          userName: user.name || userDoc.displayName || userDoc.fullName || 'Runner',
          userEmail: user.email || userDoc.email || '',
          phoneNumber: user.phone_number || userDoc.phoneNumber || userDoc.phone || '',
          bookingDate: now,
          createdAt: now,
          updatedAt: now,
          planExpiresAt,
          status: 'confirmed',
          isFreeTrial: false,
          amount: Number(payment.amount) / 100,
          currency: payment.currency || 'INR',
          mode: 'razorpay',
          paymentMethod: payment.method || 'razorpay',
          paymentId: razorpay_payment_id,
          razorpayPaymentId: razorpay_payment_id,
          razorpayOrderId: razorpay_order_id,
          statsProcessed: false,
        };

        await setDocument('bookings', razorpay_payment_id, bookingData);
        booking = { id: razorpay_payment_id, ...bookingData };
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Payment verified successfully',
      booking,
    });
  } catch (error) {
    const status = error.statusCode || 500;
    console.error('Error verifying payment:', error.message);
    return res.status(status).json({
      success: false,
      error: status === 400 ? error.message : 'Failed to verify payment',
    });
  }
};
