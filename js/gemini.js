// Κλήση του Gemini API κατευθείαν από τον browser, με το κλειδί του χρήστη. Το κλειδί πηγαίνει μόνο στην κεφαλίδα του
// αιτήματος προς την Google, ποτέ στη διεύθυνση.
const URL_ = 'https://generativelanguage.googleapis.com/v1beta/models/';
export const MODEL = 'gemini-3.5-flash-lite';

export class GeminiError extends Error { constructor(message, detail = '', key = false) { super(message); this.detail = detail; this.key = key; } }

function explain(status, error) {
  const detail = error?.message ?? '', reason = error?.details?.find(d => d.reason)?.reason ?? '';
  if (reason === 'API_KEY_INVALID' || status === 401) return new GeminiError('Η Google δεν δέχτηκε το κλειδί. Έλεγξε ότι το αντέγραψες ολόκληρο.', detail, true);
  if (status === 403) return new GeminiError('Το κλειδί δεν έχει άδεια για το Gemini API ή για αυτή τη σελίδα.', detail, true);
  if (status === 404) return new GeminiError('Δεν βρέθηκε το μοντέλο. Έλεγξε το όνομά του στις ρυθμίσεις του κλειδιού.', detail, true);
  if (status === 429) return new GeminiError('Έφτασες το όριο χρήσης του κλειδιού σου στην Google. Δοκίμασε ξανά αργότερα.', detail);
  if (status >= 500) return new GeminiError('Η υπηρεσία της Google δεν απαντά αυτή τη στιγμή. Δοκίμασε ξανά σε λίγο.', detail);
  return new GeminiError('Η Google δεν δέχτηκε την ερώτηση.', detail);
}

/** Η απάντηση έρχεται σιγά σιγά στην onText(όλο το κείμενο ως τώρα). Επιστρέφει {text, cut}. */
export async function ask({key, model, system, turns, signal, onText}) {
  let r;
  try {
    r = await fetch(`${URL_}${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
      method: 'POST', signal, referrerPolicy: 'strict-origin-when-cross-origin',
      headers: {'content-type': 'application/json', 'x-goog-api-key': key},
      body: JSON.stringify({
        systemInstruction: {parts: [{text: system}]},
        contents: turns.map(t => ({role: t.role, parts: [{text: t.text}]})),
        generationConfig: {maxOutputTokens: 8192},             // μετρά και η «σκέψη» του μοντέλου
      }),
    });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new GeminiError('Δεν υπάρχει σύνδεση με την Google. Έλεγξε το ίντερνετ.', e.message);
  }
  if (!r.ok) throw explain(r.status, (await r.json().catch(() => null))?.error);
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '', text = '', finish = '', blocked = '';
  const take = line => {
    if (!line.startsWith('data:')) return;
    const d = JSON.parse(line.slice(5));
    if (d.error) throw explain(d.error.code, d.error);
    blocked ||= d.promptFeedback?.blockReason ?? '';
    const c = d.candidates?.[0];
    finish = c?.finishReason ?? finish;
    const more = (c?.content?.parts ?? []).filter(p => p.text && !p.thought).map(p => p.text).join('');
    if (more) onText(text += more);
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
    if (e.name === 'AbortError' || e instanceof GeminiError) throw e;
    throw new GeminiError('Η απάντηση διακόπηκε. Δοκίμασε ξανά.', e.message);
  }
  if (!text.trim()) throw new GeminiError(blocked || (finish && finish !== 'STOP' && finish !== 'MAX_TOKENS') ? 'Η Google δεν επέτρεψε απάντηση σε αυτή την ερώτηση.' : 'Ήρθε κενή απάντηση. Δοκίμασε ξανά.', blocked || finish);
  return {text, cut: finish === 'MAX_TOKENS'};
}
