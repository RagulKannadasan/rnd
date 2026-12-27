const { handleOptions, requireMethod, safeCompareHex } = require('../_lib/http');
const { requireAdmin } = require('../_lib/auth');
const { isConfigured, listCollection, getDocument, setDocument } = require('../_lib/firestore');

function parseDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'string') {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function getStartOfWeekSunday(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - d.getDay());
  return d;
}

function inferDistanceKm(booking) {
  if (Number.isFinite(Number(booking.distance)) && Number(booking.distance) > 0) {
    return Number(booking.distance);
  }
  const name = String(booking.eventName || '').toLowerCase();
  const kmMatch = name.match(/(\d+(?:\.\d+)?)\s*k\b/);
  if (kmMatch) return parseFloat(kmMatch[1]);
  if (name.includes('half marathon')) return 21.1;
  if (name.includes('marathon')) return 42.2;
  return 5;
}

async function isAuthorizedCronOrAdmin(req, res) {
  const authHeader = (req.headers && (req.headers.authorization || req.headers.Authorization)) || '';
  const cronSecret = process.env.CRON_SECRET;

  if (cronSecret && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const provided = authHeader.slice(7).trim();
    if (safeCompareHex(cronSecret, provided)) {
      return true;
    }
  }

  const adminUser = await requireAdmin(req, res);
  return !!adminUser;
}

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (!requireMethod(req, res, 'POST')) return;

  const allowed = await isAuthorizedCronOrAdmin(req, res);
  if (!allowed) return;

  if (!isConfigured()) {
    return res.status(500).json({ error: 'FIREBASE_SERVICE_ACCOUNT not configured' });
  }

  try {
    const bookings = await listCollection('bookings');
    const cutoff = new Date(Date.now() - 6 * 60 * 60 * 1000);

    const byUser = new Map();
    for (const booking of bookings) {
      if (!booking.userId || booking.statsProcessed === true) continue;
      if (!['confirmed', 'used'].includes(booking.status)) continue;

      const eventDate = parseDate(booking.eventDate);
      if (!eventDate || eventDate >= cutoff) continue;

      if (!byUser.has(booking.userId)) {
        byUser.set(booking.userId, []);
      }
      byUser.get(booking.userId).push({ ...booking, _eventDate: eventDate });
    }

    let processedBookings = 0;
    let updatedUsers = 0;

    for (const [userId, userBookings] of byUser.entries()) {
      userBookings.sort((a, b) => a._eventDate - b._eventDate);
      const existing = (await getDocument('userStatistics', userId)) || {
        totalRuns: 0,
        totalDistance: 0,
        currentStreak: 0,
        longestStreak: 0,
        lastRunDate: null,
      };

      let totalRuns = Number(existing.totalRuns) || 0;
      let totalDistance = Number(existing.totalDistance) || 0;
      let currentStreak = Number(existing.currentStreak) || 0;
      let longestStreak = Number(existing.longestStreak) || 0;
      let lastRunDate = parseDate(existing.lastRunDate);

      for (const b of userBookings) {
        totalRuns += 1;
        totalDistance += inferDistanceKm(b);

        const thisSunday = getStartOfWeekSunday(b._eventDate);
        if (!lastRunDate) {
          currentStreak = 1;
        } else {
          const lastSunday = getStartOfWeekSunday(lastRunDate);
          const diffDays = Math.round((thisSunday - lastSunday) / (24 * 60 * 60 * 1000));
          if (diffDays === 0) {
            currentStreak = Math.max(currentStreak, 1);
          } else if (diffDays === 7) {
            currentStreak += 1;
          } else if (diffDays > 7) {
            currentStreak = 1;
          }
        }

        longestStreak = Math.max(longestStreak, currentStreak);
        if (!lastRunDate || b._eventDate > lastRunDate) {
          lastRunDate = b._eventDate;
        }
      }

      // Persist aggregated stats first, then mark bookings processed
      await setDocument('userStatistics', userId, {
        userId,
        totalRuns,
        totalDistance: Math.round(totalDistance * 100) / 100,
        currentStreak,
        longestStreak,
        lastRunDate: lastRunDate || null,
        updatedAt: new Date(),
      }, { merge: true });

      for (const b of userBookings) {
        await setDocument('bookings', b.id, {
          statsProcessed: true,
          statsProcessedAt: new Date(),
        }, { merge: true });
        processedBookings += 1;
      }

      updatedUsers += 1;
    }

    return res.status(200).json({
      success: true,
      updatedUsers,
      processedBookings,
    });
  } catch (error) {
    console.error('Error updating event stats:', error.message);
    return res.status(500).json({ error: 'Failed to update event stats' });
  }
};
