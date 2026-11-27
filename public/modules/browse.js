// MICRO-FRONTEND 1: Browse Items (Module 4). Also handles smart search (Module 6),
// consent before showing contact details and "Delete my post" (Module 7).
// All text is added with textContent (never innerHTML), so posts can't inject scripts.

let root;
let ctx;
let state;
const listeners = [];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function on(target, type, fn) {
  target.addEventListener(type, fn);
  listeners.push([target, type, fn]);
}

// ---------- loading data ----------
async function loadItems() {
  // The service worker answers from its cache when we are offline.
  const res = await fetch('/api/items');
  if (!res.ok) throw new Error('load-failed');
  const json = await res.json();
  return json.items;
}

async function loadMyIds() {
  const token = ctx.getToken();
  if (!token || !ctx.isOnline()) return new Set();
  try {
    const res = await fetch('/api/items?mine=1', { headers: { Authorization: 'Bearer ' + token } });
    if (!res.ok) return new Set();
    return new Set((await res.json()).ids);
  } catch {
    return new Set();
  }
}

// Offline fallback: plain keyword filter on the saved list.
function localSearch(items, q) {
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  if (!words.length) return [];
  return items
    .filter((it) => words.some((w) => `${it.title} ${it.description} ${it.location}`.toLowerCase().includes(w)))
    .slice(0, 5)
    .map((it) => ({ ...it, similarity: null }));
}

// ---------- drawing ----------
function formatDate(iso) {
  try { return new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; }
}

function renderCard(item, rank) {
  const card = el('article', 'card');
  const head = el('div', 'card-head');
  if (rank) head.appendChild(el('span', 'rank', '#' + rank));
  head.appendChild(el('span', 'badge ' + item.kind, item.kind === 'lost' ? 'LOST' : 'FOUND'));
  head.appendChild(el('h3', '', item.title));
  if (typeof item.similarity === 'number') {
    head.appendChild(el('span', 'match', Math.round(item.similarity * 100) + '% match'));
  }
  card.appendChild(head);
  if (item.description) card.appendChild(el('p', '', item.description));
  const meta = [item.location && 'Where: ' + item.location, formatDate(item.created_at)].filter(Boolean).join(' · ');
  card.appendChild(el('p', 'muted small-text', meta));

  const actions = el('div', 'actions');
  const contactBox = el('div', 'contact-box hidden');

  const contactBtn = el('button', 'btn small', 'Show contact');
  contactBtn.type = 'button';
  contactBtn.addEventListener('click', () => openConsent(item, contactBox, contactBtn));
  actions.appendChild(contactBtn);

  if (state.mine.has(item.id)) {
    const delBtn = el('button', 'btn small danger', 'Delete my post');
    delBtn.type = 'button';
    delBtn.addEventListener('click', () => deletePost(item));
    actions.appendChild(delBtn);
  }
  card.appendChild(actions);
  card.appendChild(contactBox);
  return card;
}

function renderList(container, items, emptyText, withRank) {
  container.textContent = '';
  if (!items.length) {
    container.appendChild(el('p', 'muted', emptyText));
    return;
  }
  items.forEach((item, i) => container.appendChild(renderCard(item, withRank ? i + 1 : 0)));
}

