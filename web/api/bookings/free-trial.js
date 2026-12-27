const { handleOptions, requireMethod, parseJsonBody, sanitizeText } = require('../_lib/http');
const { verifyAuth } = require('../_lib/auth');
const { isConfigured, queryByField, getDocument, addDocument } = require('../_lib/firestore');
const { resolveCatalogItem } = require('../_lib/catalog');

function normalizeE164(phone) {
  const raw = String(phone || '').trim();
  if (!raw) return '';
  if (raw.startsWith('+91') && raw.length === 13) return raw;
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return raw;
}

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (!requireMethod(req, res, 'POST')) return;

  const user = await verifyAuth(req, res);
  if (!user) return;

  if (!isConfigured()) {
    return res.status(500).json({ error: 'Database service not configured on server' });
  }

  try {
    const body = await parseJsonBody(req);
    const eventId = sanitizeText(body.eventId || 'plan_free_trial', 120);
    const eventName = sanitizeText(body.eventName || 'Free Trial', 120);

    // Check existing bookings for this UID
    const userBookings = await queryByField('bookings', 'userId', user.uid);
    const hasUsedTrialByUid = userBookings.some(
      (b) => b.isFreeTrial === true || b.mode === 'free_trial' || b.paymentMethod === 'free_trial'
    );
    if (hasUsedTrialByUid) {
      return res.status(409).json({
        error: 'Free trial already claimed',
        message: 'You have already claimed your free trial session.',
      });
    }

    const userDoc = (await getDocument('users', user.uid)) || {};
    const phoneNormalized = normalizeE164(user.phone_number || userDoc.phoneNumber || userDoc.phone || '');
    if (phoneNormalized) {
      const phoneBookings = await queryByField('bookings', 'phoneNumber', phoneNormalized);
      const hasUsedTrialByPhone = phoneBookings.some(
        (b) => b.isFreeTrial === true || b.mode === 'free_trial' || b.paymentMethod === 'free_trial'
      );
      if (hasUsedTrialByPhone) {
        return res.status(409).json({
          error: 'Free trial already claimed',
          message: 'This phone number has already been used for a free trial.',
        });
      }
    }

    // Resolve event metadata safely (free trial is always ₹0)
    const catalogItem = await resolveCatalogItem(eventId, eventName);
    const now = new Date();
    const eventDate = catalogItem && catalogItem.eventDate ? new Date(catalogItem.eventDate) : now;
    const planExpiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const bookingData = {
      userId: user.uid,
      eventId: catalogItem ? catalogItem.eventId : eventId,
      eventName: catalogItem ? catalogItem.eventName : eventName,
      eventDate: Number.isNaN(eventDate.getTime()) ? now : eventDate,
      eventTime: (catalogItem && catalogItem.eventTime) || '07:00 AM',
      eventLocation: (catalogItem && catalogItem.eventLocation) || 'C3 Cafe, City Park',
      userName: sanitizeText(user.name || userDoc.displayName || userDoc.fullName || 'Runner', 120),
      userEmail: sanitizeText(user.email || userDoc.email || '', 254),
      phoneNumber: phoneNormalized,
      bookingDate: now,
      createdAt: now,
      updatedAt: now,
      planExpiresAt,
      status: 'confirmed',
      isFreeTrial: true,
      amount: 0,
      mode: 'free_trial',
      paymentMethod: 'free_trial',
      paymentId: null,
      razorpayPaymentId: null,
      razorpayOrderId: null,
      statsProcessed: false,
    };

    const created = await addDocument('bookings', bookingData);
    return res.status(201).json({
      success: true,
      booking: { id: created.id, ...bookingData },
    });
  } catch (error) {
    const status = error.statusCode || 500;
    console.error('Error creating free trial booking:', error.message);
    return res.status(status).json({
      error: status === 400 ? error.message : 'Failed to claim free trial',
    });
  }
};
