// MICRO-FRONTEND 2: Post Item (Module 4). Sign-in required (Module 7).
// If you are offline, the post is saved in the outbox and sent by Background Sync (Module 5).

let root;
let ctx;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function field(labelText, input) {
  const wrap = el('label', 'field');
  wrap.appendChild(el('span', '', labelText));
  wrap.appendChild(input);
  return wrap;
}

function makeInput(type, name, max, placeholder) {
  const input = document.createElement(type === 'textarea' ? 'textarea' : 'input');
  if (type !== 'textarea') input.type = type;
  input.name = name;
  input.maxLength = max;
  if (placeholder) input.placeholder = placeholder;
  return input;
}

async function queueOffline(post) {
  await FindItDB.addToOutbox(post);
  const reg = await navigator.serviceWorker.ready;
  if ('sync' in reg) {
    try { await reg.sync.register('sync-outbox'); } catch { /* the "online" event is the backup */ }
  }
}

export function mount(outlet, context) {
  ctx = context;
  root = outlet;

  root.appendChild(el('h2', '', 'Post a lost or found item'));
  const form = el('form', 'post-form');

  const kind = document.createElement('select');
  kind.name = 'kind';
  [['lost', 'I lost something'], ['found', 'I found something']].forEach(([value, label]) => {
    const option = el('option', '', label);
    option.value = value;
    kind.appendChild(option);
  });

  const title = makeInput('text', 'title', 100, 'e.g. Black foldable umbrella');
  title.required = true;
  title.minLength = 3;
  const description = makeInput('textarea', 'description', 500, 'Color, brand, size, anything special');
  description.rows = 3;
  const location = makeInput('text', 'location', 100, 'e.g. Library, 2nd floor');
  const contact = makeInput('text', 'contact', 100, 'Phone, Messenger or email');

  form.append(
    field('Type', kind),
    field('Item name', title),
    field('Description', description),
    field('Where', location),
    field('Your contact (kept private)', contact),
  );

  form.appendChild(el('p', 'muted small-text',
    'Privacy: your contact detail is not shown in the public list. Other students must sign in and agree ' +
    'to a privacy note before they can see it. You can delete your post any time from Browse.'));

  const consentLabel = el('label', 'check');
  const consent = document.createElement('input');
  consent.type = 'checkbox';
  consent.required = true;
  consentLabel.append(consent, document.createTextNode(' I agree to share my contact detail with signed-in students who agree to the privacy note.'));
  form.appendChild(consentLabel);

  const submit = el('button', 'btn primary', 'Post item');
  submit.type = 'submit';
  form.appendChild(submit);
  root.appendChild(form);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!ctx.getSession()) {
      ctx.toast('Please sign in with Google before posting.', true);
      ctx.signIn();
      return;
    }
    const post = {
      client_id: crypto.randomUUID(),
      kind: kind.value,
      title: title.value.trim(),
      description: description.value.trim(),
      location: location.value.trim(),
      contact: contact.value.trim(),
    };
    submit.disabled = true;
    try {
      if (!ctx.isOnline()) {
        await queueOffline(post);
        ctx.toast('You are offline. Your post is saved and will be sent automatically.');
        form.reset();
        return;
      }
      const res = await fetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ctx.getToken() },
        body: JSON.stringify(post),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 429) {
        ctx.toast(json.error || 'Too many posts. Please wait a moment.', true); // rate limiter (Module 4)
      } else if (res.ok) {
        ctx.toast('Posted! ' + (json.matched === false ? '(Smart matching is temporarily unavailable for this post.)' : ''));
        form.reset();
        window.dispatchEvent(new CustomEvent('findit:item-posted'));
        ctx.showModule('browse');
      } else {
        ctx.toast(json.error || 'Could not post.', true);
      }
    } catch {
      // The connection dropped while sending: keep the post safe in the outbox.
      await queueOffline(post);
      ctx.toast('Connection lost. Your post is saved and will be sent automatically.');
      form.reset();
    } finally {
      submit.disabled = false;
    }
  });
}

export function unmount() {
  if (root) root.textContent = '';
}
