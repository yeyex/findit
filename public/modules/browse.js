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

// ---------- small helpers for drawing ----------
function sectionHeading(eyebrow, title, text) {
  const head = el('div', 'section-heading');
  head.appendChild(el('span', 'eyebrow', eyebrow));
  head.appendChild(el('h2', '', title));
  if (text) head.appendChild(el('p', '', text));
  return head;
}

function fullDate(iso) {
  try { return new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; }
}

const EXPIRY_DAYS = 30; // posts are removed automatically after this many days (see lib/expiry.js)

function expiryText(iso) {
  const left = Math.ceil((new Date(iso).getTime() + EXPIRY_DAYS * 86400000 - Date.now()) / 86400000);
  if (Number.isNaN(left)) return '';
  if (left <= 1) return 'Expires today';
  return `Expires in ${left} days`;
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

function placeholderLogo() {
  const logo = document.createElement('img');
  logo.className = 'item-emoji item-logo';
  logo.src = '/icons/evsu-logo.png';
  logo.alt = '';
  logo.width = 96;
  logo.height = 96;
  return logo;
}

function renderCard(item, rank) {
  const card = el('article', 'listing-card');

  const image = el('div', 'item-image');
  const emoji = placeholderLogo(); // EVSU logo shown when a post has no photo
  image.appendChild(emoji);
  if (item.image_url) {
    const photo = document.createElement('img');
    photo.className = 'listing-photo';
    photo.alt = item.title;
    photo.loading = 'lazy';
    photo.addEventListener('error', () => { photo.remove(); emoji.classList.remove('behind'); }); // broken photo link: show the box icon instead
    photo.src = item.image_url;
    image.appendChild(photo);
    emoji.classList.add('behind');
  }
  if (rank) image.appendChild(el('span', 'rank', String(rank)));
  image.appendChild(el('span', 'status-badge ' + item.kind, item.kind === 'lost' ? 'Lost' : 'Found'));
  card.appendChild(image);

  const details = el('div', 'listing-details');
  if (state.mine.has(item.id)) details.appendChild(el('span', 'mine-badge', 'Your post'));
  details.appendChild(el('h3', '', item.title));
  if (typeof item.similarity === 'number') details.appendChild(renderMatch(item.similarity));
  if (item.description) details.appendChild(el('p', 'listing-desc', item.description));
  if (item.location) details.appendChild(el('p', 'meta-line', '\u{1F4CD} ' + item.location));
  const when = el('p', 'meta-line', '\u{1F4C5} ' + timeAgo(item.created_at));
  when.title = fullDate(item.created_at);
  details.appendChild(when);
  const expires = el('p', 'meta-line', '\u23F3 ' + expiryText(item.created_at));
  details.appendChild(expires);

  const actions = el('div', 'actions');
  const contactBox = el('div', 'contact-box hidden');

  const contactBtn = el('button', 'btn small', 'Show contact');
  contactBtn.type = 'button';
  contactBtn.addEventListener('click', () => openConsent(item, contactBox, contactBtn));
  actions.appendChild(contactBtn);

  if (state.mine.has(item.id)) {
    const retBtn = el('button', 'btn small primary', 'Mark as returned');
    retBtn.type = 'button';
    retBtn.addEventListener('click', () => openReturnDialog(item));
    actions.appendChild(retBtn);

    const delBtn = el('button', 'btn small danger', 'Delete my post');
    delBtn.type = 'button';
    delBtn.addEventListener('click', () => deletePost(item));
    actions.appendChild(delBtn);
  }
  details.appendChild(actions);
  details.appendChild(contactBox);
  card.appendChild(details);
  return card;
}

function renderEmpty(icon, title, text, buttonLabel, onClick) {
  const box = el('div', 'empty-listings');
  box.appendChild(el('div', 'empty-icon', icon));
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
let openConsentBox = null; // { box, button }: only one privacy box is open at a time

function closeConsent(open) {
  open.box.classList.add('hidden');
  open.box.textContent = '';
  open.button.textContent = 'Show contact';
  open.button.setAttribute('aria-expanded', 'false');
  if (openConsentBox && openConsentBox.box === open.box) openConsentBox = null;
}

function openConsent(item, box, button) {
  if (!ctx.getSession()) {
    ctx.signIn();
    return;
  }
  if (!ctx.isOnline()) return ctx.toast('You need internet to see contact details.', true);

  // pressing the button again closes the privacy box
  if (openConsentBox && openConsentBox.box === box) return closeConsent(openConsentBox);
  // opening another card closes the one that is open
  if (openConsentBox) closeConsent(openConsentBox);
  openConsentBox = { box, button };
  button.textContent = 'Hide contact';
  button.setAttribute('aria-expanded', 'true');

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
      if (openConsentBox && openConsentBox.box === box) openConsentBox = null; // revealed contacts stay visible
    } catch (err) {
      ctx.toast(err.message, true);
      reveal.disabled = false;
    }
  });
  box.appendChild(reveal);
}

