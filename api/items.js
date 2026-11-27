// /api/items
//   GET            -> public list of latest items (no contact details, no owner ids)
//   GET ?mine=1    -> ids of the signed-in user's own posts (so we can show "Delete my post")
//   POST           -> create an item (sign-in required, rate limited: 5 per minute -> HTTP 429)
//   DELETE ?id=... -> delete my own post
const { db, getUser } = require('../lib/supabase');
const { checkLimit, MAX_POSTS, WINDOW_SECONDS } = require('../lib/ratelimit');
const { embedText, toVectorString } = require('../lib/embed');

const PUBLIC_FIELDS = 'id, kind, title, description, location, created_at';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function clean(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

async function listItems(req, res) {
  const { data, error } = await db()
    .from('items')
    .select(PUBLIC_FIELDS)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) return res.status(500).json({ error: 'Could not load items.' });
  res.setHeader('Cache-Control', 'no-cache');
  return res.status(200).json({ items: data });
}

async function myIds(req, res) {
  const user = await getUser(req);
  if (!user) return res.status(401).json({ error: 'Please sign in.' });
  const { data, error } = await db().from('items').select('id').eq('user_id', user.id);
  if (error) return res.status(500).json({ error: 'Could not load your posts.' });
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({ ids: data.map((r) => r.id) });
}

async function createItem(req, res) {
  const user = await getUser(req);
  if (!user) return res.status(401).json({ error: 'Please sign in before posting.' });

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const clientId = clean(body.client_id, 40);
  const kind = clean(body.kind, 10);
  const title = clean(body.title, 100);
  const description = clean(body.description, 500);
  const location = clean(body.location, 100);
  const contact = clean(body.contact, 100);

  if (!UUID.test(clientId)) return res.status(400).json({ error: 'Missing client_id.' });
  if (!['lost', 'found'].includes(kind)) return res.status(400).json({ error: 'Kind must be lost or found.' });
  if (title.length < 3) return res.status(400).json({ error: 'Title needs at least 3 characters.' });

  // Same post sent twice (offline sync retry)? Return the first one, do not duplicate.
  const existing = await db()
    .from('items').select('id').eq('user_id', user.id).eq('client_id', clientId).maybeSingle();
  if (existing.data) return res.status(200).json({ id: existing.data.id, duplicate: true });

  // Rate limiter (Module 4)
  const since = new Date(Date.now() - WINDOW_SECONDS * 1000).toISOString();
  const recent = await db().from('items').select('created_at').eq('user_id', user.id).gte('created_at', since);
  if (recent.error) return res.status(500).json({ error: 'Could not check rate limit.' });
  const verdict = checkLimit(recent.data.map((r) => r.created_at));
  if (verdict.limited) {
    res.setHeader('Retry-After', String(verdict.retryAfter));
    return res.status(429).json({
      error: `Too many posts. Limit is ${MAX_POSTS} per minute. Try again in ${verdict.retryAfter}s.`,
      retryAfter: verdict.retryAfter,
    });
  }

  // AI meaning (Module 6). If the AI service is down we still save the post (embedding stays empty).
  let embedding = null;
  try {
    const vec = await embedText(`${kind} item: ${title}. ${description}. Location: ${location}`);
    embedding = toVectorString(vec);
  } catch (err) {
    console.warn('Embedding skipped:', err.message);
  }

  const { data, error } = await db()
    .from('items')
    .insert({ client_id: clientId, user_id: user.id, kind, title, description, location, contact, embedding })
    .select('id')
    .single();
  if (error) return res.status(500).json({ error: 'Could not save the post.' });
  return res.status(201).json({ id: data.id, matched: embedding !== null });
}

async function deleteItem(req, res) {
  const user = await getUser(req);
  if (!user) return res.status(401).json({ error: 'Please sign in.' });
  const id = clean(req.query.id, 40);
  if (!UUID.test(id)) return res.status(400).json({ error: 'Bad id.' });
  // user_id filter = you can only delete your own posts
  const { data, error } = await db().from('items').delete().eq('id', id).eq('user_id', user.id).select('id');
  if (error) return res.status(500).json({ error: 'Could not delete.' });
  if (!data.length) return res.status(404).json({ error: 'Post not found, or it is not yours.' });
  return res.status(200).json({ deleted: true });
}

module.exports = async (req, res) => {
  try {
    if (req.method === 'GET') return req.query.mine ? await myIds(req, res) : await listItems(req, res);
    if (req.method === 'POST') return await createItem(req, res);
    if (req.method === 'DELETE') return await deleteItem(req, res);
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed.' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error.' });
  }
};
