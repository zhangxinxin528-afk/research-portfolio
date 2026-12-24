// OpenAI-compatible Chat Completions tool loop shared by the server and browser.
// It never executes text; the host supplies a bounded, typed tool dispatcher.
export async function runToolConversation({ fetcher = fetch, settings, apiKey, messages, instructions, tools,
  execute, signal = new AbortController().signal, onAction = () => {}, maxRounds = 12 }) {
  if (!Array.isArray(messages) || !messages.length || messages.length > 40
    || messages.some(m => !['user', 'assistant'].includes(m.role) || typeof m.content !== 'string' || m.content.length > 30000))
    throw Object.assign(new Error('Send a conversation of up to 40 user or assistant messages.'), { status: 400 });
  const history = [{ role: 'system', content: instructions }, ...messages.map(({ role, content, reasoning_content }) => ({ role, content,
    ...(role === 'assistant' && typeof reasoning_content === 'string' ? { reasoning_content } : {}) }))];
  const actions = []; let totalCalls = 0;
  const failure = error => Object.assign(error, { actions: [...actions] });
  try {
    for (let round = 0; round < maxRounds; round++) {
      signal.throwIfAborted();
      let response;
      try { response = await fetcher(`${settings.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST', headers: { 'content-type': 'application/json', ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
        redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(180000)]),
        body: JSON.stringify({ model: settings.model, messages: history, tools, tool_choice: 'auto' }),
      }); } catch (error) {
        if (error.name === 'TimeoutError') throw Object.assign(new Error('The model request timed out after 3 minutes. Check completed operations before retrying.'), { status: 504 });
        if (signal.aborted) throw new Error(signal.reason?.name === 'TimeoutError' ? 'The AI request timed out. Check the operation log before retrying.' : 'AI request stopped. Completed edits remain in the workspace and can be undone.');
        throw Object.assign(new Error('Cannot connect to the model endpoint. Check the URL and network; browser connections also require provider CORS support.'), { status: 502 });
      }
      if (!response.ok) throw Object.assign(new Error(`The model provider returned HTTP ${response.status}. Check your API settings.`), { status: 502 });
      const data = await response.json(), message = data.choices?.[0]?.message;
      if (!message) throw Object.assign(new Error('The model provider returned no chat response.'), { status: 502 });
      const reasoning = typeof message.reasoning_content === 'string' ? { reasoning_content: message.reasoning_content } : {};
      if (!message.tool_calls?.length) return { content: message.content ?? '', actions, ...reasoning };
      history.push({ role: 'assistant', content: message.content ?? null, tool_calls: message.tool_calls, ...reasoning });
      for (const call of message.tool_calls) {
        signal.throwIfAborted();
        if (++totalCalls > 48) throw new Error('AI tool limit reached. Completed edits remain in the workspace; continue with a shorter request.');
        let result, ok = true;
        try {
          if (call.type !== 'function' || typeof call.id !== 'string' || !tools.some(t => t.function.name === call.function?.name)) throw Object.assign(new Error('Unsupported model tool call.'), { code: 'UNKNOWN_TOOL' });
          const args = JSON.parse(call.function.arguments);
          if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Tool arguments must be an object.');
          result = await execute(call.function.name, args);
        } catch (error) {
          if (signal.aborted) throw error;
          ok = false; result = { error: { code: error.code ?? 'TOOL_FAILED', message: error.message, ...(error.issues ? { issues: error.issues } : {}) } };
        }
        const action = { tool: call.function?.name ?? 'unknown', ok,
          ...(result?.operationReceipt ? { receipt: result.operationReceipt } : {}), ...(result?.runId ? { runId: result.runId, status: result.status, usable: result.usable } : {}),
          ...(result?.revision !== undefined ? { revision: result.revision } : {}), ...(result?.error ? { error: result.error } : {}) };
        actions.push(action); await onAction(action);
        if (ok && call.function.name === 'propose_flowsheet') return { content: message.content || result.explanation || '', proposal: result, actions };
        history.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
      }
    }
    throw new Error('AI tool limit reached. Review completed operations and continue with a shorter request.');
  } catch (error) { throw failure(error); }
}
