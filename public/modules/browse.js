// MICRO-FRONTEND 1: Browse Items (Module 4). Also handles smart search (Module 6),
// consent before showing contact details and "Delete my post" (Module 7).
// All text is added with textContent (never innerHTML), so posts can't inject scripts.

let root;
let ctx;
let state;
const listeners = [];

const SVG_NS = 'http://www.w3.org/2000/svg';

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

// ---------- small icons (drawn with SVG attributes, so the strict CSP allows them) ----------
function icon(kind) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const add = (name, attrs) => {
    const part = document.createElementNS(SVG_NS, name);
    Object.entries(attrs).forEach(([k, v]) => part.setAttribute(k, v));
    svg.appendChild(part);
  };
  if (kind === 'pin') {
    add('path', { d: 'M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z' });
    add('circle', { cx: 12, cy: 10, r: 3 });
  } else if (kind === 'clock') {
    add('circle', { cx: 12, cy: 12, r: 10 });
    add('polyline', { points: '12 6 12 12 16 14' });
  } else if (kind === 'search') {
    add('circle', { cx: 11, cy: 11, r: 8 });
    add('line', { x1: 21, y1: 21, x2: 16.65, y2: 16.65 });
  } else if (kind === 'box') {
    add('path', { d: 'M21 8l-9-5-9 5v8l9 5 9-5V8z' });
    add('polyline', { points: '3.3 7 12 12 20.7 7' });
    add('line', { x1: 12, y1: 22, x2: 12, y2: 12 });
  }
  return svg;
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
function fullDate(iso) {
  try { return new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; }
}

function timeAgo(iso) {
  const seconds = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  if (Number.isNaN(seconds)) return '';
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  const steps = [['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
  }
  return 'just now';
}

function renderMatch(similarity) {
  const filled = Math.max(1, Math.min(5, Math.round(similarity * 5)));
  const wrap = el('div', 'match');
  const pips = el('span', 'pips');
  pips.setAttribute('aria-hidden', 'true');
  for (let i = 1; i <= 5; i++) pips.appendChild(el('span', i <= filled ? 'on' : ''));
  wrap.appendChild(pips);
  wrap.appendChild(el('span', '', Math.round(similarity * 100) + '% match'));
  return wrap;
}

function renderCard(item, rank) {
  const card = el('article', 'card ' + item.kind);

  const top = el('div', 'card-top');
  if (rank) top.appendChild(el('span', 'rank', String(rank)));
  top.appendChild(el('span', 'kind', item.kind === 'lost' ? 'Lost' : 'Found'));
  if (typeof item.similarity === 'number') top.appendChild(renderMatch(item.similarity));
  card.appendChild(top);

  card.appendChild(el('h3', '', item.title));
  if (item.description) card.appendChild(el('p', 'card-desc', item.description));

  const meta = el('div', 'meta');
  if (item.location) {
    const where = el('span');
    where.appendChild(icon('pin'));
    where.appendChild(document.createTextNode(item.location));
    meta.appendChild(where);
  }
  const when = el('span');
  when.title = fullDate(item.created_at);
  when.appendChild(icon('clock'));
  when.appendChild(document.createTextNode(timeAgo(item.created_at)));
  meta.appendChild(when);
  card.appendChild(meta);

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

function renderEmpty(title, text, buttonLabel, onClick, iconName) {
  const box = el('div', 'empty');
  box.appendChild(icon(iconName));
  box.appendChild(el('h3', '', title));
  box.appendChild(el('p', '', text));
  if (buttonLabel) {
    const btn = el('button', 'btn primary', buttonLabel);
    btn.type = 'button';
    btn.addEventListener('click', onClick);
    box.appendChild(btn);
  }
  return box;
}

function renderList(container, items, empty, withRank) {
  container.textContent = '';
  if (!items.length) {
    container.appendChild(empty);
    return;
  }
  items.forEach((item, i) => container.appendChild(renderCard(item, withRank ? i + 1 : 0)));
}

// ---------- privacy: consent before contact details (Module 7) ----------
function openConsent(item, box, button) {
  if (!ctx.getSession()) {
    ctx.toast('Sign in with Google to see contact details.', true);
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
  label.appendChild(document.createTextNode('I understand and agree'));
  box.appendChild(label);
  const reveal = el('button', 'btn small primary', 'Show contact');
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
function sectionHead(title, note) {
  const head = el('div', 'section-head');
  head.appendChild(el('h2', '', title));
  if (note) head.appendChild(el('p', 'note', note));
  return head;
}

async function runSearch(q) {
  state.matches.textContent = '';
  if (q.length < 2) return ctx.toast('Type at least 2 letters to search.', true);
  state.matches.appendChild(el('p', 'muted', 'Searching...'));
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
  state.matches.textContent = '';
  state.matches.appendChild(sectionHead(
    mode === 'semantic' ? 'Closest matches' : 'Matches',
    mode === 'semantic'
      ? 'Ranked by how closely each post matches your description.'
      : 'Smart matching is unavailable right now, so these are matched by keywords.'
  ));
  const holder = el('div', 'list results enter');
  state.matches.appendChild(holder);
  renderList(
    holder,
    results,
    renderEmpty(
      'No close matches yet',
      'Try different words, or post what you lost so others can find it.',
      'Post an item',
      () => ctx.showModule('post'),
      'search'
    ),
    true
  );
}

async function refresh() {
  try {
    state.items = await loadItems();
    state.mine = await loadMyIds();
    state.count.textContent = state.items.length === 1 ? '1 item' : state.items.length + ' items';
    renderList(
      state.list,
      state.items,
      renderEmpty(
        'Nothing posted yet',
        'Be the first to post a lost or found item.',
        'Post an item',
        () => ctx.showModule('post'),
        'box'
      ),
      false
    );
  } catch {
    state.list.textContent = '';
    state.list.appendChild(renderEmpty(
      'Could not load items',
      'Connect to the internet once so FindIt can save the list for offline use.',
      '',
      null,
      'box'
    ));
  }
}

// ---------- required by the app shell ----------
export function mount(outlet, context) {
  ctx = context;
  root = outlet;
  state = { items: [], mine: new Set() };

  const hero = el('section', 'hero');
  hero.appendChild(el('h1', 'page-title', 'Lost something on campus?'));
  hero.appendChild(el('p', 'page-lede', 'Describe it in your own words. FindIt compares your description with every post and shows the closest matches first.'));

  const form = el('form', 'searchbar');
  form.setAttribute('role', 'search');
  const input = el('input');
  input.type = 'search';
  input.placeholder = 'For example: black foldable umbrella';
  input.setAttribute('aria-label', 'Describe the item you are looking for');
  input.maxLength = 200;
  const btn = el('button', 'btn primary', 'Search');
  btn.type = 'submit';
  form.append(input, btn);
  on(form, 'submit', (e) => { e.preventDefault(); runSearch(input.value.trim()); });
  hero.appendChild(form);

  const chips = el('div', 'chips');
  chips.appendChild(el('span', 'chips-label', 'Try searching for'));
  ['umbrella', 'student ID', 'water bottle', 'scientific calculator'].forEach((word) => {
    const chip = el('button', 'chip', word);
    chip.type = 'button';
    chip.addEventListener('click', () => { input.value = word; runSearch(word); });
    chips.appendChild(chip);
  });
  hero.appendChild(chips);

  state.matches = el('section', 'matches');
  state.count = el('p', 'note');
  const head = el('div', 'section-head');
  head.appendChild(el('h2', '', 'Latest posts'));
  head.appendChild(state.count);
  state.list = el('div', 'list');
  root.append(hero, state.matches, head, state.list);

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
