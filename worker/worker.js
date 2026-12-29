// Cloudflare Worker: keeps the API key secret and forwards chat requests
// from the TellBot page to an OpenAI-compatible endpoint.
//
// Variables (Worker > Settings > Variables and Secrets):
//   BASE_URL         e.g. https://api.groq.com/openai/v1
//   MODEL            e.g. openai/gpt-oss-120b (check your provider's current model names)
//   ALLOWED_ORIGINS  comma-separated, e.g. https://romaisamustabshirah.github.io,http://127.0.0.1:5500
//   API_KEY          (secret) your provider's API key
//   IMPOSTOR_MODEL   optional, model for the impostor (default llama-3.1-8b-instant)

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    const originOk = allowed.length === 0 || allowed.includes(origin);

    const cors = {
      'Access-Control-Allow-Origin': originOk && origin ? origin : (allowed.length === 0 ? '*' : 'null'),
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Expose-Headers': 'Retry-After',
      'Vary': 'Origin'
    };

    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });

    const url = new URL(request.url);
    if (request.method !== 'POST' || url.pathname !== '/chat') {
      return new Response('Not found', { status: 404, headers: cors });
    }
    if (!originOk) return json({ error: 'Origin not allowed' }, 403, cors);
    if (!env.API_KEY || !env.BASE_URL || !env.MODEL) {
      return json({ error: 'Worker is missing BASE_URL, MODEL or API_KEY' }, 500, cors);
    }

    let body;
    try { body = await request.json(); }
    catch (e) { return json({ error: 'Invalid JSON' }, 400, cors); }

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      return json({ error: 'messages required' }, 400, cors);
    }

    // Limit what a visitor can send, so the key can't be abused for other things.
    const messages = body.messages.slice(-60).map(m => ({
      role: ['system', 'user', 'assistant'].includes(m.role) ? m.role : 'user',
      content: String(m.content || '').slice(0, 6000)
    }));
    const temperature = Math.max(0, Math.min(1.5, Number(body.temperature) || 0.8));
    const model = body.role === 'impostor' ? (env.IMPOSTOR_MODEL || 'llama-3.1-8b-instant') : env.MODEL;

    // If anything goes wrong talking to the API, still answer with the CORS
    // headers, otherwise the browser only shows "Failed to fetch".
    try {
      const upstream = await fetch(env.BASE_URL.replace(/\/$/, '') + '/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${env.API_KEY}`
        },
        body: JSON.stringify({ model, messages, temperature, max_tokens: 1000 })
      });

      const text = await upstream.text();
      const out = { ...cors, 'Content-Type': 'application/json' };
      const retryAfter = upstream.headers.get('retry-after');
      if (retryAfter) out['Retry-After'] = retryAfter;
      return new Response(text, { status: upstream.status, headers: out });
    } catch (e) {
      return json({ error: { message: 'Worker could not reach the API: ' + String(e && e.message || e) } }, 502, cors);
    }
  }
};

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json' }
  });
}
