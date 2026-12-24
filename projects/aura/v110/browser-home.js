import { setupBrowserAccount } from './browser-account-ui.js';
import { setupLanguageToggle } from './workbench-language.js';
import { setupProviderForm } from './api-providers.js';
import { createBrowserRuntime, browserCapabilities } from './browser-runtime.js';
import { getBrowserAssistant } from './browser-assistant.js';
import { setupAIChat } from './ai-ui.js';

setupBrowserAccount();
const $ = selector => document.querySelector(selector);

$('.eyebrow').textContent = 'AURA · lunaV0.1 MIGRATION PREVIEW';
$('#prompt').placeholder = 'Describe a process, or ask AI to edit and run your current project…';
const migration = await (await fetch('./migration.json')).json();
if (migration.releaseState === 'local-validation') $('.eyebrow').textContent = 'AURA · LOCAL ENGINE VALIDATION';
else if (migration.engineAssetsEnabled) $('.eyebrow').textContent = `AURA · ${migration.release}`;
const runtime = createBrowserRuntime({ initialTemplate: null });
const client = getBrowserAssistant({ request: runtime.request, capabilities: browserCapabilities });
const provider = setupProviderForm($('#settings-form'));
$('#api-key-note').textContent = 'Your key stays in this page’s memory. Reconnect after refresh or opening the editor. Model requests go directly to your provider, which must allow browser CORS. Projects stay in this browser.';
const external = $('.agent-settings'), summary = document.createElement('summary'); summary.textContent = 'External AI';
const externalNote = document.createElement('p'); externalNote.className = 'hint'; externalNote.textContent = 'Connect your model here, or use a browser-capable agent with the simulator tool contract. Computation stays in your browser. This static site has no external HTTP calculation endpoint.';
const skillsLink = document.createElement('a'); skillsLink.href = './skills/aura-engineering-skills.json'; skillsLink.download = 'aura-engineering-skills.json'; skillsLink.textContent = 'Download Skills';
const toolsLink = document.createElement('a'); toolsLink.href = './skills/aura-browser-tools.json'; toolsLink.target = '_blank'; toolsLink.rel = 'noopener'; toolsLink.textContent = 'Tool contract';
const separator = document.createElement('span'); separator.textContent = ' · ';
external.replaceChildren(summary, externalNote, skillsLink, separator, toolsLink);
let chat;
function connectChat() {
  if (chat) return;
  const stop = document.createElement('button'); stop.type = 'button'; stop.textContent = 'Stop AI'; stop.hidden = true; $('#chat-status').before(stop);
  chat = setupAIChat({ form: $('#chat-form'), prompt: $('#prompt'), send: $('#send'), stop,
    messages: $('#messages'), status: $('#chat-status'), client,
    onProposal: proposal => {
      const card = document.createElement('div'); card.className = 'proposal';
      const note = document.createElement('p'); note.textContent = `${proposal.project?.name ?? 'Design proposal'} · not calculated`;
      const apply = document.createElement('button'); apply.className = 'primary'; apply.textContent = 'Use Design'; apply.disabled = !proposal.canApply;
      apply.addEventListener('click', async () => { apply.disabled = true; try { await client.applyProposal(proposal.id); location.href = './simulator.html'; } catch (error) { note.textContent = error.message; apply.disabled = false; } });
      card.append(note, apply); $('#messages').append(card);
    } });
}

function message(role, content) {
  document.body.classList.add('has-chat');
  const item = document.createElement('div'); item.className = `message ${role}`; item.textContent = content;
  $('#messages').append(item); item.scrollIntoView({ block: 'end' }); return item;
}
function templateLinks(parent) {
  for (const { id, title } of migration.templates ?? []) {
    const link = document.createElement('a'); link.className = 'simulator-link';
    link.href = `./simulator.html?template=${id}`; link.textContent = title; parent.append(link);
  }
}
$('#chat-form').addEventListener('submit', event => {
  if (client.apiState().ready) { document.body.classList.add('has-chat'); return; }
  event.preventDefault(); const prompt = $('#prompt').value.trim(); if (!prompt) return;
  message('user', prompt); $('#prompt').value = '';
  let reply = 'Local guide (not AI): Choose a supported template below. This guide answers fixed questions about capabilities and project storage; it does not design a new chemical process.';
  if (/save|export|import|project/i.test(prompt)) reply = 'Local guide (not AI): Your project stays in this browser. Use Project → Export to keep a JSON copy, and Project → Import to open it again. This static preview does not synchronize projects across devices.';
  else if (/support|model|capabil|pending|scope/i.test(prompt)) reply = `Local guide (not AI): ${migration.notes} Release: ${migration.release}. See the migration manifest for supported and pending capabilities.`;
  const response = message('notice', reply);
  if (/support|model|capabil|pending|scope/i.test(prompt)) {
    const link = document.createElement('a'); link.href = './migration.json'; link.target = '_blank'; link.rel = 'noopener'; link.textContent = 'View migration scope'; response.append(document.createElement('br'), link);
  } else if (!/save|export|import|project/i.test(prompt)) templateLinks(response);
  $('#chat-status').textContent = 'Connect a model in API Settings to let AI operate your project.';
});
$('#prompt').addEventListener('keydown', event => { if (!chat && event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); $('#chat-form').requestSubmit(); } });
$('#api-settings').addEventListener('click', () => { provider.load(client.apiState()); $('#settings-status').textContent = ''; $('#settings-dialog').showModal(); });
$('#settings-form').addEventListener('submit', event => {
  event.preventDefault();
  try { const state = client.configureApi(provider.value()); $('#api-key').value = ''; $('#settings-dialog').close();
    if (state.ready) connectChat(); $('#chat-status').textContent = state.ready ? `Connected · ${state.model}. AI can read, edit and run your current project.` : 'Add a key to connect this provider.'; }
  catch (error) { $('#settings-status').textContent = error.message; }
});
if (client.apiState().ready) { connectChat(); $('#chat-status').textContent = `Connected · ${client.apiState().model}. AI can operate your current project.`; }
$('#sign-out').addEventListener('click', () => { client.disconnect(); chat?.clear(); $('#chat-status').textContent = 'Signed out. Reconnect your model to use AI.'; });
for (const button of document.querySelectorAll('[data-close]')) button.addEventListener('click', () => button.closest('dialog').close());
setupLanguageToggle(document.querySelector('header nav'));
