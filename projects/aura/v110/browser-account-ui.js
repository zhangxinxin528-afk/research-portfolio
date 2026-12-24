import { createBrowserAccount } from './browser-account.js';

export function setupBrowserAccount({ document = globalThis.document, account = createBrowserAccount() } = {}) {
  const $ = selector => document.querySelector(selector);
  const dialog = $('#account-dialog'), form = $('#account-form');
  const email = $('#email'), password = $('#password'), submit = $('#account-submit');
  const description = $('#account-description'), status = $('#account-status');
  const signedIn = $('#signed-in'), signOut = $('#sign-out');
  const modes = document.createElement('p'); modes.className = 'hint';
  const links = new Map();
  let mode = 'signin', busy = true;
  // Keep messages visible after signing in and when accounts are disabled.
  dialog.querySelector('.dialog-heading').after(description, status);
  form.append(modes);
  for (const [name, title] of [['signin', 'Sign in'], ['signup', 'Create account'], ['recover', 'Forgot password?']]) {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = title;
    button.addEventListener('click', () => { mode = name; password.value = ''; status.textContent = ''; render(); });
    links.set(name, button); modes.append(button, document.createTextNode(' '));
  }
  function render() {
    const state = account.getState(), resetting = state.recovery;
    const labels = { signin: 'Sign in', signup: 'Create account', recover: 'Send reset link', reset: 'Update password' };
    if (resetting) mode = 'reset';
    else if (mode === 'reset') mode = 'signin';
    form.hidden = !state.configured || Boolean(state.user && !resetting);
    signedIn.hidden = !state.user || resetting;
    $('#signed-in-email').textContent = state.user?.email || '';
    description.textContent = !state.configured ? 'Accounts are not configured on this site.'
      : state.user && !resetting ? 'Signed in. Projects are stored locally; cloud sync is not available yet.'
      : mode === 'reset' ? 'Choose a new password.'
      : mode === 'signup' ? 'Create an account, then confirm your email.'
      : mode === 'recover' ? 'We will email you a password reset link.' : 'Sign in with your email.';
    email.closest('label').hidden = mode === 'reset'; email.required = mode !== 'reset';
    password.closest('label').hidden = mode === 'recover'; password.required = mode !== 'recover';
    password.autocomplete = mode === 'signin' ? 'current-password' : 'new-password';
    password.minLength = mode === 'signin' ? 1 : 8;
    submit.textContent = labels[mode]; submit.disabled = busy; signOut.disabled = busy;
    modes.hidden = resetting;
    for (const [name, link] of links) { link.hidden = name === mode; link.disabled = busy; }
  }
  account.subscribe(state => { status.textContent = state.error; render(); });
  $('#account').addEventListener('click', () => { render(); dialog.showModal(); });
  form.addEventListener('submit', async event => {
    event.preventDefault(); busy = true; status.textContent = ''; render();
    try {
      const result = mode === 'signin' ? await account.signIn(email.value, password.value)
        : mode === 'signup' ? await account.signUp(email.value, password.value)
        : mode === 'recover' ? await account.recover(email.value) : await account.updatePassword(password.value);
      status.textContent = result.message || '';
    } catch (failure) { status.textContent = failure.message; }
    finally { password.value = ''; busy = false; render(); }
  });
  signOut.addEventListener('click', async () => {
    busy = true; render();
    try { await account.signOut(); status.textContent = 'Signed out.'; }
    catch { status.textContent = 'Signed out on this device. The server could not be reached.'; }
    finally { busy = false; mode = 'signin'; render(); }
  });
  account.ready.then(state => {
    busy = false; render();
    if (state.callback) {
      const intro = $('#brand-intro');
      if (intro) { intro.querySelector('button')?.click(); intro.remove(); $('#app-shell').inert = false; }
      dialog.showModal();
    }
  });
  globalThis.auraBrowserAccount = account;
  return account;
}
