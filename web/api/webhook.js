const crypto = require('crypto');
const { addDocument, isConfigured } = require('./_lib/firestore');
const { requireMethod, readRawBody, safeCompareHex } = require('./_lib/http');

async function handler(req, res) {
  if (!requireMethod(req, res, 'POST')) return;

  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return res.status(500).json({
      error: 'Webhook secret not configured',
      message: 'Set RAZORPAY_WEBHOOK_SECRET in Vercel Environment Variables.',
    });
  }

  try {
    const rawBody = await readRawBody(req);
    const signature = req.headers['x-razorpay-signature'];

    const expectedSignature = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBody)
      .digest('hex');

    if (!safeCompareHex(expectedSignature, signature)) {
      return res.status(400).send('Webhook signature verification failed');
    }

    const event = JSON.parse(rawBody.toString('utf8'));

    if (event.event === 'payment.captured') {
      const payment = event.payload && event.payload.payment && event.payload.payment.entity;
      const notes = (payment && payment.notes) || {};

      if (notes.userId && notes.eventName && isConfigured()) {
        const now = new Date();
        await addDocument('bookings', {
          userId: String(notes.userId),
          eventName: String(notes.eventName),
          eventId: notes.eventId ? String(notes.eventId) : '',
          eventDate: now,
          status: 'confirmed',
          amount: Number(payment.amount || 0) / 100,
          paymentId: String(payment.id || ''),
          mode: 'razorpay',
          bookingDate: now,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    return res.status(200).send('OK');
  } catch (error) {
    console.error('Error processing webhook:', error);
    return res.status(500).send('Error processing webhook');
  }
}

module.exports = handler;
module.exports.config = {
  api: {
    bodyParser: false,
  },
};
