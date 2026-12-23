// Κλήση του μοντέλου κατευθείαν από τον browser, με το κλειδί του χρήστη. Το κλειδί πηγαίνει μόνο στην κεφαλίδα του
// αιτήματος προς τον πάροχο που διάλεξε, ποτέ στη διεύθυνση.
const MAX_TOKENS = 8192;                               // σε όλους μετρά και η «σκέψη» του μοντέλου
const bearer = key => ({authorization: 'Bearer ' + key});

// Κάθε «γλώσσα» API: πού πάει το αίτημα, τι γράφει, και τι λέει ένα κομμάτι της απάντησης → {text, finish, blocked}
const GEMINI = {
  url: (p, model) => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
  headers: key => ({'x-goog-api-key': key}),
  body: ({system, turns}) => ({
    systemInstruction: {parts: [{text: system.join('\n\n')}]},
    contents: turns.map(t => ({role: t.role, parts: [{text: t.text}]})),
    generationConfig: {maxOutputTokens: MAX_TOKENS},
  }),
  read(d) {
    const c = d.candidates?.[0], finish = c?.finishReason;
    return {
      text: (c?.content?.parts ?? []).filter(p => p.text && !p.thought).map(p => p.text).join(''),
      cut: finish === 'MAX_TOKENS', blocked: d.promptFeedback?.blockReason ?? (finish && !['STOP', 'MAX_TOKENS'].includes(finish) ? finish : ''),
      end: !!finish,
    };
  },
};
const CLAUDE = {
  url: () => 'https://api.anthropic.com/v1/messages',
  headers: key => ({'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true'}),
  body: ({model, system, turns}) => ({
    model, max_tokens: MAX_TOKENS, stream: true,
    // το πρώτο κομμάτι είναι ίδιο σε κάθε ερώτηση: κρατιέται στη μνήμη του παρόχου και κοστίζει λιγότερο
    system: system.map((text, i) => ({type: 'text', text, ...(i ? {} : {cache_control: {type: 'ephemeral'}})})),
    messages: turns.map(t => ({role: t.role === 'model' ? 'assistant' : 'user', content: t.text})),
  }),
  read(d) {
    const stop = d.delta?.stop_reason;
    return {text: d.type === 'content_block_delta' && d.delta.type === 'text_delta' ? d.delta.text : '', cut: stop === 'max_tokens', blocked: stop === 'refusal' ? stop : '', end: !!stop};
  },
};
const OPENAI = {
  url: p => p.url,
  headers: bearer,
  body: ({provider, model, system, turns}) => ({
    model, stream: true,
    messages: [{role: 'system', content: system.join('\n\n')}, ...turns.map(t => ({role: t.role === 'model' ? 'assistant' : 'user', content: t.text}))],
    [provider.limit ?? 'max_tokens']: MAX_TOKENS,
    ...(provider.effort ? {reasoning_effort: provider.effort} : {}),
  }),
  read(d) {
    const c = d.choices?.[0], content = c?.delta?.content, finish = c?.finish_reason;
    // το Mistral, όταν σκέφτεται, στέλνει λίστα από κομμάτια: κρατάμε μόνο το κείμενο
    return {
      text: Array.isArray(content) ? content.filter(p => p.type === 'text').map(p => p.text).join('') : content ?? '',
      cut: finish === 'length', blocked: finish === 'content_filter' ? finish : '', end: !!finish,
    };
  },
};

/** Οι πάροχοι της έκδοσης Windows, με τα ίδια προεπιλεγμένα μοντέλα. page: πού φτιάχνεται το κλειδί. */
export const PROVIDERS = {
  gemini: {api: GEMINI, name: 'Gemini (Google)', label: 'Gemini', company: 'Google', model: 'gemini-3.5-flash-lite', page: 'https://aistudio.google.com/apikey', adults: true},
  claude: {api: CLAUDE, name: 'Claude (Anthropic)', label: 'Claude', company: 'Anthropic', model: 'claude-haiku-5-5', page: 'https://platform.claude.com/settings/keys'},
  openai: {api: OPENAI, name: 'OpenAI (ChatGPT)', label: 'OpenAI', company: 'OpenAI', model: 'gpt-6-luna', page: 'https://platform.openai.com/api-keys', url: 'https://api.openai.com/v1/chat/completions', limit: 'max_completion_tokens', effort: 'low'},
  mistral: {api: OPENAI, name: 'Mistral (ευρωπαϊκή)', label: 'Mistral', company: 'Mistral', model: 'mistral-small-latest', page: 'https://console.mistral.ai/api-keys', url: 'https://api.mistral.ai/v1/chat/completions'},
  deepseek: {api: OPENAI, name: 'DeepSeek', label: 'DeepSeek', company: 'DeepSeek', model: 'deepseek-flash', page: 'https://platform.deepseek.com/api_keys', url: 'https://api.deepseek.com/chat/completions', effort: 'low'},
  custom: {api: OPENAI, name: 'Άλλος, συμβατός με OpenAI', label: 'Άλλος', company: 'ο πάροχος', model: ''},
};

export class ProviderError extends Error { constructor(message, detail = '', key = false) { super(message); this.detail = detail; this.key = key; } }

