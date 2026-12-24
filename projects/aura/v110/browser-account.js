// Supabase Auth REST contract: https://github.com/supabase/auth/blob/master/openapi.yaml
import { browserAccountConfig } from './browser-account-config.js';

const callbackKeys = ['code', 'access_token', 'refresh_token', 'token_type', 'expires_in', 'expires_at', 'error', 'error_code', 'error_description', 'type'];
const base64url = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const read = (storage, key) => { try { return JSON.parse(storage.getItem(key)); } catch { return null; } };

export function createBrowserAccount({
  config = browserAccountConfig, fetch: transport = globalThis.fetch,
  storage = globalThis.sessionStorage, flowStorage = globalThis.localStorage,
  location = globalThis.location, history = globalThis.history,
  crypto = globalThis.crypto, now = () => Date.now(),
  setTimeout = globalThis.setTimeout, clearTimeout = globalThis.clearTimeout,
} = {}) {
  // Remove callback credentials before initialization can make any requests.
  const url = new URL(location.href), fragment = new URLSearchParams(url.hash.slice(1));
  const callback = { code: url.searchParams.get('code'), error: ['error', 'error_code', 'error_description'].some(key => url.searchParams.has(key) || fragment.has(key)), implicit: ['access_token', 'refresh_token'].some(key => fragment.has(key) || url.searchParams.has(key)) };
  const hasCallback = callbackKeys.some(key => url.searchParams.has(key) || fragment.has(key));
  if (hasCallback) {
    for (const key of callbackKeys) { url.searchParams.delete(key); fragment.delete(key); }
    url.hash = fragment.toString();
    history.replaceState(history.state, '', url.href);
  }
  const redirect = new URL(url); redirect.search = '?chat'; redirect.hash = '';
  let configured = false, configError = '';
  if (config.enabled) {
    try {
      const origin = new URL(config.supabaseUrl);
      if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey)) throw new Error();
      configured = true;
    } catch { configError = 'Accounts are not configured correctly on this site.'; }
  }
  const prefix = `luna-account-v1:${configured ? new URL(config.supabaseUrl).host : 'disabled'}`;
  const sessionKey = `${prefix}:session`, flowKey = `${prefix}:pkce`;
  let session = null, user = null, recovery = false, timer, refreshPending;
  let error = configError, generation = 0;
  const listeners = new Set();
  const state = () => ({ configured, user: user ? { id: user.id, email: user.email } : null, recovery, error, callback: hasCallback, scope: user ? `user:${user.id}` : 'guest' });
  const emit = () => { for (const listener of listeners) listener(state()); };
  function clearSession() {
    generation++; clearTimeout(timer); session = null; user = null; recovery = false;
    storage.removeItem(sessionKey); emit();
  }
  async function request(path, { method = 'POST', body, token } = {}) {
    if (!configured) throw new Error(configError || 'Accounts are not configured on this site.');
    const headers = { apikey: config.publishableKey, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await transport(`${config.supabaseUrl.replace(/\/$/, '')}/auth/v1${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
    }).catch(() => { throw new Error('Account service could not be reached. Try again.'); });
    const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
    if (!response.ok) {
      const messages = { invalid_credentials: 'Email or password is incorrect.', email_not_confirmed: 'Confirm your email before signing in.', email_address_not_authorized: 'Email delivery is restricted on this site. The site owner needs to configure SMTP.', email_address_invalid: 'Enter a valid email address.', weak_password: 'Choose a stronger password.', over_email_send_rate_limit: 'Too many emails requested. Try again later.', email_rate_limit_exceeded: 'Too many emails requested. Try again later.', over_request_rate_limit: 'Too many requests. Try again later.', otp_expired: 'This email link has expired. Request a new one.', flow_state_expired: 'This email link has expired. Request a new one.', bad_code_verifier: 'Open the email link in the browser that requested it.' };
      const failure = new Error(messages[data.error_code] || `Account request failed (${response.status}). Please try again.`);
      failure.status = response.status; throw failure;
    }
    return data;
  }
  function scheduleRefresh() {
    clearTimeout(timer);
    timer = setTimeout(() => refresh().catch(failure => { error = failure.message; emit(); }), Math.min(2147483647, Math.max(1000, session.expires_at * 1000 - now() - 60000)));
    timer?.unref?.();
  }
  async function accept(tokens, isRecovery = false, expectedGeneration = generation) {
    if (typeof tokens.access_token !== 'string' || typeof tokens.refresh_token !== 'string') throw new Error('No valid session was returned. Please sign in again.');
    const currentUser = await request('/user', { method: 'GET', token: tokens.access_token });
    if (!currentUser.id || !currentUser.email) throw new Error('Your account could not be verified. Please sign in again.');
    if (generation !== expectedGeneration) return state();
    session = { access_token: tokens.access_token, refresh_token: tokens.refresh_token, expires_at: Number(tokens.expires_at) || now() / 1000 + Number(tokens.expires_in || 3600), recovery: isRecovery };
    user = currentUser; recovery = isRecovery; error = '';
    storage.setItem(sessionKey, JSON.stringify(session)); scheduleRefresh(); emit(); return state();
  }
  function refresh() {
    if (!session) return Promise.reject(new Error('Please sign in again.'));
    if (refreshPending) return refreshPending;
    const version = generation, token = session.refresh_token, isRecovery = recovery;
    refreshPending = request('/token?grant_type=refresh_token', { body: { refresh_token: token } })
      .then(tokens => accept(tokens, isRecovery, version))
      .catch(failure => { if (version === generation) clearSession(); throw failure; })
      .finally(() => { refreshPending = null; });
    return refreshPending;
  }
  async function pkce(kind) {
    if (!configured) throw new Error(configError || 'Accounts are not configured on this site.');
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    flowStorage.setItem(flowKey, JSON.stringify({ verifier, kind, createdAt: now() }));
    return { code_challenge: challenge, code_challenge_method: 's256' };
  }
  async function initialize() {
    if (!configured) return state();
    try {
      if (callback.error || callback.implicit) throw new Error(callback.implicit ? 'Request a new email link and open it in this browser.' : 'This email link could not be verified. Request a new one.');
      if (callback.code) {
        const flow = read(flowStorage, flowKey); flowStorage.removeItem(flowKey);
        if (!flow?.verifier || now() - flow.createdAt > 24 * 60 * 60 * 1000) throw new Error('Open the email link in the browser that requested it, or request a new link.');
        const tokens = await request('/token?grant_type=pkce', { body: { auth_code: callback.code, code_verifier: flow.verifier } });
        return await accept(tokens, flow.kind === 'recovery');
      }
      const saved = read(storage, sessionKey);
      if (saved?.access_token && saved?.refresh_token) {
        if (saved.expires_at * 1000 <= now() + 60000) {
          const tokens = await request('/token?grant_type=refresh_token', { body: { refresh_token: saved.refresh_token } });
          return await accept(tokens, saved.recovery === true);
        }
        return await accept(saved, saved.recovery === true);
      }
    } catch (failure) { clearSession(); error = failure.message; emit(); }
    return state();
  }
  const ready = initialize();
  return {
    ready, getState: state,
    subscribe(listener) { listeners.add(listener); listener(state()); return () => listeners.delete(listener); },
    storageKey(name) { return `luna-user-v1:${configured ? new URL(config.supabaseUrl).host : 'disabled'}:${state().scope}:${name}`; },
    async signIn(email, password) {
      await ready; clearSession();
      const version = generation;
      return accept(await request('/token?grant_type=password', { body: { email: email.trim(), password } }), false, version);
    },
    async signUp(email, password) {
      await ready;
      const version = generation;
      const challenge = await pkce('signup');
      const tokens = await request(`/signup?redirect_to=${encodeURIComponent(redirect.href)}`, { body: { email: email.trim(), password, ...challenge } });
      if (tokens.access_token) { flowStorage.removeItem(flowKey); return accept(tokens, false, version); }
      return { message: 'Check your email to confirm your account. Open the link in this browser.' };
    },
    async recover(email) {
      await ready;
      const challenge = await pkce('recovery');
      await request(`/recover?redirect_to=${encodeURIComponent(redirect.href)}`, { body: { email: email.trim(), ...challenge } });
      return { message: 'If an account exists, a reset link will be emailed. Open it in this browser.' };
    },
    async updatePassword(password) {
      await ready;
      if (!user || !recovery) throw new Error('Open a password reset link first.');
      if (session.expires_at * 1000 <= now() + 60000) await refresh();
      await request('/user', { method: 'PUT', token: session.access_token, body: { password } });
      const tokens = session;
      await accept(tokens, false);
      return { message: 'Password updated. You are signed in.' };
    },
    async signOut() {
      await ready;
      const token = session?.access_token;
      clearSession(); flowStorage.removeItem(flowKey);
      if (token) await request('/logout?scope=local', { token });
      return state();
    },
    refresh,
    dispose() { clearTimeout(timer); listeners.clear(); },
  };
}