// ---------- mark as returned (Success stories) ----------
let returnOverlay = null;

function closeReturnDialog() {
  if (!returnOverlay) return;
  document.removeEventListener('keydown', onReturnKey);
  returnOverlay.remove();
  returnOverlay = null;
  document.body.classList.remove('modal-open');
}

function onReturnKey(event) {
  if (event.key === 'Escape') closeReturnDialog();
}

function openReturnDialog(item) {
  if (!ctx.isOnline()) return ctx.toast('You need internet to mark an item as returned.', true);
  closeReturnDialog();
  returnOverlay = el('div', 'modal-overlay');
  const dialog = el('div', 'modal-box');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'return-title');

  const head = el('div', 'modal-head');
  const title = el('h2', '', 'Mark as returned');
  title.id = 'return-title';
  head.appendChild(title);
  dialog.appendChild(head);

  const body = el('div', 'modal-body');
  body.appendChild(el('p', '', `“${item.title}” will leave the list and appear in Success stories for 90 days.`));
  body.appendChild(el('p', 'small-text muted', 'Your contact details are never shown there.'));
  const label = el('label', 'title return-label', 'Short thank-you note (optional)');
  label.htmlFor = 'return-note';
  const note = document.createElement('textarea');
  note.id = 'return-note';
  note.maxLength = 140;
  note.rows = 3;
  note.placeholder = 'Example: Found my ID, thank you!';
  const counter = el('span', 'hint return-count', '0/140');
  note.addEventListener('input', () => { counter.textContent = `${note.value.length}/140`; });
  body.append(label, note, counter);
  body.appendChild(el('p', 'small-text muted', 'The note is public. Do not write names, phone numbers or other personal details.'));
  dialog.appendChild(body);

  const foot = el('div', 'modal-foot');
  const actions = el('div', 'modal-actions');
  const cancel = el('button', 'btn', 'Cancel');
  cancel.type = 'button';
  cancel.addEventListener('click', closeReturnDialog);
  const confirm = el('button', 'btn primary', 'Mark as returned');
  confirm.type = 'button';
  confirm.addEventListener('click', async () => {
    confirm.disabled = true;
    cancel.disabled = true;
    const ok = await markReturned(item, note.value.trim());
    if (ok) {
      closeReturnDialog();
    } else {
      confirm.disabled = false;
      cancel.disabled = false;
    }
  });
  actions.append(cancel, confirm);
  foot.appendChild(actions);
  dialog.appendChild(foot);

  returnOverlay.appendChild(dialog);
  returnOverlay.addEventListener('click', (event) => { if (event.target === returnOverlay) closeReturnDialog(); });
  document.addEventListener('keydown', onReturnKey);
  document.body.appendChild(returnOverlay);
  document.body.classList.add('modal-open');
  note.focus();
}

