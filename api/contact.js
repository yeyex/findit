// /api/contact?id=...&consent=yes
// Privacy (Module 7): contact details are never in the public list. You must be signed in
// AND agree to the consent note before the server hands them out.
const { db, getUser } = require('../lib/supabase');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

module.exports = async (req, res) => {
  try {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });
    const user = await getUser(req);
    if (!user) return res.status(401).json({ error: 'Please sign in to see contact details.' });
    if (req.query.consent !== 'yes') return res.status(400).json({ error: 'Consent is required.' });
    const id = String(req.query.id || '');
    if (!UUID.test(id)) return res.status(400).json({ error: 'Bad id.' });

    const { data, error } = await db().from('items').select('contact').eq('id', id).maybeSingle();
    if (error) return res.status(500).json({ error: 'Could not load contact.' });
    if (!data) return res.status(404).json({ error: 'Post not found.' });
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ contact: data.contact || '(no contact details given)' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error.' });
  }
};
