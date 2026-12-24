// Visible evidence comes from the tool dispatcher, independently of model prose.
export function actionText(action) {
  return `${action.ok ? '✓' : '✕'} ${action.tool}${action.receipt ? ` · revision ${action.receipt.revision}${action.receipt.replayed ? ' · duplicate ignored' : ''}` : ''}${action.runId ? ` · ${action.status ?? 'started'} · ${action.runId}${action.usable === true ? ' · current results' : ''}` : ''}${action.error ? ` · ${action.error.message}` : ''}`;
}
export function addActionLog(parent, actions) {
  if (!actions?.length) return;
  const log = document.createElement('details'); log.className = 'ai-action-log'; log.open = true;
  const label = document.createElement('summary'); label.textContent = `${actions.length} AI operations`;
  const list = document.createElement('pre'); list.textContent = actions.map(actionText).join('\n'); log.append(label, list); parent.append(log);
}
export function setupAIChat({ form, prompt, send, stop, messages: container, status, client, onUpdate = () => {}, onProposal = () => {} }) {
  const history = []; let controller;
  const message = (role, content) => { const element = document.createElement('div'); element.className = `ai-message ${role}`; element.textContent = content; container.append(element); element.scrollIntoView({ block: 'nearest' }); return element; };
  const stopRequest = () => controller?.abort(); stop?.addEventListener('click', stopRequest);
  form.addEventListener('submit', async event => {
    event.preventDefault(); if (controller) return;
    const content = prompt.value.trim(); if (!content) return;
    if (!(await client.apiState()).ready) { status.textContent = 'Connect your model in API Settings first.'; return; }
    controller = new AbortController(); send.disabled = true; if (stop) stop.hidden = false;
    prompt.value = ''; history.push({ role: 'user', content }); message('user', content);
    const waiting = message('assistant', 'Reading and working on your project…'), streamed = [];
    status.textContent = 'AI working · Stop cancels the request and any run it is waiting for.';
    try {
      const result = await client.chat({ messages: history.slice(-40) }, { signal: controller.signal, onUpdate,
        onAction: action => { streamed.push(action); status.textContent = actionText(action); } });
      waiting.textContent = result.content || 'Review the operation log below.';
      if (result.content) history.push({ role: 'assistant', content: result.content,
        ...(typeof result.reasoning_content === 'string' ? { reasoning_content: result.reasoning_content } : {}) });
      addActionLog(container, result.actions); if (result.proposal) await onProposal(result.proposal);
      status.textContent = 'Finished · Saved edits can be undone in the simulator.';
    } catch (error) {
      waiting.textContent = error.message; addActionLog(container, error.actions ?? streamed);
      history.pop(); prompt.value = content; status.textContent = 'Review completed operations before retrying. Saved edits can be undone.';
    } finally {
      controller = null; send.disabled = false; if (stop) stop.hidden = true; await onUpdate();
    }
  });
  prompt.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); form.requestSubmit(); } });
  return { stop: stopRequest, clear: () => { stopRequest(); history.length = 0; container.replaceChildren(); } };
}