async function markReturned(item, noteText) {
  try {
    const res = await fetch('/api/return', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ctx.getToken() },
      body: JSON.stringify({ id: item.id, note: noteText }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'Could not mark as returned.');
    ctx.toast('Marked as returned. You can see it in Success stories.');
    refresh();
    return true;
  } catch (err) {
    ctx.toast(err.message, true);
    return false;
  }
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
  if (q.length < 2) return ctx.toast('Type at least 2 letters to search.', true);
  state.matches.textContent = '';
  const section = el('section', 'listings-section matches-section');
  section.appendChild(el('p', 'muted', 'Searching...'));
  state.matches.appendChild(section);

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

  section.textContent = '';
  section.appendChild(sectionHeading(
    'SEARCH RESULTS',
    mode === 'semantic' ? 'Closest matches' : 'Matches',
    mode === 'semantic'
      ? 'Ranked by how closely each post matches your description.'
      : 'Smart matching is unavailable right now, so these are matched by keywords.'
  ));
  const grid = el('div', 'listing-grid results enter');
  section.appendChild(grid);
  renderList(
    grid,
    results,
    renderEmpty(
      '\u{1F50E}',
      'No close matches yet',
      'Try different words, or post what you lost so others can find it.',
      'Post an item',
      () => ctx.showModule('post')
    ),
    true
  );
  section.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}

function showSkeleton() {
  state.list.textContent = '';
  state.list.setAttribute('aria-busy', 'true');
  for (let i = 0; i < 4; i++) {
    const card = el('div', 'listing-card skeleton');
    card.setAttribute('aria-hidden', 'true');
    card.appendChild(el('div', 'sk sk-img'));
    const body = el('div', 'listing-details');
    ['sk-title', 'sk-line', 'sk-line short', 'sk-line short'].forEach((c) => body.appendChild(el('div', 'sk ' + c)));
    card.appendChild(body);
    state.list.appendChild(card);
  }
}

function renderMain() {
  // the filter only appears for a signed-in person who has posts
  if (!state.mine.size) state.filter = 'all';
  state.filterBox.classList.toggle('hidden', !state.mine.size);
  state.filterBtns.forEach(([name, btn]) => btn.setAttribute('aria-pressed', name === state.filter ? 'true' : 'false'));
  const shown = state.filter === 'mine' ? state.items.filter((it) => state.mine.has(it.id)) : state.items;
  state.list.removeAttribute('aria-busy');
  renderList(
    state.list,
    shown,
    renderEmpty(
      '\u{1F50E}',
      'No items posted yet',
      'There are no lost or found reports right now. Be the first to contribute to the FindIt community.',
      'Post an item',
      () => ctx.showModule('post')
    ),
    false
  );
}

async function refresh() {
  if (!state.loaded) showSkeleton(); // grey placeholder cards while the first load is running
  try {
    state.items = await loadItems();
    state.mine = await loadMyIds();
    state.loaded = true;
    renderMain();
  } catch {
    state.list.removeAttribute('aria-busy');
    state.list.textContent = '';
    state.list.appendChild(renderEmpty(
      '\u{1F4E1}',
      'Could not load items',
      'Connect to the internet once so FindIt can save the list for offline use.'
    ));
  }
}

// ---------- page sections ----------
function buildHero() {
  const hero = el('section', 'hero');
  hero.appendChild(el('div', 'hero-overlay'));
  const content = el('div', 'hero-content');
  content.appendChild(el('span', 'hero-label', 'EASTERN VISAYAS STATE UNIVERSITY'));
  const h1 = el('h1', '', 'Lost Something? ');
  h1.appendChild(el('span', '', "Let's Find It."));
  content.appendChild(h1);
  content.appendChild(el('p', 'hero-lede',
    'Describe it in your own words. FindIt compares your description with every post and shows the closest matches first.'));

  const form = el('form', 'hero-search');
  form.setAttribute('role', 'search');
  const input = el('input');
  input.type = 'search';
  input.placeholder = 'For example: black foldable umbrella';
  input.setAttribute('aria-label', 'Describe the item you are looking for');
  input.maxLength = 200;
  const btn = el('button', 'btn', 'Search');
  btn.type = 'submit';
  form.append(input, btn);
  on(form, 'submit', (e) => { e.preventDefault(); runSearch(input.value.trim()); });
  content.appendChild(form);

  hero.appendChild(content);
  return hero;
}

