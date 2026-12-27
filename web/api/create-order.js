const crypto = require('crypto');
const { getRazorpay } = require('./_lib/razorpay');
const { handleOptions, requireMethod, parseJsonBody, sanitizeText } = require('./_lib/http');
const { verifyAuth } = require('./_lib/auth');
const { resolveCatalogItem } = require('./_lib/catalog');

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (!requireMethod(req, res, 'POST')) return;

  const user = await verifyAuth(req, res);
  if (!user) return;

  const { razorpay, config } = getRazorpay();
  if (!razorpay) {
    return res.status(500).json({
      error: 'Payment service not available',
      message: 'Razorpay service is not properly configured on the server.',
    });
  }

  try {
    const body = await parseJsonBody(req);
    const eventId = sanitizeText(body.eventId, 120);
    const eventName = sanitizeText(body.eventName, 120);

    if (!eventId && !eventName) {
      return res.status(400).json({
        error: 'Missing required fields',
        message: 'eventId or eventName is required',
      });
    }

    // Authoritative server-side price lookup (never trust client-supplied amount/userId)
    const item = await resolveCatalogItem(eventId, eventName);
    if (!item) {
      return res.status(404).json({
        error: 'Item not found',
        message: 'Could not find a valid paid plan or event for checkout.',
      });
    }
    if (item.isFreeTrial || item.amountPaise <= 0) {
      return res.status(400).json({
        error: 'Invalid paid item',
        message: 'Free trial bookings must use /api/bookings/free-trial.',
      });
    }

    const receipt = `rcpt_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const order = await razorpay.orders.create({
      amount: item.amountPaise,
      currency: item.currency,
      receipt,
      notes: {
        eventId: item.eventId,
        userId: user.uid,
        eventName: item.eventName,
        mode: config.mode,
      },
    });

    return res.status(200).json({
      id: order.id,
      currency: order.currency,
      amount: order.amount,
      eventId: item.eventId,
      eventName: item.eventName,
    });
  } catch (error) {
    console.error('Error creating Razorpay order:', error.message);

    if (error.statusCode === 401) {
      return res.status(401).json({ error: 'Authentication failed', message: 'Invalid Razorpay credentials.' });
    }
    if (error.statusCode === 400) {
      return res.status(400).json({ error: 'Bad request', message: error.message });
    }
    return res.status(500).json({ error: 'Failed to create order' });
  }
};
