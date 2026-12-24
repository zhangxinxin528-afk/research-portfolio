import { workspaceTools, workspaceInstructions } from './workspace-tools.js';

const object = (properties = {}, required = Object.keys(properties)) => ({ type: 'object', properties, required, additionalProperties: false });
const tool = (name, description, parameters = object()) => ({ type: 'function', function: { name, description, parameters } });
export const browserAITools = [
  tool('read_capabilities', 'Discover this browser engine, available equipment, property methods and modeling limits. Read before designing.'),
  tool('read_property_readiness', 'Check selected compounds, whole-mixture parameter records, defaults and declared temperature ranges in the active project. Availability does not certify experimental accuracy.'),
  tool('search_compounds', 'Find exact supported compound IDs by name or formula. Property-method availability does not establish mixture parameter completeness.', object({
    query: { type: 'string' }, propertyMethod: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 50 } }, ['query'])),
  tool('read_engineering_skill', 'Read the platform design workflow, thermodynamics, modeling or result-verification skill on demand.', object({
    skill: { enum: ['aura-process-design', 'aura-thermodynamics', 'aura-flowsheet-modeling', 'aura-result-verification'] } })),
  tool('read_reaction_library', 'Read sourced reaction drafts and their missing-data limitations. Stoichiometry drafts are not kinetic models.'),
  tool('read_nrtl_pair', 'Read sourced binary NRTL records, conflicts and an unambiguous seven-coefficient input record. Missing or conflicting parameters are not estimated.', object({ first: { type: 'string' }, second: { type: 'string' } })),
  tool('read_pr_pair', 'Read native PR interaction coefficients, directional/source conflicts and zero assumptions. A source record does not establish its temperature range or experimental accuracy.', object({ first: { type: 'string' }, second: { type: 'string' } })),
  tool('read_compound', 'Read native source, critical properties, formation-data qualification and limitations for one enabled compound.', object({ compound: { type: 'string' } })),
  ...workspaceTools,
];
export const browserAIInstructions = `${workspaceInstructions}
Start with read_capabilities and read_workspace. Search compounds for exact IDs; read relevant engineering skills and model contracts before choosing thermodynamics or equipment. Use read_property_readiness to inspect missing data, default assumptions and declared ranges before running. Read skills on demand rather than requesting the whole catalog.
For requested design-and-run work, batch construction, validate, correct reported input issues, run, then inspect actual results. Fix only understood causes within the user's design basis and rerun. Stop and report unresolved model or data gaps; never fabricate kinetics, change targets to force convergence or repeatedly retry an unchanged failure.
For newly created coupled processes, start recycle mass-flow tolerance at 1e-9 kg/s and choose numerical settings for the flow scale and required accuracy. Inspect composition and save/reopen checks. A converged recycle can still need tighter numerical tolerances for reproducible downstream reaction results; preserve the physical inputs when correcting this.
These tools run in the user's active browser page. The static website does not host the HTTP endpoints mentioned in the local-server skills. Keep this page open during calculation.`;