const CLEAN = (text, key) => String(text ?? '').split(key).join('•••').slice(0, 300);
function explain(status, body, name, key) {
  const error = body?.error ?? body?.[0]?.error ?? body, text = CLEAN(typeof error === 'string' ? error : error?.message ?? body?.message ?? (typeof body?.detail === 'string' ? body.detail : ''), key);
  const fail = (message, badKey) => new ProviderError(message, text, badKey);
  const invalid = error?.details?.some?.(d => d.reason === 'API_KEY_INVALID');
  if (invalid || status === 401) return fail(`Ο πάροχος (${name}) δεν δέχτηκε το κλειδί. Έλεγξε ότι το αντέγραψες ολόκληρο και ότι είναι από αυτόν τον πάροχο.`, true);
  if (status === 402 || (status !== 429 && /credit balance|insufficient.{0,9}(balance|quota)/i.test(text))) return fail(`Τελείωσε το υπόλοιπο του λογαριασμού σου (${name}).`);
  if (status === 403) return fail(`Το κλειδί δεν έχει άδεια για αυτό το μοντέλο ή για αυτή τη σελίδα (${name}).`, true);
  if (status === 404) return fail('Δεν βρέθηκε το μοντέλο. Έλεγξε το όνομά του στις ρυθμίσεις του κλειδιού.', true);
  if (status === 429) return fail(`Έφτασες το όριο χρήσης ή τελείωσε το υπόλοιπο του κλειδιού σου (${name}).`);
  if (status >= 500 || /overloaded/.test(error?.type)) return fail(`Ο πάροχος (${name}) δεν απαντά αυτή τη στιγμή. Δοκίμασε ξανά σε λίγο.`);
  return fail(`Ο πάροχος (${name}) δεν δέχτηκε την ερώτηση.`);
}

/** Η διεύθυνση ενός «άλλου» παρόχου, ή '' αν δεν είναι σωστή. */
export function customUrl(text) {
  let u;
  try { u = new URL(text.trim()); } catch { return ''; }
  if (u.protocol !== 'https:' || u.username || u.search || u.hash) return '';
  const path = u.href.replace(/\/+$/, '');
  return path.endsWith('/chat/completions') ? path : path + '/chat/completions';
}

/** Η απάντηση έρχεται σιγά σιγά στην onText(όλο το κείμενο ως τώρα). system: [σταθερό, μεταβλητό]. Επιστρέφει {text, cut}. */
export async function ask({provider: id, url, key, model, system, turns, signal, onText}) {
  const provider = {...PROVIDERS[id], ...(id === 'custom' ? {url} : {})}, {api, label: name} = provider;
  const body = api.body({provider, model, system, turns});
  const send = () => fetch(api.url(provider, model), {
    method: 'POST', signal, headers: {'content-type': 'application/json', ...api.headers(key)}, body: JSON.stringify(body),
  });
  let r, data = null;
  try {
    r = await send();
    if (!r.ok) data = await r.json().catch(() => null);
    if (r.status === 400 && body.reasoning_effort && /reasoning|effort/i.test(JSON.stringify(data))) {     // μοντέλο χωρίς ρύθμιση σκέψης
      delete body.reasoning_effort;
      r = await send();
      if (!r.ok) data = await r.json().catch(() => null);
    }
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ProviderError(navigator.onLine === false ? 'Δεν υπάρχει σύνδεση με το ίντερνετ.'
      : `Δεν έγινε σύνδεση με τον πάροχο (${name}). Έλεγξε το ίντερνετ${id === 'custom' ? ' και τη διεύθυνση' : ''}. Αν δουλεύουν, ίσως ο πάροχος δεν δέχεται κλήσεις από ιστοσελίδες.`, e.message);
  }
  if (!r.ok) throw explain(r.status, data, name, key);

  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '', text = '', cut = false, blocked = '', ended = false;
  const take = line => {
    const json = line.startsWith('data:') ? line.slice(5).trim() : '';
    if (json === '[DONE]') ended = true;
    if (!json || json === '[DONE]') return;
    const d = JSON.parse(json);
    if (d.error) throw explain(Number(d.error.code) || 0, d, name, key);
    const p = api.read(d);
    cut ||= p.cut;
    ended ||= p.end;
    blocked ||= p.blocked;
    if (p.text) onText(text += p.text);
  };
  try {
    for (;;) {
      const {done, value} = await reader.read();
      buffer += value ?? '';
      const lines = buffer.split(/\r?\n/);
      buffer = done ? '' : lines.pop();
      lines.forEach(take);
      if (done) break;
    }
  } catch (e) {
    if (e.name === 'AbortError' || e instanceof ProviderError) throw e;
    throw new ProviderError('Η απάντηση διακόπηκε. Δοκίμασε ξανά.', e.message);
  }
  if (blocked && !text.trim()) throw new ProviderError(`Ο πάροχος (${name}) δεν επέτρεψε απάντηση σε αυτή την ερώτηση.`, blocked);
  if (!text.trim()) throw new ProviderError('Ήρθε κενή απάντηση. Δοκίμασε ξανά.', cut ? 'Το όριο λέξεων τελείωσε πριν αρχίσει η απάντηση.' : '');
  return {text, cut: cut || !ended || !!blocked};
}
