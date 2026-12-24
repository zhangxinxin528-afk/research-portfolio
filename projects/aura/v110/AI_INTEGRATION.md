# AURA browser AI tools

## Optional column profile reuse (local candidate)

Only set `distillation_column.spec.reuseConvergedProfile: true` when the active capability manifest advertises `columnProfileReuse`. The default is false/omitted. This option copies an actually converged stage profile for subsequent recycle calculations and native saved-case recomputation; the first solve still uses the existing initialization. It retains temperatures, liquid/vapor flows and both phase compositions in the native public initial estimates. It does not change reflux, bottoms flow, pressure, physical tolerances or iteration limits. Numerical output can differ from cold initialization; retain the actual checks and profile readbacks. This option has no general speed or universal convergence guarantee, and remains gated while its clean browser graph is qualified.

The continuous binary NaCl provider is an independent typed graph in the existing aqueous editor, with its own complete enthalpy reference and formula-unit salt ledger. It is not a generic molecular NaCl stream or a mixed-provider link. Browser physical checks and local JSON persistence pass; strict Node/browser equality and experimental holdout qualification remain incomplete. Its candidate capability is local-only.

## Two ways to connect

1. **Your own model API:** Open **AI Assistant → API Settings** in the simulator, select a provider or compatible local endpoint, and connect your model. Ask it to build, edit, validate and run the current project. The model must support Chat Completions function tools and allow browser CORS. The API key stays in page memory. Model calls go to the selected provider; calculation runs in the browser Worker.
2. **An external browser-capable agent:** Open the simulator in the user's browser session. Read `./skills/aura-browser-tools.json`. Invoke `window.auraAI.callTool(name, arguments)` through that agent's browser adapter. The caller needs access to this page's JavaScript context; an ordinary chatbot given only the website URL cannot operate the page. This is a browser tool bridge, not a public MCP/HTTP calculation server.

Both paths use the same operation schemas, revision checks, validation and engine. Provider credentials and account settings are absent from the tool interface. Keep the page open while running. Only carry out changes and calculations authorized by the user.

## Suggested tool sequence

1. `read_capabilities`: Actual engine, equipment, property methods and modeling limits.
2. `read_workspace`: Current project and revision. Preserve unrelated user work.
3. `search_compounds`: Resolve exact IDs within a property method. Availability alone does not prove mixture parameter completeness.
4. `read_engineering_skill` and `read_model_contract`: Read the relevant modeling rules, SI units, modes and ports on demand.
   Use `read_compound` for sourced native properties/formation-data qualification and `read_nrtl_pair` for actual binary parameters. Its `inputRecord` carries its own ordered compound IDs and the seven supported coefficients; preserve that direction. Ambiguous or missing records return no automatic selection.
5. `apply_workspace_operations`: Add equipment, connect streams and set specifications in one atomic batch. Use the revision just read and a distinct `requestId`. One batch is one Undo step.
6. `validate_workspace`: Inspect `canRun` and issues. Correct understood input problems; request missing physical data instead of inventing them.
7. `run_workspace`: Run the real browser engine. For long calculations set `waitForCompletion: false` and poll `read_workspace_results` using the returned `runId`.
8. Read actual results, balances and diagnostics. A report is usable only when `usable === true`; stale/failed/cancelled runs cannot support a design conclusion. Correct an understood failure, validate and run again. Do not change design targets merely to obtain a passing report or repeatedly run an unchanged failure.

Example calls in the active simulator page:

```javascript
const engine = await window.auraAI.callTool('read_capabilities');
const workspace = await window.auraAI.callTool('read_workspace');
const contract = await window.auraAI.callTool('read_model_contract', {unitType: 'heater'});
const edited = await window.auraAI.callTool('apply_workspace_operations', {
  expectedRevision: workspace.revision,
  requestId: 'heater_temperature_001',
  operations: [{type: 'set_unit_spec', unitId: 'heater', spec: {outletTemperatureK: 353.15}}]
}); // Use an existing ID and a mode-compatible field from the actual contract.
const checked = await window.auraAI.callTool('validate_workspace');
if (checked.canRun) {
  const report = await window.auraAI.callTool('run_workspace', {
    expectedRevision: checked.revision, requestId: 'heater_run_001'
  });
}
```

Retry an uncertain edit/run with the **same** arguments and request ID. After a revision conflict read the workspace again before proposing a new edit. Physical changes invalidate earlier results; layout edits preserve input matching. Unknown operations, unavailable models and missing thermodynamic/reaction data remain explicit errors.

## Scope and evidence

Tool results contain actual calculation status, input matching, balances, timing and failed checks. Successful individual checks are omitted from model responses to keep context small; download the full report from **Run history**. Read model skills on demand instead of repeatedly sending the full compound catalog.

The interface makes compatible AI tools possible. It does not establish an arbitrary model's design quality, supply missing kinetics, guarantee convergence, or expand the installed engine's qualified thermodynamic scope. Tests using scripted model responses establish tool delivery and the real browser calculation path; they are not a benchmark of a paid AI provider.