function buildCards(className, cards) {
  const grid = el('div', className);
  cards.forEach(([icon, title, text, number]) => {
    const card = el('div', number ? 'step-card' : 'feature-card');
    if (number) card.appendChild(el('span', 'step-number', number));
    card.appendChild(el('div', number ? 'step-icon' : 'feature-icon', icon));
    card.appendChild(el('h3', '', title));
    card.appendChild(el('p', '', text));
    grid.appendChild(card);
  });
  return grid;
}

function buildFeatures() {
  const section = el('section', 'features-section');
  section.appendChild(sectionHeading('WELCOME TO FINDIT', "A Smarter Way to Find What's Lost",
    'FindIt is one place to report, search and get back lost belongings within the university community.'));
  section.appendChild(buildCards('feature-grid', [
    ['\u{1F50E}', 'Smart search', 'Describe an item in your own words and see the closest matches first.'],
    ['\u{1F4E2}', 'Report missing items', 'Post what you lost or found to help other students identify and return belongings.'],
    ['\u{1F91D}', 'Private contact details', 'Contact details stay hidden until a signed-in student agrees to the privacy note.'],
  ]));
  return section;
}

function buildListings() {
  const section = el('section', 'listings-section');
  section.appendChild(sectionHeading('COMMUNITY UPDATES', 'Latest Lost & Found Items',
    'Explore items reported by students within the university community.'));
  section.appendChild(el('p', 'retention-note',
    '\u23F3 Posts are deleted automatically after 30 days. Returned items move to Success stories.'));
  state.filterBox = el('div', 'filter-row hidden');
  state.filterBox.setAttribute('role', 'group');
  state.filterBox.setAttribute('aria-label', 'Which posts to show');
  state.filterBtns = [['all', 'All posts'], ['mine', 'My posts']].map(([name, label]) => {
    const btn = el('button', 'filter-btn', label);
    btn.type = 'button';
    btn.addEventListener('click', () => { state.filter = name; renderMain(); });
    state.filterBox.appendChild(btn);
    return [name, btn];
  });
  section.appendChild(state.filterBox);
  state.list = el('div', 'listing-grid');
  section.appendChild(state.list);
  return section;
}

function buildHow() {
  const section = el('section', 'how-section');
  section.appendChild(sectionHeading('SIMPLE AND CONVENIENT', 'How FindIt Works',
    'Helping students recover their belongings through a simple and organized process.'));
  section.appendChild(buildCards('steps-container', [
    ['\u{1F4DD}', 'Report or search', 'Sign in and post a lost or found item, or describe it in the search box.', '01'],
    ['\u{1F50D}', 'Check the matches', 'Smart matching ranks posts by how closely they match your description.', '02'],
    ['\u{1F389}', 'Claim your item', 'Agree to the privacy note, see the contact detail and arrange the return.', '03'],
  ]));
  return section;
}

function buildCta() {
  const section = el('section', 'cta-section');
  section.appendChild(el('h2', '', 'Be Part of the FindIt Community'));
  section.appendChild(el('p', '', 'Help make our campus a place where lost belongings find their way home.'));
  const btn = el('button', 'btn light', 'Post an item →');
  btn.type = 'button';
  btn.addEventListener('click', () => { ctx.showModule('post'); window.scrollTo({ top: 0 }); });
  section.appendChild(btn);
  return section;
}

// ---------- required by the app shell ----------
export function mount(outlet, context) {
  ctx = context;
  root = outlet;
  state = { items: [], mine: new Set(), filter: 'all', loaded: false };

  state.matches = el('div', 'matches');
  root.append(buildHero(), state.matches, buildListings());

  on(window, 'findit:item-posted', refresh);
  on(window, 'findit:outbox-flushed', refresh);
  on(window, 'findit:auth-changed', refresh);
  refresh();
}

export function unmount() {
  closeReturnDialog();
  openConsentBox = null;
  listeners.forEach(([target, type, fn]) => target.removeEventListener(type, fn));
  listeners.length = 0;
  if (root) root.textContent = '';
}
