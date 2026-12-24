import { createWorkspaceExecutor } from './shared/assistant/workspace-tools.js';
import { browserAITools, browserAIInstructions } from './shared/assistant/browser-tool-contract.js';
import { inspectNrtlPair, selectNrtlPair } from './catalog/native-nrtl-bank.js';
import { inspectPrPair } from './catalog/native-pr-bank.js';
import { nrtlInputRecord } from './shared/mixture-data.js';
import { inspectPropertyReadiness } from './shared/property-readiness.js';

export { browserAITools, browserAIInstructions };

export function createBrowserAITools({ request, capabilities, loadPackage = async () => {
  const response = await fetch('./skills/aura-engineering-skills.json');
  if (!response.ok) throw new Error('Cannot read the engineering model contracts.');
  return response.json();
}, onUpdate = () => globalThis.dispatchEvent?.(new Event('aura-workspace-update')) }) {
  let engineering;
  const readPackage = async () => engineering ??= await loadPackage();
  const scope = () => ({ ...capabilities, compounds: undefined, propertyMethodCompounds: undefined,
    compoundCount: capabilities.compounds.length,
    propertyMethodCompoundCounts: Object.fromEntries(Object.entries(capabilities.propertyMethodCompounds ?? {}).map(([id, compounds]) => [id, compounds.length])) });
  return Object.freeze({
    protocol: 'aura-browser-tools-v1', tools: browserAITools, instructions: browserAIInstructions,
    readPackage,
    async callTool(name, args = {}, { signal, onUpdate: update = onUpdate } = {}) {
      signal?.throwIfAborted();
      if (!browserAITools.some(t => t.function.name === name)) throw Object.assign(new Error(`Unknown browser tool: ${name}`), { code: 'UNKNOWN_TOOL' });
      if (name === 'read_capabilities') return { ...scope(), computation: 'user-browser-worker', transport: 'active-browser-page', hostedHttpApi: false,
        skills: ['aura-process-design', 'aura-thermodynamics', 'aura-flowsheet-modeling', 'aura-result-verification'] };
      if (name === 'search_compounds') {
        if (typeof args.query !== 'string' || !Number.isInteger(args.limit ?? 20) || (args.limit ?? 20) < 1 || (args.limit ?? 20) > 50)
          throw new Error('Supply a search query and a limit from 1 to 50.');
        if (args.propertyMethod && !capabilities.propertyMethods.includes(args.propertyMethod)) throw new Error('This property method is unavailable in this browser.');
        const data = await readPackage(), global = new Set(capabilities.compounds), query = args.query.trim().toLowerCase();
        const profiles = data.models.propertyProfiles.filter(p => capabilities.propertyMethods.includes(p.id));
        const methods = profiles.map(p => [p.id, new Set((capabilities.propertyMethodCompounds?.[p.id] ?? p.availableCompounds ?? p.compounds).filter(id => global.has(id)))]);
        const matches = data.models.compounds.filter(c => global.has(c.id) && [c.id, c.formula, c.cas].some(value => value?.toLowerCase().includes(query)))
          .map(c => ({ ...c, propertyMethods: methods.filter(([, compounds]) => compounds.has(c.id)).map(([id]) => id) }))
          .filter(c => !args.propertyMethod || c.propertyMethods.includes(args.propertyMethod));
        matches.sort((a, b) => Number(b.id.toLowerCase() === query) - Number(a.id.toLowerCase() === query));
        return { total: matches.length, compounds: matches.slice(0, args.limit ?? 20), limitation: 'Check whole-mixture parameters, model scope and sourced reaction data before running.' };
      }
      if (name === 'read_engineering_skill') {
        const data = await readPackage();
        if (!Object.hasOwn(data.skills, args.skill)) throw new Error('Select one of the advertised engineering skills.');
        return { skill: args.skill, content: data.skills[args.skill] };
      }
      if (name === 'read_reaction_library') return (await readPackage()).reactionLibrary;
      if (name === 'read_property_readiness') {
        const state = await request('/api/v3/workspace');
        return { revision: state.revision, ...inspectPropertyReadiness(state.project, capabilities) };
      }
      if (name === 'read_pr_pair') {
        if (args.first === args.second || ![args.first, args.second].every(id => capabilities.compounds.includes(id)))
          throw new Error('Select two distinct enabled compound IDs.');
        return { ...inspectPrPair(args.first, args.second), overrideSupported: capabilities.prParameterOverrides === true,
          inputContract: 'thermo.prPairs: [{compound1, compound2, kij, source, temperatureRangeK: [minimum K, maximum K]}]',
          limitation: 'Supply a reviewed symmetric constant and its source/range. Native coefficients do not supply a qualified temperature range.' };
      }
      if (name === 'read_nrtl_pair') {
        if (![args.first, args.second].every(id => capabilities.compounds.includes(id))) throw new Error('Select two enabled compound IDs.');
        const pair = inspectNrtlPair(args.first, args.second), selected = pair ? selectNrtlPair(args.first, args.second) : null;
        return { compounds: [args.first, args.second], status: pair?.status ?? 'missing', pair,
          inputRecord: selected ? nrtlInputRecord(selected.record) : null, provenance: selected?.provenance,
          limitation: 'Parameter presence does not establish measured mixture accuracy.' };
      }
      if (name === 'read_compound') {
        if (!capabilities.compounds.includes(args.compound)) throw new Error('Search for an enabled compound ID first.');
        const data = await request('/api/v3/thermo-options');
        return { compound: data.catalog.find(c => c.id === args.compound), properties: data.metadata[args.compound] };
      }
      const execute = createWorkspaceExecutor({ request, signal, onUpdate: update, modelContract: async type => {
        const data = await readPackage(), model = data.models.models.find(m => m.type === type);
        if (!model) throw new Error('Unknown unit type. Read the advertised capabilities first.');
        return { ...model, unitsSI: data.models.unitsSI, ...(['pfr', 'cstr'].includes(type) ? { reactions: data.models.reactions } : {}),
          browserAvailable: capabilities.units.includes(type), engineScope: scope() };
      } });
      const result = await execute(name, args);
      if (result.report?.checkState) {
        const { checks, ...counts } = result.report.checkState;
        result.report.checkState = { ...counts, failedChecks: checks?.filter(check => check.status !== 'PASS'),
          detail: 'Successful individual checks omitted. The full report is available in the simulator Run history.' };
        delete result.report.inputReadback; delete result.report.reopenReadback;
      }
      return result;
    },
  });
}
