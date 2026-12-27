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

    const item = await resolveCatalogItem(eventId, eventName);
    if (!item || item.isFreeTrial || item.amountPaise <= 0) {
      return res.status(400).json({
        error: 'Invalid paid item',
        message: 'Could not find a valid paid plan or event for QR checkout.',
      });
    }

    // Matches Razorpay qrCode.create SDK contract (no unsupported customer_* fields)
    const qrCode = await razorpay.qrCode.create({
      type: 'upi_qr',
      usage: 'single_use',
      name: 'Run and Develop',
      description: `Payment for ${item.eventName}`,
      fixed_amount: true,
      payment_amount: item.amountPaise,
      close_by: Math.floor(Date.now() / 1000) + 600,
      notes: {
        eventId: item.eventId,
        userId: user.uid,
        eventName: item.eventName,
        mode: config.mode,
      },
    });

    return res.status(200).json({
      id: qrCode.id,
      imageUrl: qrCode.image_url,
      amount: qrCode.payment_amount || item.amountPaise,
      currency: item.currency,
      status: qrCode.status,
      eventId: item.eventId,
      eventName: item.eventName,
    });
  } catch (error) {
    console.error('Error creating Razorpay QR code:', error.message);

    if (error.statusCode === 401) {
      return res.status(401).json({ error: 'Authentication failed', message: 'Invalid Razorpay credentials.' });
    }
    if (error.statusCode === 400) {
      return res.status(400).json({ error: 'Bad request', message: error.message });
    }
    return res.status(500).json({ error: 'Failed to create QR code' });
  }
};
