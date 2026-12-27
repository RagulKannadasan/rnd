const { getRazorpay } = require('./_lib/razorpay');
const { handleOptions, requireMethod, parseJsonBody } = require('./_lib/http');

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (!requireMethod(req, res, 'POST')) return;

  const { razorpay, config } = getRazorpay();
  if (!razorpay) {
    return res.status(500).json({
      error: 'Payment service not available',
      message: 'Razorpay service is not properly configured on the server.',
    });
  }

  try {
    const {
      amount,
      currency,
      eventId,
      userId,
      eventName,
      customerName,
      customerEmail,
      customerPhone,
    } = await parseJsonBody(req);

    if (!amount || !currency || !eventId || !userId) {
      return res.status(400).json({
        error: 'Missing required fields',
        message: 'Missing required fields: amount, currency, eventId, userId',
      });
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({
        error: 'Invalid amount',
        message: 'Amount must be greater than zero',
      });
    }

    const qrCode = await razorpay.qrCode.create({
      type: 'upi_qr',
      name: 'Run and Develop',
      description: `Payment for ${eventName || 'Event'}`,
      fixed_amount: true,
      payment_amount: Math.round(numericAmount),
      customer_name: customerName || 'Customer',
      customer_email: customerEmail || '',
      customer_contact: customerPhone || '',
      notes: {
        eventId,
        userId,
        eventName: eventName || 'Event',
        mode: config.mode,
      },
    });

    return res.status(200).json({
      id: qrCode.id,
      qrCode: qrCode.qr_code,
      shortUrl: qrCode.short_url,
      amount: qrCode.amount,
      currency: qrCode.currency,
      status: qrCode.status,
    });
  } catch (error) {
    console.error('Error creating Razorpay QR code:', error);

    if (error.statusCode === 401) {
      return res.status(401).json({
        error: 'Authentication failed',
        message: 'Invalid Razorpay credentials. Please check the API keys.',
        statusCode: 401,
      });
    }
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        error: 'Razorpay API error',
        message: (error.error && (error.error.description || error.error.reason)) || error.message,
        statusCode: error.statusCode,
      });
    }
    return res.status(500).json({
      error: 'Failed to create QR code',
      message: error.message || 'An unexpected error occurred while creating the QR code',
    });
  }
};
