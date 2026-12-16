// /api/search?q=black foldable umbrella
// Smart matching (Module 6): embed the question, then ask the database for the closest items.
// Returned items are left out (the database function match_items skips them).
// If the AI service fails, the circuit breaker (Module 4) switches to plain keyword search.
const { db } = require('../lib/supabase');
const { embedText, toVectorString } = require('../lib/embed');
const { cutoffIso } = require('../lib/expiry');

const PUBLIC_FIELDS = 'id, kind, title, description, location, image_url, created_at';
const TOP_N = 5;

async function keywordSearch(q) {
  // Very simple: any word of the question found in title, description or location.
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 2).slice(0, 6)
    .map((w) => w.replace(/[%,()_\\]/g, ''))
    .filter(Boolean);
  if (!words.length) return [];
  const filter = words
    .flatMap((w) => [`title.ilike.%${w}%`, `description.ilike.%${w}%`, `location.ilike.%${w}%`])
    .join(',');
  const { data, error } = await db()
    .from('items').select(PUBLIC_FIELDS).or(filter).is('returned_at', null).gte('created_at', cutoffIso()).order('created_at', { ascending: false }).limit(TOP_N);
  if (error) throw error;
  return data.map((row) => ({ ...row, similarity: null }));
}

module.exports = async (req, res) => {
  try {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });
    const q = String(req.query.q || '').trim().slice(0, 200);
    if (q.length < 2) return res.status(400).json({ error: 'Type at least 2 characters.' });
    res.setHeader('Cache-Control', 'no-store');

    try {
      const vec = await embedText(q, 'RETRIEVAL_QUERY');
      const { data, error } = await db().rpc('match_items', {
        query_embedding: toVectorString(vec),
        match_count: TOP_N * 4, // ask for extra, because expired posts are removed below
      });
      if (error) throw error;
      const cutoff = cutoffIso();
      const fresh = data.filter((row) => !row.created_at || row.created_at >= cutoff).slice(0, TOP_N);
      return res.status(200).json({ mode: 'semantic', items: fresh });
    } catch (aiError) {
      console.warn('Semantic search unavailable, using keywords:', aiError.message);
      const items = await keywordSearch(q);
      return res.status(200).json({ mode: 'keyword', items });
    }
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Search failed.' });
  }
};
