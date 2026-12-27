const { getDocument, isConfigured } = require('./firestore');

// Authoritative server-side plan catalog (prices in INR)
const PLAN_CATALOG = {
  plan_free_trial: { id: 'plan_free_trial', name: 'Free Trial', priceInr: 0, isFreeTrial: true, durationDays: 7 },
  plan_pay_per_run: { id: 'plan_pay_per_run', name: 'Pay-Per-Run', priceInr: 99, isFreeTrial: false, durationDays: 7 },
  plan_monthly_membership: { id: 'plan_monthly_membership', name: 'Monthly Membership', priceInr: 299, isFreeTrial: false, durationDays: 30 },
};

const DEFAULT_EVENT_PRICE_INR = 99;

function normalizePlanKey(eventId, eventName) {
  const idLower = String(eventId || '').toLowerCase().trim();
  if (PLAN_CATALOG[idLower]) return idLower;
  // Handle legacy suffixes like _upi or _card
  const stripped = idLower.replace(/_(upi|card|razorpay)$/, '');
  if (PLAN_CATALOG[stripped]) return stripped;

  const nameLower = String(eventName || '').toLowerCase().trim();
  if (nameLower === 'free trial') return 'plan_free_trial';
  if (nameLower === 'pay-per-run' || nameLower === 'pay per run') return 'plan_pay_per_run';
  if (nameLower === 'monthly membership' || nameLower === 'monthly') return 'plan_monthly_membership';
  return null;
}

async function resolveCatalogItem(eventId, eventName) {
  const planKey = normalizePlanKey(eventId, eventName);
  if (planKey) {
    const plan = PLAN_CATALOG[planKey];
    return {
      eventId: plan.id,
      eventName: plan.name,
      amountInr: plan.priceInr,
      amountPaise: Math.round(plan.priceInr * 100),
      currency: 'INR',
      isFreeTrial: plan.isFreeTrial,
      durationDays: plan.durationDays,
      eventDate: null,
      eventLocation: 'C3 Cafe, City Park',
      eventTime: '07:00 AM',
    };
  }

  // Look up dynamic event in Firestore upcomingEvents
  if (eventId && isConfigured()) {
    const eventDoc = await getDocument('upcomingEvents', String(eventId));
    if (eventDoc) {
      const rawPrice = Number(eventDoc.price);
      const priceInr = Number.isFinite(rawPrice) && rawPrice >= 0 ? rawPrice : DEFAULT_EVENT_PRICE_INR;
      return {
        eventId: eventDoc.id,
        eventName: eventDoc.name || eventDoc.title || 'Community Event',
        amountInr: priceInr,
        amountPaise: Math.round(priceInr * 100),
        currency: 'INR',
        isFreeTrial: priceInr === 0,
        durationDays: null,
        eventDate: eventDoc.date || null,
        eventLocation: eventDoc.location || 'C3 Cafe, City Park',
        eventTime: eventDoc.time || '07:00 AM',
      };
    }
  }

  return null;
}

module.exports = {
  PLAN_CATALOG,
  normalizePlanKey,
  resolveCatalogItem,
};
