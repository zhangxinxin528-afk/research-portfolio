// Official endpoints/models reviewed 2026-09-30. Custom supports compatible gateways/local models.
export const API_PROVIDERS = [
  { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com', models: ['deepseek-flash', 'deepseek-v4-pro'],
    docs: 'https://api-docs.deepseek.com/quick_start/pricing-details-cny/' },
  { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', models: ['gpt-5.4-mini'],
    docs: 'https://developers.openai.com/api/docs/models/gpt-5.4-mini' },
];

export function findApiProvider(baseUrl) {
  const url = baseUrl.replace(/\/$/, '');
  return API_PROVIDERS.find(p => p.baseUrl === url || (p.id === 'deepseek' && url === p.baseUrl + '/v1'));
}

export function setupProviderForm(form) {
  const $ = selector => form.querySelector(selector);
  let saved;
  const provider = () => API_PROVIDERS.find(p => p.id === $('#provider').value);
  function update() {
    const preset = provider(), customModel = !preset || $('#model-select').value === 'custom';
    $('#model-picker').hidden = !preset;
    $('#custom-model-label').hidden = !customModel;
    $('#model').required = customModel;
    $('#base-url').readOnly = !!preset;
    $('#api-advanced').open = customModel;
    $('#provider-docs').hidden = !preset;
    if (preset) { $('#provider-docs').href = preset.docs; $('#provider-docs').textContent = `${preset.name} API docs ↗`; }
    $('#api-key').required = !!preset && (!saved.hasApiKey || $('#base-url').value !== saved.baseUrl);
    $('#api-key').placeholder = saved.hasApiKey && $('#base-url').value === saved.baseUrl ? 'Key connected · leave blank to keep' : `Enter your ${preset?.name ?? 'API'} key`;
    $('#provider-note').textContent = !preset ? 'Enter a compatible endpoint and model in Advanced.' : $('#base-url').value !== saved.baseUrl && saved.hasApiKey ? 'Changing provider requires its API key.' : 'Address and default model are selected automatically.';
  }
  function models(preset, model) {
    $('#model-select').replaceChildren(...[...preset.models, 'custom'].map(value => new Option(value === 'custom' ? 'Custom model…' : value, value)));
    $('#model-select').value = preset.models.includes(model) ? model : model ? 'custom' : preset.models[0];
  }
  $('#provider').addEventListener('change', () => {
    const preset = provider(); $('#api-key').value = '';
    if (preset) { $('#base-url').value = preset.baseUrl; $('#model').value = ''; models(preset); }
    else { $('#base-url').value = ''; $('#model').value = ''; }
    update();
  });
  $('#model-select').addEventListener('change', update);
  return {
    load(settings) {
      saved = settings; const preset = findApiProvider(settings.baseUrl);
      $('#provider').value = preset?.id ?? 'custom'; $('#base-url').value = settings.baseUrl; $('#model').value = settings.model; $('#api-key').value = '';
      if (preset) models(preset, settings.model);
      update();
    },
    value() { return { baseUrl: $('#base-url').value, model: provider() && $('#model-select').value !== 'custom' ? $('#model-select').value : $('#model').value, apiKey: $('#api-key').value }; },
  };
}
