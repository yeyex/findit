// APP SHELL (Module 4). It does only four jobs:
//   1. sign-in / sign-out (Module 7, Google OIDC through Supabase)
//   2. load one micro-frontend at a time ("browse", "post" or "stories") into #outlet
//   3. register the service worker (Module 5)
//   4. show the offline banner and toasts
// The micro-frontends live in /modules/ and never import each other.
import { createClient } from '/vendor/supabase.js';

const MODULES = {
  browse: '/modules/browse.js',
  post: '/modules/post.js',
  stories: '/modules/stories.js',
};

const outlet = document.getElementById('outlet');
const authBtn = document.getElementById('auth-btn');
const userLabel = document.getElementById('user-label');
const banner = document.getElementById('offline-banner');
const toastEl = document.getElementById('toast');

let supabase = null;
let session = null;
let current = null; // { name, mod }
let toastTimer;

// ---- toast ----
function toast(message, isError = false) {
  toastEl.textContent = message;
  toastEl.classList.toggle('error', isError);
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 5000);
}

// ---- what every micro-frontend receives ----
const ctx = {
  toast,
  isOnline: () => navigator.onLine,
  getSession: () => session,
  getToken: () => (session ? session.access_token : null),
  signIn: () => signIn(),
  showModule: (name) => showModule(name),
};

// ---- micro-frontend loader ----
async function showModule(name) {
  if (!MODULES[name]) return;
  if (current && current.name === name) return;
  if (current && current.mod.unmount) current.mod.unmount();
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.module === name));
  outlet.textContent = 'Loading…';
  try {
    const mod = await import(MODULES[name]); // loaded only when needed
    outlet.textContent = '';
    mod.mount(outlet, ctx);
    current = { name, mod };
  } catch (err) {
    console.error(err);
    outlet.textContent = 'Could not load this screen. Check your connection and try again.';
    current = null;
  }
}

document.querySelectorAll('[data-module]').forEach((link) => {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    showModule(link.dataset.module);
    window.scrollTo({ top: 0 });
  });
});

// ---- sign-in ----
// Every sign-in attempt (button, Show contact, Post) first shows the Data Privacy Notice.
function signIn() {
  if (!supabase) return toast('Sign-in is not ready yet.', true);
  if (!navigator.onLine) return toast('You need internet to sign in.', true);
  showNotice({ onAgree: goToGoogle });
}

// The notice is loaded only when needed, so if it ever fails to load the rest of the app keeps working.
async function showNotice(options) {
  try {
    const mod = await import('/privacy-notice.js');
    mod.openPrivacyNotice(options);
  } catch (err) {
    console.error(err);
    toast('Could not open the privacy notice. Refresh the page and try again.', true);
  }
}

async function goToGoogle() {
  await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } });
}

// Footer link "Data privacy notice" (works even if an older saved copy of the page has no such link).
document.addEventListener('click', (event) => {
  const link = event.target.closest && event.target.closest('#privacy-link');
  if (!link) return;
  event.preventDefault();
  showNotice({});
});

async function signOut() {
  await supabase.auth.signOut();
  await FindItDB.setKV('token', null);
}

authBtn.addEventListener('click', () => (session ? signOut() : signIn()));

function renderAuth() {
  if (session) {
    userLabel.textContent = session.user.email || 'Signed in';
    authBtn.textContent = 'Sign out';
  } else {
    userLabel.textContent = '';
    authBtn.textContent = 'Sign in with Google';
  }
}

async function onSession(newSession) {
  session = newSession;
  // The service worker can't see the page's login, so we leave the token in IndexedDB for it.
  await FindItDB.setKV('token', session ? session.access_token : null);
  renderAuth();
  window.dispatchEvent(new CustomEvent('findit:auth-changed'));
  if (session && navigator.onLine) flushOutbox();
}

// ---- offline posting helpers ----
async function flushOutbox() {
  try {
    const result = await FindItDB.flushOutbox();
    if (result.sent) {
      toast(`Sent ${result.sent} post${result.sent > 1 ? 's' : ''} that you made offline.`);
      window.dispatchEvent(new CustomEvent('findit:outbox-flushed'));
    }
  } catch (err) {
    console.warn('Outbox will retry later:', err.message);
  }
}

// ---- online / offline banner ----
function updateOnlineState() {
  banner.classList.toggle('hidden', navigator.onLine);
  if (navigator.onLine) flushOutbox(); // backup for browsers without Background Sync
}
window.addEventListener('online', updateOnlineState);
window.addEventListener('offline', updateOnlineState);

// ---- service worker (Module 5) ----
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Service worker failed:', err));
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'outbox-flushed') {
      toast('Your offline post was sent.');
      window.dispatchEvent(new CustomEvent('findit:outbox-flushed'));
    }
  });
}

// ---- start ----
async function start() {
  updateOnlineState();
  showModule('browse');
  try {
    const res = await fetch('/api/config');
    const config = await res.json();
    if (!config.supabaseUrl || !config.supabaseAnonKey) throw new Error('not configured');
    supabase = createClient(config.supabaseUrl, config.supabaseAnonKey);
    supabase.auth.onAuthStateChange((_event, newSession) => onSession(newSession));
    const { data } = await supabase.auth.getSession();
    await onSession(data.session);
  } catch (err) {
    console.warn('Sign-in unavailable (offline or not set up):', err.message);
    renderAuth();
  }
}
start();
