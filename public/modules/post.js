// MICRO-FRONTEND 2: Post Item (Module 4). Sign-in required (Module 7).
// If you are offline, the post is saved in the outbox and sent by Background Sync (Module 5).

import { resizeImage } from './image-tools.js';

let root;
let ctx;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

let fieldCount = 0;
function group(labelText, control, hintText) {
  const wrap = el('div', 'form-group');
  const id = 'post-field-' + (++fieldCount);
  control.id = id;
  const label = el('label', 'title', labelText);
  label.htmlFor = id;
  wrap.append(label, control);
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

  const page = el('div', 'page-wrap');

  const heading = el('div', 'page-heading');
  heading.appendChild(el('span', 'eyebrow', 'REPORT AN ITEM'));
  heading.appendChild(el('h1', '', 'Post a Lost or Found Item'));
  heading.appendChild(el('p', '', 'Provide accurate information to help students identify and recover their belongings.'));
  page.appendChild(heading);

  const form = el('form', 'form-card');

  const kind = document.createElement('select');
  kind.name = 'kind';
  [['lost', 'Lost item'], ['found', 'Found item']].forEach(([value, label]) => {
    const option = el('option', '', label);
    option.value = value;
    kind.appendChild(option);
  });

  const title = makeInput('text', 'title', 100, 'Example: Black foldable umbrella');
  title.required = true;
  title.minLength = 3;
  const description = makeInput('textarea', 'description', 500, 'Describe the item. Include color, brand, size and any identifying marks.');
  description.rows = 4;
  const location = makeInput('text', 'location', 100, 'Example: Main library, 2nd floor');
  const contact = makeInput('text', 'contact', 100, 'Phone number, Messenger name or email');

  form.append(
    group('Report type *', kind),
    group('Item name *', title),
    group('Description', description),
    group('Location', location),
    group('Your contact', contact, 'Kept private. Only signed-in students who agree to a privacy note can see it.'),
  );

  // Optional photo: shrunk on the phone, previewed, then sent with the post.
  let imageData = null;
  const photo = document.createElement('input');
  photo.type = 'file';
  photo.accept = 'image/jpeg,image/png,image/webp,image/*';
  photo.name = 'photo';
  const preview = el('div', 'photo-preview hidden');
  const previewImg = document.createElement('img');
  previewImg.alt = 'Preview of your photo';
  const removePhoto = el('button', 'btn small danger', 'Remove photo');
  removePhoto.type = 'button';
  preview.append(previewImg, removePhoto);

  function clearPhoto() {
    imageData = null;
    photo.value = '';
    previewImg.removeAttribute('src');
    preview.classList.add('hidden');
  }
  photo.addEventListener('change', async () => {
    const file = photo.files && photo.files[0];
    if (!file) return clearPhoto();
    try {
      imageData = await resizeImage(file);
      previewImg.src = imageData;
      preview.classList.remove('hidden');
    } catch (err) {
      clearPhoto();
      ctx.toast(err.message, true);
    }
  });
  removePhoto.addEventListener('click', clearPhoto);
  form.addEventListener('reset', clearPhoto);

  const photoGroup = group('Photo (optional)', photo, 'A clear photo helps the owner recognise the item. JPG, PNG or WEBP. It is shrunk before uploading.');
  photoGroup.appendChild(preview);
  form.appendChild(photoGroup);

  const consentLabel = el('label', 'check');
  const consent = document.createElement('input');
  consent.type = 'checkbox';
  consent.required = true;
  consentLabel.append(consent, document.createTextNode('I agree to share my contact detail with signed-in students who agree to the privacy note.'));
  form.appendChild(consentLabel);

  const actions = el('div', 'form-actions');
  const cancel = el('button', 'btn', 'Cancel');
  cancel.type = 'button';
  cancel.addEventListener('click', () => ctx.showModule('browse'));
  const submit = el('button', 'btn primary', 'Post item');
  submit.type = 'submit';
  actions.append(cancel, submit);
  form.appendChild(actions);
  page.appendChild(form);

  const info = el('aside', 'info-card');
  info.appendChild(el('h2', '', 'Before you post'));
  const list = el('ul');
  list.append(
    tip('Be specific. ', 'Color, brand, size and any marks help smart matching find the right person.'),
    tip('Your contact stays private. ', 'It is shown only to signed-in students who agree to a privacy note.'),
    tip('Posts last 30 days. ', 'Every post and its photo are deleted automatically after 30 days. Returned items stay in Success stories for 90 days.'),
    tip('Got it back? ', 'Press Mark as returned on your post in Browse. It moves to Success stories.'),
    tip('You stay in control. ', 'Delete your post any time from Browse.'),
    tip('No internet? ', 'Your post is saved on this device and sent when you reconnect.'),
  );
  info.appendChild(list);
  page.appendChild(info);

  root.appendChild(page);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!ctx.getSession()) {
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
      image: imageData,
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
        window.scrollTo({ top: 0 });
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
