// /api/cleanup  (runs once a day by itself, set in vercel.json "crons")
// Deletes, with their photos, in groups of 200:
//   - active posts older than 30 days (never returned)
//   - success stories (items marked as returned) older than 90 days
// Photos go first. If a photo cannot be removed we stop, so the next run tries again (no orphan photos).
// Safe to call by hand: it only ever removes posts that are already expired.
const { db } = require('../lib/supabase');
const { cutoffIso, storyCutoffIso } = require('../lib/expiry');
const { pathFromUrl } = require('../lib/image');

const BUCKET = 'item-images';
const BATCH = 200;

module.exports = async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ error: 'Method not allowed.' });
    }
    // Optional lock: if you add CRON_SECRET in Vercel, only the daily job (which sends it) is accepted.
    const secret = process.env.CRON_SECRET;
    if (secret && (req.headers['authorization'] || '') !== `Bearer ${secret}`) {
      return res.status(401).json({ error: 'Not allowed.' });
    }
    res.setHeader('Cache-Control', 'no-store');

    const oldPosts = await db().from('items').select('id, image_url').is('returned_at', null).lt('created_at', cutoffIso()).limit(BATCH);
    const oldStories = await db().from('items').select('id, image_url').lt('returned_at', storyCutoffIso()).limit(BATCH);
    if (oldPosts.error || oldStories.error) return res.status(500).json({ error: 'Could not look for expired posts.' });

    const rows = [...oldPosts.data, ...oldStories.data];
    if (!rows.length) return res.status(200).json({ deleted: 0, photos: 0, more: false });

    const paths = rows.map((row) => pathFromUrl(row.image_url)).filter(Boolean);
    if (paths.length) {
      const removed = await db().storage.from(BUCKET).remove(paths);
      if (removed.error) {
        console.error('Could not remove expired photos:', removed.error.message);
        return res.status(500).json({ error: 'Could not remove expired photos. Will retry next run.' });
      }
    }

    const ids = rows.map((row) => row.id);
    const gone = await db().from('items').delete().in('id', ids);
    if (gone.error) return res.status(500).json({ error: 'Could not delete expired posts.' });
    return res.status(200).json({
      deleted: ids.length,
      photos: paths.length,
      more: oldPosts.data.length === BATCH || oldStories.data.length === BATCH,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error.' });
  }
};
