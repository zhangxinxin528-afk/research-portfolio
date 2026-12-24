import { setupProviderForm } from './api-providers.js';
import { setupAIChat } from './ai-ui.js';

async function nativeRequest(path, body, signal) {
  const response = await fetch(path, { signal, ...(body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error?.message ?? `Request failed (${response.status})`), { actions: data.actions ?? [] });
  return data;
}
export function setupWorkbenchAssistant({ request, onUpdate }) {
  const $ = selector => document.querySelector(selector), dialog = $('#ai-assistant');
  if (!dialog) return;
  let client, chat;
  const provider = setupProviderForm($('#ai-settings-form'));
  const native = { apiState: () => nativeRequest('/api/settings'), configureApi: body => nativeRequest('/api/settings', body),
    chat: (body, { signal }) => nativeRequest('/api/chat', body, signal), applyProposal: id => nativeRequest('/api/design/apply', { id }) };
  async function initialize() {
    client ??= globalThis.auraRequest
      ? (await import('./browser-assistant.js')).getBrowserAssistant({ request, capabilities: globalThis.auraBrowserCapabilities }) : native;
    if (!chat) chat = setupAIChat({ form: $('#ai-chat-form'), prompt: $('#ai-prompt'), send: $('#ai-send'), stop: $('#ai-stop'),
      messages: $('#ai-messages'), status: $('#ai-status'), client, onUpdate,
      onProposal: proposal => {
        const card = document.createElement('div'); card.className = 'ai-message';
        const note = document.createElement('p'); note.textContent = `${proposal.project?.name ?? 'Design proposal'} · not calculated`;
        const apply = document.createElement('button'); apply.textContent = 'Use Design'; apply.disabled = !proposal.canApply;
        apply.addEventListener('click', async () => { apply.disabled = true; try { await client.applyProposal(proposal.id); await onUpdate(); note.textContent = 'Design applied. Review specifications before running.'; } catch (error) { note.textContent = error.message; apply.disabled = false; } });
        card.append(note, apply); $('#ai-messages').append(card);
      } });
    const settings = await client.apiState(); provider.load(settings);
    $('#ai-api-settings').open = !settings.ready;
    $('#ai-key-note').textContent = globalThis.auraRequest
      ? 'Your key stays in this page’s memory. Reconnect after refresh. Requests go directly to your provider, which must allow browser CORS.'
      : 'Your key stays in server memory until restart. Requests go to your chosen provider.';
    $('#ai-status').textContent = settings.ready ? `Connected · ${settings.model}` : 'Connect your own model, then describe a change to this project.';
  }
  $('#open-ai-assistant').addEventListener('click', async () => { dialog.showModal(); try { await initialize(); $('#ai-prompt').focus(); } catch (error) { $('#ai-status').textContent = error.message; } });
  $('#close-ai-assistant').addEventListener('click', () => dialog.close());
  $('#ai-settings-form').addEventListener('submit', async event => {
    event.preventDefault();
    try { const state = await client.configureApi(provider.value()); $('#api-key').value = ''; provider.load(state); $('#ai-api-settings').open = !state.ready;
      $('#ai-settings-status').textContent = ''; $('#ai-status').textContent = state.ready ? `Connected · ${state.model}` : 'Add a key for this provider.'; }
    catch (error) { $('#ai-settings-status').textContent = error.message; }
  });
}
