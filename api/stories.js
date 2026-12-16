// /api/stories   GET -> public list of Success stories (items marked as returned in the last 90 days)
// Only the title, photo, optional note and date are sent. No names, no contact, no owner ids.
// If the visitor is signed in, each story also says "mine: true" so the owner can remove it.
const { db, getUser } = require('../lib/supabase');
const { storyCutoffIso } = require('../lib/expiry');

module.exports = async (req, res) => {
  try {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ error: 'Method not allowed.' });
    }
    const user = await getUser(req); // null when not signed in
    const { data, error, count } = await db()
      .from('items')
      .select('id, title, image_url, return_note, returned_at, user_id', { count: 'exact' })
      .gte('returned_at', storyCutoffIso())
      .order('returned_at', { ascending: false })
      .limit(50);
    if (error) return res.status(500).json({ error: 'Could not load success stories.' });
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
      total: typeof count === 'number' ? count : data.length,
      stories: data.map((r) => ({
        id: r.id,
        title: r.title,
        image_url: r.image_url,
        note: r.return_note || '',
        returned_at: r.returned_at,
        mine: !!user && r.user_id === user.id,
      })),
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error.' });
  }
};
