const { handleOptions, requireMethod } = require('./_lib/http');
const { verifyAuth } = require('./_lib/auth');
const { listCollection, isConfigured } = require('./_lib/firestore');

const CACHE_TTL_MS = 5 * 60 * 1000;
let cachedPayload = null;
let cacheExpiresAt = 0;

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (!requireMethod(req, res, 'GET')) return;

  const user = await verifyAuth(req, res);
  if (!user) return;

  if (!isConfigured()) {
    return res.status(200).json({ leaderboard: [], users: [] });
  }

  try {
    const now = Date.now();
    if (cachedPayload && now < cacheExpiresAt) {
      res.setHeader('Cache-Control', 'private, max-age=120, stale-while-revalidate=300');
      res.setHeader('X-Cache', 'HIT');
      return res.status(200).json(cachedPayload);
    }

    const [users, statsList] = await Promise.all([
      listCollection('users'),
      listCollection('userStatistics'),
    ]);

    const statsByUid = new Map();
    for (const s of statsList) {
      statsByUid.set(s.id, s);
    }

    // Expose only safe public display fields (no email, phone, DOB, or payment data)
    const publicUsers = users.map((u) => {
      const s = statsByUid.get(u.id) || {};
      const displayName = u.displayName || u.fullName || u.name || 'Runner';
      return {
        id: u.id,
        uid: u.id,
        displayName,
        photoURL: u.photoURL || null,
        totalRuns: Number(s.totalRuns || u.totalRuns || 0),
        totalDistance: Number(s.totalDistance || u.totalDistance || 0),
        currentStreak: Number(s.currentStreak || 0),
      };
    });

    const leaderboard = [...publicUsers]
      .sort((a, b) => (b.totalDistance - a.totalDistance) || (b.totalRuns - a.totalRuns))
      .slice(0, 50);

    cachedPayload = { leaderboard, users: publicUsers };
    cacheExpiresAt = now + CACHE_TTL_MS;

    res.setHeader('Cache-Control', 'private, max-age=120, stale-while-revalidate=300');
    res.setHeader('X-Cache', 'MISS');
    return res.status(200).json(cachedPayload);
  } catch (error) {
    console.error('Error building leaderboard:', error.message);
    return res.status(500).json({ error: 'Failed to load leaderboard' });
  }
};
