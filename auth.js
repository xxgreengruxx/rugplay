// ============================================================
// auth.js  – Handles sign-in, sign-out, session display, and
//            the auth modal that appears on every page.
// ============================================================

import { sb, ensureProfile, currentProfile, fmt } from './supabaseClient.js';

// ── DOM refs populated per-page ──────────────────────────────
const modal   = document.getElementById('auth-modal');
const overlay = document.getElementById('auth-overlay');

// ── Toast helper (global) ────────────────────────────────────
export function toast(msg, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const icons = { success: '✓', error: '✕', info: 'ℹ', warning: '⚠' };
  el.innerHTML = `<span>${icons[type] || ''}</span><span>${msg}</span>`;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}
window.toast = toast;

// ── Open / close modal ───────────────────────────────────────
export function openAuthModal() {
  overlay?.classList.add('open');
}
export function closeAuthModal() {
  overlay?.classList.remove('open');
}
window.openAuthModal  = openAuthModal;
window.closeAuthModal = closeAuthModal;

// ── Sign in with Google ──────────────────────────────────────
export async function signInGoogle() {
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin + '/index.html' },
  });
  if (error) toast('Sign-in failed: ' + error.message, 'error');
}
window.signInGoogle = signInGoogle;

// ── Sign in with email / password (demo) ────────────────────
export async function signInEmail(email, password) {
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) { toast(error.message, 'error'); return false; }
  await ensureProfile(data.user);
  closeAuthModal();
  toast('Signed in!', 'success');
  await updateNavUI();
  return true;
}
window.signInEmail = signInEmail;

// ── Register with email / password ──────────────────────────
export async function signUp(email, password, username) {
  const { data, error } = await sb.auth.signUp({ email, password });
  if (error) { toast(error.message, 'error'); return false; }

  if (data.user) {
    // Create profile with custom username
    await sb.from('users').upsert({
      id: data.user.id,
      username: username || email.split('@')[0],
      balance: 10000,
    });
  }
  toast('Account created! Check your email to confirm.', 'success');
  closeAuthModal();
  return true;
}
window.signUp = signUp;

// ── Sign out ─────────────────────────────────────────────────
export async function signOut() {
  await sb.auth.signOut();
  toast('Signed out.', 'info');
  await updateNavUI();
}
window.signOut = signOut;

// ── Update the nav bar UI based on current session ──────────
export async function updateNavUI() {
  const balanceEl  = document.getElementById('nav-balance-val');
  const userBtnEl  = document.getElementById('nav-user-btn');
  const loginBtnEl = document.getElementById('nav-login-btn');

  const profile = await currentProfile();

  if (profile) {
    if (balanceEl)  balanceEl.textContent = fmt(profile.balance);
    if (userBtnEl)  {
      userBtnEl.style.display = 'flex';
      const nameEl = document.getElementById('nav-username');
      if (nameEl) nameEl.textContent = profile.username;
    }
    if (loginBtnEl) loginBtnEl.style.display = 'none';
  } else {
    if (balanceEl)  balanceEl.textContent = '—';
    if (userBtnEl)  userBtnEl.style.display = 'none';
    if (loginBtnEl) loginBtnEl.style.display = 'flex';
  }
}

// ── Auth state change listener ───────────────────────────────
sb.auth.onAuthStateChange(async (event, session) => {
  if (event === 'SIGNED_IN' && session?.user) {
    await ensureProfile(session.user);
  }
  await updateNavUI();
});

// ── Wire up modal form on DOMContentLoaded ───────────────────
document.addEventListener('DOMContentLoaded', async () => {
  await updateNavUI();

  // Close on overlay click
  overlay?.addEventListener('click', (e) => {
    if (e.target === overlay) closeAuthModal();
  });

  // Tab toggle sign-in / sign-up
  const tabs = document.querySelectorAll('.auth-tab');
  const forms = { signin: document.getElementById('signin-form'), signup: document.getElementById('signup-form') };

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const target = tab.dataset.target;
      Object.keys(forms).forEach(k => {
        if (forms[k]) forms[k].style.display = k === target ? 'block' : 'none';
      });
    });
  });

  // Sign-in form
  document.getElementById('signin-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email    = document.getElementById('signin-email').value.trim();
    const password = document.getElementById('signin-password').value;
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'Signing in…';
    await signInEmail(email, password);
    btn.disabled = false; btn.textContent = 'Sign In';
  });

  // Sign-up form
  document.getElementById('signup-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email    = document.getElementById('signup-email').value.trim();
    const password = document.getElementById('signup-password').value;
    const username = document.getElementById('signup-username').value.trim();
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'Creating…';
    await signUp(email, password, username);
    btn.disabled = false; btn.textContent = 'Create Account';
  });
});
