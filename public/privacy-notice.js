// DATA PRIVACY NOTICE pop-up (Module 7, based on the Data Privacy Act of 2012, RA 10173).
// It opens before every Google sign-in. The person must tick the box before the sign-in button works.
// To change the wording, edit the NOTICE list below. Nothing else needs to change.

const NOTICE = {
  title: 'FindIt Data Privacy Notice',
  intro: 'Please read this notice before signing in to FindIt with your Google account.',
  version: 'Notice version 1.2',
  sections: [
    {
      heading: '1. Information collected',
      text:
        'When you sign in, FindIt gets your name and email address from your Google account. ' +
        'It does not ask for or keep a password, because Google handles the sign-in. ' +
        'When you post an item, FindIt also saves the details you enter: the item title, description, location, your contact details, and a photo if you add one. ' +
        'If you mark an item as returned, FindIt also saves the date and an optional short note that you write.',
    },
    {
      heading: '2. Why the information is used',
      text: 'Your information is used for FindIt-related purposes, including:',
      items: [
        'creating and managing your user account;',
        'identifying registered members of the FindIt community;',
        'enabling you to post, search for, and report lost or found items;',
        'supporting item-claim and return coordination; and',
        'maintaining the operation and security of the platform, including limiting spam.',
      ],
    },
    {
      heading: '3. Access and sharing',
      text:
        'Account information may be accessed by authorized FindIt project administrators when needed to operate, maintain, or support the platform. ' +
        'Posts, including photos, are visible to anyone who opens FindIt. ' +
        'When you mark an item as returned, its title, photo, your optional note and the return date are shown to everyone in Success stories. Your name and contact details are never shown there. ' +
        'Contact details are shown only to signed-in users who agree to a privacy note first. ' +
        'Item descriptions are also sent to Google Gemini to create search matches. ' +
        'Do not include unnecessary personal or sensitive information in a post.',
    },
    {
      heading: '4. Storage and protection',
      text:
        'Information is stored in the FindIt database (Supabase). Access to information should be limited to authorized persons, ' +
        'and the project should apply appropriate organizational, physical, and technical safeguards. ' +
        'No online system can be guaranteed to be completely risk-free.',
    },
    {
      heading: '5. Retention and your privacy rights',
      text:
        'Posts, including their photos, are deleted automatically 30 days after they are posted. ' +
        'Items marked as returned move to Success stories and are deleted automatically, with their photos, 90 days after they are marked as returned. ' +
        'Other information, such as the Google account details used for sign-in, will be retained while it is needed for account operation, legitimate platform purposes, or applicable record requirements. ' +
        'You can also delete your own posts at any time using the Delete my post button, and remove your own success story using the Remove my story button. ' +
        'You may contact the FindIt project administrator through the official project contact channel to ask about access to or correction of your information, ' +
        'or to raise a privacy concern or request concerning your account. Requests will be assessed in accordance with applicable requirements.',
    },
    {
      heading: '6. Your choice',
      text:
        'By ticking the box and continuing, you acknowledge this notice and consent to the processing described above for FindIt sign-in and platform purposes. ' +
        'If you do not agree, you may close this notice and choose not to sign in.',
    },
  ],
  agree: 'I have read and understood this notice, and I agree to the processing of my personal data.',
};

let overlay = null;
let lastFocus = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function closePrivacyNotice() {
  if (!overlay) return;
  document.removeEventListener('keydown', onKey);
  overlay.remove();
  overlay = null;
  document.body.classList.remove('modal-open');
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}

function onKey(event) {
  if (event.key === 'Escape') {
    closePrivacyNotice();
    return;
  }
  if (event.key !== 'Tab' || !overlay) return;
  // keep keyboard focus inside the pop-up
  const focusable = overlay.querySelectorAll('input, button:not(:disabled), [tabindex="0"]');
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

// openPrivacyNotice({ onAgree })  -> asks for agreement, then calls onAgree()
// openPrivacyNotice({})           -> read-only (used by the footer link)
export function openPrivacyNotice({ onAgree } = {}) {
  if (overlay) return;
  lastFocus = document.activeElement;

  overlay = el('div', 'modal-overlay');
  const box = el('div', 'modal-box');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-labelledby', 'privacy-title');

  const head = el('div', 'modal-head');
  const title = el('h2', '', NOTICE.title);
  title.id = 'privacy-title';
  head.append(title);

  const body = el('div', 'modal-body');
  body.tabIndex = 0; // lets keyboard users scroll the text
  body.append(el('p', 'modal-intro', NOTICE.intro));
  body.append(el('p', 'modal-version', NOTICE.version));
  NOTICE.sections.forEach((section) => {
    body.append(el('h3', '', section.heading));
    if (section.text) body.append(el('p', '', section.text));
    if (section.items) {
      const list = el('ul');
      section.items.forEach((text) => list.append(el('li', '', text)));
      body.append(list);
    }
  });

  const foot = el('div', 'modal-foot');
  const actions = el('div', 'modal-actions');

  if (onAgree) {
    const label = el('label', 'modal-agree');
    const box1 = document.createElement('input');
    box1.type = 'checkbox';
    box1.id = 'privacy-agree';
    label.append(box1, el('span', '', NOTICE.agree));

    const cancel = el('button', 'btn', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', closePrivacyNotice);

    const go = el('button', 'btn primary', 'Agree and sign in with Google');
    go.type = 'button';
    go.disabled = true;
    box1.addEventListener('change', () => (go.disabled = !box1.checked));
    go.addEventListener('click', () => {
      if (!box1.checked) return;
      closePrivacyNotice();
      onAgree();
    });

    foot.append(label);
    actions.append(cancel, go);
    foot.append(actions);
  } else {
    const close = el('button', 'btn primary', 'Close');
    close.type = 'button';
    close.addEventListener('click', closePrivacyNotice);
    actions.append(close);
    foot.append(actions);
  }

  box.append(head, body, foot);
  overlay.append(box);
  // clicking the dark area outside the box closes it (same as Cancel)
  overlay.addEventListener('mousedown', (event) => {
    if (event.target === overlay) closePrivacyNotice();
  });
  document.body.append(overlay);
  document.body.classList.add('modal-open');
  document.addEventListener('keydown', onKey);
  (onAgree ? overlay.querySelector('#privacy-agree') : overlay.querySelector('.btn')).focus();
}
