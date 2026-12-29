// Vercel function: same job as worker/worker.js. It keeps the API key secret
// and passes chat messages on to Groq. Lives at /api/chat once deployed.
//
// Environment variables (Vercel > Project > Settings > Environment Variables):
//   BASE_URL         https://api.groq.com/openai/v1
//   MODEL            openai/gpt-oss-120b
//   ALLOWED_ORIGINS  https://romaisamustabshirah.github.io,http://127.0.0.1:5500
//   API_KEY          your Groq key
//   IMPOSTOR_MODEL   optional, model for the impostor (default llama-3.1-8b-instant)

function corsHeaders(request) {
  const origin = request.headers.get('origin') || '';
  // Forgive small typing differences: quotes, spaces, a slash or path at the end, capitals.
  const clean = v => {
    const t = String(v).trim().replace(/^["']|["']$/g, '').trim();
    try { return new URL(t).origin.toLowerCase(); } catch (e) { return t.replace(/\/+$/, '').toLowerCase(); }
  };
  const allowed = (process.env.ALLOWED_ORIGINS || '').split(',').map(clean).filter(Boolean);
  allowed.push('https://romaisamustabshirah.github.io');
  const self = new URL(request.url).origin;
  const ok = !origin || origin === self || allowed.includes(origin.toLowerCase());
  return {
    ok,
    headers: {
      'Access-Control-Allow-Origin': ok && origin ? origin : 'null',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Expose-Headers': 'Retry-After',
      'Vary': 'Origin'
    }
  };
}

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json' }
  });
}

export function OPTIONS(request) {
  return new Response(null, { headers: corsHeaders(request).headers });
}

export async function POST(request) {
  const { ok, headers } = corsHeaders(request);
  if (!ok) return json({ error: 'Origin not allowed' }, 403, headers);

  const { BASE_URL, MODEL, API_KEY } = process.env;
  if (!BASE_URL || !MODEL || !API_KEY) {
    return json({ error: 'Missing BASE_URL, MODEL or API_KEY' }, 500, headers);
  }

  let body;
  try { body = await request.json(); }
  catch (e) { return json({ error: 'Invalid JSON' }, 400, headers); }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return json({ error: 'messages required' }, 400, headers);
  }

  const messages = body.messages.slice(-60).map(m => ({
    role: ['system', 'user', 'assistant'].includes(m.role) ? m.role : 'user',
    content: String(m.content || '').slice(0, 6000)
  }));
  const temperature = Math.max(0, Math.min(1.5, Number(body.temperature) || 0.8));
  const model = body.role === 'impostor' ? (process.env.IMPOSTOR_MODEL || 'llama-3.1-8b-instant') : MODEL;

  try {
    const upstream = await fetch(BASE_URL.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${API_KEY}` },
      body: JSON.stringify({ model, messages, temperature, max_tokens: 1000 })
    });
    const text = await upstream.text();
    const out = { ...headers, 'Content-Type': 'application/json' };
    const retryAfter = upstream.headers.get('retry-after');
    if (retryAfter) out['Retry-After'] = retryAfter;
    return new Response(text, { status: upstream.status, headers: out });
  } catch (e) {
    return json({ error: { message: 'Could not reach the API: ' + String(e && e.message || e) } }, 502, headers);
  }
}
