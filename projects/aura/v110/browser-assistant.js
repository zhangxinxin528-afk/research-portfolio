import { runToolConversation } from './shared/assistant/conversation.js';
import { createBrowserAITools } from './browser-ai-tools.js';
import { validateProject } from './shared/model.js';

const settingsKey = 'luna-browser-v0.1-ai-settings';
export function checkedApiSettings(input) {
  let url; try { url = new URL(input.baseUrl); } catch { throw new Error('Enter a valid API base URL.'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
    throw new Error('Use HTTPS, or HTTP for a local model endpoint.');
  if (typeof input.model !== 'string' || !input.model.trim()) throw new Error('Enter a model ID.');
  return { baseUrl: url.href.replace(/\/$/, ''), model: input.model.trim() };
}
export function createBrowserAssistant({ request, capabilities, storage = globalThis.localStorage, fetcher = fetch,
  loadPackage = async () => { const response = await fetcher('./skills/aura-engineering-skills.json'); if (!response.ok) throw new Error('Cannot read the engineering model contracts.'); return response.json(); } }) {
  let settings = { baseUrl: 'https://api.openai.com/v1', model: '' }, apiKey = '';
  const gateway = createBrowserAITools({ request, capabilities, loadPackage });
  const proposals = new Map();
  try { const saved = JSON.parse(storage.getItem(settingsKey) ?? 'null'); if (saved) settings = checkedApiSettings(saved); } catch { /* Reconfigure invalid metadata in Settings. No key is loaded. */ }
  const apiState = () => ({ ...settings, hasApiKey: Boolean(apiKey), ready: Boolean(settings.model) && (Boolean(apiKey) || ['localhost', '127.0.0.1', '[::1]'].includes(new URL(settings.baseUrl).hostname)) });
  return {
    apiState,
    configureApi(input) {
      const next = checkedApiSettings(input), nextKey = input.apiKey?.trim() || (next.baseUrl === settings.baseUrl ? apiKey : '');
      storage.setItem(settingsKey, JSON.stringify(next)); settings = next; apiKey = nextKey; return apiState();
    },
    disconnect() { apiKey = ''; },
    async chat(body, { signal: callerSignal, onAction, onUpdate } = {}) {
      if (!apiState().ready) throw new Error('Connect your endpoint, model and key in API Settings.');
      const signal = callerSignal ?? new AbortController().signal;
      const engineering = await gateway.readPackage();
      const designTool = { type: 'function', function: { name: 'propose_flowsheet', description: 'Create an uncalculated project preview for separate user adoption. Use active-workspace tools for requested edits.',
        parameters: { type: 'object', properties: { explanation: { type: 'string' }, template: { enum: Object.keys(engineering.examples) }, project: { type: 'object' } }, required: ['explanation'] } } };
      const instructions = `You are AURA's chemical process assistant.\n${engineering.skills['aura-process-design']}\n${gateway.instructions}`;
      return runToolConversation({ fetcher, settings, apiKey, messages: body.messages, instructions, tools: [designTool, ...gateway.tools], signal, onAction,
        execute: async (name, args) => {
          if (name !== 'propose_flowsheet') return gateway.callTool(name, args, { signal, onUpdate });
          if (!args.explanation?.trim()) throw new Error('Explain the design basis and missing data.');
          const project = args.project ?? engineering.examples[args.template];
          const checked = validateProject(project), current = await request('/api/v3/workspace');
          const proposal = { id: crypto.randomUUID(), baseRevision: current.revision, explanation: args.explanation,
            project, canApply: checked.ok, canRun: checked.canRun, issues: checked.issues, status: 'unverified-proposal',
            equipmentCount: project?.units?.filter(u => !['feed', 'product'].includes(u.type)).length ?? 0 };
          proposals.set(proposal.id, proposal); if (proposals.size > 20) proposals.delete(proposals.keys().next().value); return proposal;
        } });
    },
    async applyProposal(id) {
      const proposal = proposals.get(id); if (!proposal?.canApply) throw new Error('This proposal cannot be applied.');
      return request('/api/v3/command', { type: 'operations', expectedRevision: proposal.baseRevision, requestId: `proposal_${id}`,
        operations: [{ type: 'replace_project', project: proposal.project }] });
    },
  };
}
export function getBrowserAssistant(options) { return globalThis.auraBrowserAssistant ??= createBrowserAssistant(options); }
