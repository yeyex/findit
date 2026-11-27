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

function field(labelText, input, hintText) {
  const wrap = el('label', 'field');
  wrap.appendChild(el('span', '', labelText));
  wrap.appendChild(input);
  if (hintText) wrap.appendChild(el('span', 'hint', hintText));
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

function choiceOption(value, label, checked) {
  const wrap = el('label');
  const radio = document.createElement('input');
  radio.type = 'radio';
  radio.name = 'kind';
  radio.value = value;
  radio.className = 'sr';
  if (checked) { radio.checked = true; radio.defaultChecked = true; }
  wrap.append(radio, el('span', '', label));
  return wrap;
}

function tip(title, text) {
  const li = el('li');
  li.appendChild(el('strong', '', title));
  li.appendChild(document.createTextNode(text));
  return li;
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

  root.appendChild(el('h1', 'page-title', 'Post an item'));
  root.appendChild(el('p', 'page-lede', 'Tell us what you lost or found. The more specific you are, the easier it is to match.'));

  const layout = el('div', 'post-layout');
  const form = el('form', 'post-form');

  const choice = el('div', 'choice');
  choice.setAttribute('role', 'radiogroup');
  choice.setAttribute('aria-label', 'Lost or found');
  choice.append(choiceOption('lost', 'I lost something', true), choiceOption('found', 'I found something', false));

  const title = makeInput('text', 'title', 100, 'For example: Black foldable umbrella');
  title.required = true;
  title.minLength = 3;
  const description = makeInput('textarea', 'description', 500, 'Color, brand, size, stickers or marks');
  description.rows = 3;
  const location = makeInput('text', 'location', 100, 'For example: Library, 2nd floor');
  const contact = makeInput('text', 'contact', 100, 'Phone number, Messenger name or email');

  form.append(
    choice,
    field('Item name', title),
    field('Description', description),
    field('Where it was lost or found', location),
    field('Your contact', contact, 'Kept private. Only signed-in students who agree to a privacy note can see it.'),
  );

  const consentLabel = el('label', 'check');
  const consent = document.createElement('input');
  consent.type = 'checkbox';
  consent.required = true;
  consentLabel.append(consent, document.createTextNode('I agree to share my contact detail with signed-in students who agree to the privacy note.'));
  form.appendChild(consentLabel);

  const submit = el('button', 'btn primary', 'Post item');
  submit.type = 'submit';
  form.appendChild(submit);

  const tips = el('aside', 'tips');
  tips.appendChild(el('h2', '', 'Before you post'));
  const list = el('ul');
  list.append(
    tip('Be specific. ', 'Color, brand, size and any marks help smart matching find the right person.'),
    tip('Your contact stays private. ', 'It is shown only to signed-in students who agree to a privacy note.'),
    tip('You stay in control. ', 'Delete your post any time from Browse.'),
    tip('No internet? ', 'Your post is saved on this device and sent when you reconnect.'),
  );
  tips.appendChild(list);

  layout.append(form, tips);
  root.appendChild(layout);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!ctx.getSession()) {
      ctx.toast('Sign in with Google before posting.', true);
      ctx.signIn();
      return;
    }
    const post = {
      client_id: crypto.randomUUID(),
      kind: form.querySelector('input[name="kind"]:checked').value,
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
        ctx.toast(json.error || 'Too many posts. Wait a moment and try again.', true); // rate limiter (Module 4)
      } else if (res.ok) {
        ctx.toast('Posted.' + (json.matched === false ? ' Smart matching is unavailable for this post right now.' : ''));
        form.reset();
        window.dispatchEvent(new CustomEvent('findit:item-posted'));
        ctx.showModule('browse');
      } else {
        ctx.toast(json.error || 'Could not post. Try again.', true);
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
