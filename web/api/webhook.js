const crypto = require('crypto');
const { isConfigured, getDocument, setDocument } = require('./_lib/firestore');
const { requireMethod, readRawBody, safeCompareHex } = require('./_lib/http');
const { resolveCatalogItem } = require('./_lib/catalog');

async function handler(req, res) {
  if (!requireMethod(req, res, 'POST')) return;

  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return res.status(500).json({ error: 'Webhook secret not configured' });
  }

  let rawBody;
  try {
    rawBody = await readRawBody(req, { strictRaw: true });
  } catch (error) {
    return res.status(error.statusCode || 400).send(error.message);
  }

  const signature = req.headers['x-razorpay-signature'];
  const expectedSignature = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');

  if (!safeCompareHex(expectedSignature, signature)) {
    return res.status(400).send('Webhook signature verification failed');
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return res.status(400).send('Malformed webhook JSON payload');
  }

  try {
    if (event.event === 'payment.captured') {
      const payment = event.payload && event.payload.payment && event.payload.payment.entity;
      if (!payment || !payment.id) {
        return res.status(200).send('OK');
      }

      if (!isConfigured()) {
        console.error('FIREBASE_SERVICE_ACCOUNT missing; cannot persist captured payment webhook:', payment.id);
        return res.status(500).send('Database not configured');
      }

      // Idempotent check keyed by payment.id
      const existing = await getDocument('bookings', payment.id);
      if (existing) {
        return res.status(200).send('OK');
      }

      const notes = payment.notes || {};
      if (!notes.userId || (!notes.eventId && !notes.eventName)) {
        return res.status(200).send('OK');
      }

      const [userDoc, item] = await Promise.all([
        getDocument('users', String(notes.userId)),
        resolveCatalogItem(notes.eventId, notes.eventName),
      ]);

      // Reject mismatched amount against catalog if known
      const paidPaise = Number(payment.amount);
      if (item && item.amountPaise > 0 && paidPaise !== item.amountPaise) {
        console.error('Webhook amount mismatch:', { paymentId: payment.id, paidPaise, expected: item.amountPaise });
        return res.status(200).send('OK');
      }

      const now = new Date();
      const eventDate = item && item.eventDate ? new Date(item.eventDate) : now;
      const planExpiresAt = item && item.durationDays
        ? new Date(now.getTime() + item.durationDays * 24 * 60 * 60 * 1000)
        : null;

      await setDocument('bookings', payment.id, {
        userId: String(notes.userId),
        eventId: (item && item.eventId) || String(notes.eventId || 'unknown'),
        eventName: (item && item.eventName) || String(notes.eventName || 'Event'),
        eventDate: Number.isNaN(eventDate.getTime()) ? now : eventDate,
        eventTime: (item && item.eventTime) || '07:00 AM',
        eventLocation: (item && item.eventLocation) || 'C3 Cafe, City Park',
        userName: (userDoc && (userDoc.displayName || userDoc.fullName)) || 'Runner',
        userEmail: (userDoc && userDoc.email) || payment.email || '',
        phoneNumber: (userDoc && (userDoc.phoneNumber || userDoc.phone)) || payment.contact || '',
        bookingDate: now,
        createdAt: now,
        updatedAt: now,
        planExpiresAt,
        status: 'confirmed',
        isFreeTrial: false,
        amount: paidPaise / 100,
        currency: payment.currency || 'INR',
        mode: 'razorpay',
        paymentMethod: payment.method || 'razorpay',
        paymentId: payment.id,
        razorpayPaymentId: payment.id,
        razorpayOrderId: payment.order_id || null,
        statsProcessed: false,
      });
    }

    return res.status(200).send('OK');
  } catch (error) {
    console.error('Error processing webhook:', error.message);
    return res.status(500).send('Error processing webhook');
  }
}

module.exports = handler;
module.exports.config = {
  api: {
    bodyParser: false,
  },
};
