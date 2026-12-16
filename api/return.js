// /api/return   POST { id, note }  (sign-in required)
// The owner of a post marks it as returned. The post leaves Browse and appears in Success stories.
// The note is optional (max 140 characters) and is shown publicly, so it never includes contact details.
const { db, getUser } = require('../lib/supabase');
const { cutoffIso } = require('../lib/expiry');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOTE_MAX = 140;

module.exports = async (req, res) => {
  try {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ error: 'Method not allowed.' });
    }
    const user = await getUser(req);
    if (!user) return res.status(401).json({ error: 'Please sign in.' });

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const id = String(body.id == null ? '' : body.id).trim().slice(0, 40);
    const note = String(body.note == null ? '' : body.note).trim().slice(0, NOTE_MAX);
    if (!UUID.test(id)) return res.status(400).json({ error: 'Bad id.' });

    // user_id filter = only your own post. returned_at is null = it can only be marked once.
    const { data, error } = await db()
      .from('items')
      .update({ returned_at: new Date().toISOString(), return_note: note })
      .eq('id', id)
      .eq('user_id', user.id)
      .is('returned_at', null)
      .gte('created_at', cutoffIso())
      .select('id');
    if (error) return res.status(500).json({ error: 'Could not mark this item as returned.' });
    if (!data.length) return res.status(404).json({ error: 'Post not found, already returned, or not yours.' });
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ returned: true });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error.' });
  }
};
