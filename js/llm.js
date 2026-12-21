// Talks to any OpenAI-compatible chat endpoint, either through the
// Cloudflare Worker proxy (public site) or directly with a key (local testing).
const LLM = {
  isDemo() {
    return Settings.load().backend === 'demo';
  },

  async chat(messages, { temperature = 0.8 } = {}) {
    const s = Settings.load();
    let url;
    const headers = { 'Content-Type': 'application/json' };
    const body = { messages, temperature };

    if (s.backend === 'proxy') {
      if (!s.proxyUrl) throw new Error('No proxy URL set. Open Settings.');
      url = s.proxyUrl.replace(/\/$/, '') + '/chat';
    } else if (s.backend === 'direct') {
      if (!s.apiKey) throw new Error('No API key set. Open Settings.');
      url = s.baseUrl.replace(/\/$/, '') + '/chat/completions';
      headers.Authorization = 'Bearer ' + s.apiKey;
      body.model = s.model;
      body.max_tokens = 1000;
    } else {
      throw new Error('Demo mode has no AI connection.');
    }

    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`AI request failed (${res.status}): ${txt.slice(0, 160)}`);
    }
    const data = await res.json();
    const out = data?.choices?.[0]?.message?.content;
    if (!out) throw new Error('The AI returned an empty answer.');
    return out.trim();
  },

  // Pulls a JSON object out of a model reply, even if it added extra text.
  parseJSON(text) {
    if (!text) return null;
    const cleaned = text.replace(/```(?:json)?/gi, '').trim();
    try { return JSON.parse(cleaned); } catch (e) { /* keep trying */ }
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (m) {
      try { return JSON.parse(m[0]); } catch (e) { /* give up */ }
    }
    return null;
  }
};
