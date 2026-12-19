// MICRO-FRONTEND 3: Success Stories. Shows items that were marked as returned to their owners.
// Only the item title, photo, optional note and date are shown: never names or contact details.
// All text is added with textContent (never innerHTML), so notes can't inject scripts.

const STORY_DAYS = 90; // stories are removed automatically after this many days (see lib/expiry.js)
const EXPIRY_DAYS = 30; // normal posts last this long

let root;
let ctx;
let box;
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

function sectionHeading(eyebrow, title, text) {
  const head = el('div', 'section-heading');
  head.appendChild(el('span', 'eyebrow', eyebrow));
  head.appendChild(el('h2', '', title));
  if (text) head.appendChild(el('p', '', text));
  return head;
}

function dateText(iso) {
  try { return new Date(iso).toLocaleDateString([], { dateStyle: 'medium' }); } catch { return ''; }
}

function daysLeft(iso) {
  const left = Math.ceil((new Date(iso).getTime() + STORY_DAYS * 86400000 - Date.now()) / 86400000);
  return Number.isNaN(left) ? null : Math.max(left, 1);
}

async function loadStories() {
  const headers = ctx.getToken() ? { Authorization: 'Bearer ' + ctx.getToken() } : {};
  const res = await fetch('/api/stories', { headers });
  if (!res.ok) throw new Error('load-failed');
  return res.json();
}

async function removeStory(story) {
  if (!ctx.isOnline()) return ctx.toast('You need internet to remove a story.', true);
  if (!window.confirm('Remove this success story permanently?')) return;
  const res = await fetch(`/api/items?id=${encodeURIComponent(story.id)}`, {
    method: 'DELETE',
    headers: { Authorization: 'Bearer ' + ctx.getToken() },
  });
  if (res.ok) {
    ctx.toast('Your success story was removed.');
    refresh();
  } else {
    const json = await res.json().catch(() => ({}));
    ctx.toast(json.error || 'Could not remove.', true);
  }
}

function renderCard(story) {
  const card = el('article', 'listing-card story-card');

  const image = el('div', 'item-image');
  const emoji = document.createElement('img'); // EVSU logo shown when a story has no photo
  emoji.className = 'item-emoji item-logo';
  emoji.src = '/icons/evsu-logo.png';
  emoji.alt = '';
  emoji.width = 96;
  emoji.height = 96;
  image.appendChild(emoji);
  if (story.image_url) {
    const photo = document.createElement('img');
    photo.className = 'listing-photo';
    photo.alt = story.title;
    photo.loading = 'lazy';
    photo.addEventListener('error', () => { photo.remove(); emoji.classList.remove('behind'); });
    photo.src = story.image_url;
    image.appendChild(photo);
    emoji.classList.add('behind');
  }
  image.appendChild(el('span', 'status-badge returned', 'Returned'));
  card.appendChild(image);

  const details = el('div', 'listing-details');
  details.appendChild(el('h3', '', story.title));
  if (story.note) details.appendChild(el('p', 'story-note', '“' + story.note + '”'));
  details.appendChild(el('p', 'story-date', '✅ Returned on ' + dateText(story.returned_at)));
  const left = daysLeft(story.returned_at);
  if (left !== null) details.appendChild(el('p', 'meta-line', `⏳ Stays here ${left} more day${left === 1 ? '' : 's'}`));

  if (story.mine) {
    const actions = el('div', 'actions');
    const btn = el('button', 'btn small danger', 'Remove my story');
    btn.type = 'button';
    btn.addEventListener('click', () => removeStory(story));
    actions.appendChild(btn);
    details.appendChild(actions);
  }
  card.appendChild(details);
  return card;
}

function renderCounter(total) {
  const band = el('div', 'counter-band');
  band.appendChild(el('b', '', String(total)));
  band.appendChild(el('span', '', total === 1 ? 'item returned to its owner' : 'items returned to their owners'));
  return band;
}

function renderEmpty(text) {
  const empty = el('div', 'empty-listings');
  empty.appendChild(el('div', 'empty-icon', '\u{1F389}'));
  empty.appendChild(el('h3', '', 'No success stories yet'));
  empty.appendChild(el('p', '', text));
  return empty;
}

async function refresh() {
  box.textContent = '';
  box.appendChild(el('p', 'muted', 'Loading...'));
  try {
    const json = await loadStories();
    box.textContent = '';
    box.appendChild(renderCounter(json.total));
    if (!json.stories.length) {
      box.appendChild(renderEmpty('When an owner marks an item as returned, it shows up here.'));
      return;
    }
    const grid = el('div', 'listing-grid');
    json.stories.forEach((story) => grid.appendChild(renderCard(story)));
    box.appendChild(grid);
  } catch {
    box.textContent = '';
    const empty = el('div', 'empty-listings');
    empty.appendChild(el('div', 'empty-icon', '\u{1F4E1}'));
    empty.appendChild(el('h3', '', 'Could not load success stories'));
    empty.appendChild(el('p', '', 'Connect to the internet and try again.'));
    box.appendChild(empty);
  }
}

// ---------- required by the app shell ----------
export function mount(outlet, context) {
  ctx = context;
  root = outlet;

  const section = el('section', 'listings-section stories-section');
  section.appendChild(sectionHeading('SUCCESS STORIES', 'Back With Their Owners',
    'Items that found their way home. Thank you to everyone who posted and helped.'));
  box = el('div', 'stories-box');
  section.appendChild(box);

  const info = el('aside', 'info-card stories-info');
  info.appendChild(el('h2', '', 'Good to know'));
  const list = el('ul');
  [
    ['Private. ', 'Stories show only the item, an optional note and the date. No names, no contact details.'],
    [`Posts last ${EXPIRY_DAYS} days. `, `Every post and its photo are deleted automatically after ${EXPIRY_DAYS} days.`],
    [`Stories last ${STORY_DAYS} days. `, `An item marked as returned stays here for ${STORY_DAYS} days, then it is deleted with its photo.`],
    ['Got your item back? ', 'Open Browse items and press Mark as returned on your post.'],
  ].forEach(([title, text]) => {
    const li = el('li');
    li.appendChild(el('strong', '', title));
    li.appendChild(document.createTextNode(text));
    list.appendChild(li);
  });
  info.appendChild(list);
  section.appendChild(info);

  root.appendChild(section);
  on(window, 'findit:auth-changed', refresh);
  refresh();
}

export function unmount() {
  listeners.forEach(([target, type, fn]) => target.removeEventListener(type, fn));
  listeners.length = 0;
  if (root) root.textContent = '';
}