// ---------- privacy: consent before contact details (Module 7) ----------
function openConsent(item, box, button) {
  if (!ctx.getSession()) {
    ctx.toast('Please sign in with Google to see contact details.', true);
    ctx.signIn();
    return;
  }
  if (!ctx.isOnline()) return ctx.toast('You need internet to see contact details.', true);

  box.textContent = '';
  box.classList.remove('hidden');
  box.appendChild(el('p', 'small-text',
    'Privacy note: this contact detail belongs to another student. Use it only to return or claim this item. ' +
    'Do not share it or use it for anything else.'));
  const label = el('label', 'check');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  label.appendChild(checkbox);
  label.appendChild(document.createTextNode(' I understand and agree'));
  box.appendChild(label);
  const reveal = el('button', 'btn small primary', 'Reveal contact');
  reveal.type = 'button';
  reveal.disabled = true;
  checkbox.addEventListener('change', () => { reveal.disabled = !checkbox.checked; });
  reveal.addEventListener('click', async () => {
    reveal.disabled = true;
    try {
      const res = await fetch(`/api/contact?id=${encodeURIComponent(item.id)}&consent=yes`, {
        headers: { Authorization: 'Bearer ' + ctx.getToken() },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load contact.');
      box.textContent = '';
      box.appendChild(el('p', 'contact', 'Contact: ' + json.contact));
      button.classList.add('hidden');
    } catch (err) {
      ctx.toast(err.message, true);
      reveal.disabled = false;
    }
  });
  box.appendChild(reveal);
}

async function deletePost(item) {
  if (!ctx.isOnline()) return ctx.toast('You need internet to delete a post.', true);
  if (!window.confirm('Delete this post permanently?')) return;
  const res = await fetch(`/api/items?id=${encodeURIComponent(item.id)}`, {
    method: 'DELETE',
    headers: { Authorization: 'Bearer ' + ctx.getToken() },
  });
  if (res.ok) {
    ctx.toast('Your post was deleted.');
    refresh();
  } else {
    const json = await res.json().catch(() => ({}));
    ctx.toast(json.error || 'Could not delete.', true);
  }
}

// ---------- search ----------
async function runSearch(q) {
  state.matches.textContent = '';
  if (q.length < 2) return ctx.toast('Type at least 2 letters to search.', true);
  state.matches.appendChild(el('p', 'muted', 'Searching…'));
  let results = [];
  let mode = 'keyword';
  if (ctx.isOnline()) {
    try {
      const res = await fetch('/api/search?q=' + encodeURIComponent(q));
      if (!res.ok) throw new Error('search-failed');
      const json = await res.json();
      results = json.items;
      mode = json.mode;
    } catch {
      results = localSearch(state.items, q);
    }
  } else {
    results = localSearch(state.items, q);
  }
  const title = mode === 'semantic' ? 'Best matches (AI similarity order)' : 'Matches (keyword search)';
  state.matches.textContent = '';
  state.matches.appendChild(el('h2', '', title));
  const holder = el('div', 'list');
  state.matches.appendChild(holder);
  renderList(holder, results, 'No similar items found yet.', true);
}

async function refresh() {
  try {
    state.items = await loadItems();
    state.mine = await loadMyIds();
    renderList(state.list, state.items, 'No items posted yet. Be the first!', false);
  } catch {
    state.list.textContent = '';
    state.list.appendChild(el('p', 'muted', 'Could not load items. Connect to the internet once so they can be saved for offline use.'));
  }
}

// ---------- required by the app shell ----------
export function mount(outlet, context) {
  ctx = context;
  root = outlet;
  state = { items: [], mine: new Set() };

  const form = el('form', 'search');
  const input = el('input');
  input.type = 'search';
  input.placeholder = 'Describe it, e.g. black foldable umbrella';
  input.setAttribute('aria-label', 'Search items');
  input.maxLength = 200;
  const btn = el('button', 'btn primary', 'Search');
  btn.type = 'submit';
  form.append(input, btn);
  on(form, 'submit', (e) => { e.preventDefault(); runSearch(input.value.trim()); });

  state.matches = el('section', 'matches');
  state.list = el('div', 'list');
  root.append(form, state.matches, el('h2', '', 'Latest items'), state.list);

  on(window, 'findit:item-posted', refresh);
  on(window, 'findit:outbox-flushed', refresh);
  on(window, 'findit:auth-changed', refresh);
  refresh();
}

export function unmount() {
  listeners.forEach(([target, type, fn]) => target.removeEventListener(type, fn));
  listeners.length = 0;
  if (root) root.textContent = '';
}
