// Talks to any OpenAI-compatible chat endpoint, either through the
// Cloudflare Worker proxy (public site) or directly with a key (local testing).
const LLM = {
  isDemo() {
    return Settings.load().backend === 'demo';
  },

  // role 'impostor' lets the server use a separate model, so the judge and
  // the impostor each get their own rate limit.
  async chat(messages, { temperature = 0.8, role = 'judge' } = {}) {
    const s = Settings.load();
    let url;
    const headers = { 'Content-Type': 'application/json' };
    const body = { messages, temperature, role };

    if (s.backend === 'proxy') {
      if (!s.proxyUrl) throw new Error('No proxy URL set. Open Settings.');
      url = s.proxyUrl.replace(/\/$/, '') + '/chat';
    } else if (s.backend === 'direct') {
      if (!s.apiKey) throw new Error('No API key set. Open Settings.');
      url = s.baseUrl.replace(/\/$/, '') + '/chat/completions';
      headers.Authorization = 'Bearer ' + s.apiKey;
      body.model = s.model;
      delete body.role;
      body.max_tokens = 1000;
    } else {
      throw new Error('Demo mode has no AI connection.');
    }

    // Free API plans only allow so many requests a minute, so space them out
    // and wait when the API says to slow down, instead of giving up.
    let res;
    for (let attempt = 0; ; attempt++) {
      const last = this._last[role] || 0;
      const gap = this.minGapMs - (Date.now() - last);
      if (gap > 0) await new Promise(r => setTimeout(r, gap));
      this._last[role] = Date.now();

      try {
        res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
      } catch (e) {
        // The browser got no usable answer (connection dropped, or the Worker
        // blocked this page's address). Try a few times before giving up.
        if (attempt < 3) {
          if (this.onWait) this.onWait(5000);
          await new Promise(r => setTimeout(r, 5000));
          if (this.onWait) this.onWait(0);
          continue;
        }
        throw new Error(`Couldn't reach the AI from ${location.origin}. Check your internet connection, and that this address is in ALLOWED_ORIGINS in the Cloudflare Worker.`);
      }
      if (res.ok) break;

      const txt = await res.text().catch(() => '');
      if (res.status === 429 && attempt < 8) {
        const wait = this._retryWait(txt, res, attempt);
        if (wait <= 5 * 60 * 1000) {
          if (this.onWait) this.onWait(wait);
          await new Promise(r => setTimeout(r, wait));
          if (this.onWait) this.onWait(0);
          continue;
        }
        throw new Error('The API limit for today has been reached. Try again later.');
      }
      throw new Error(`AI request failed (${res.status}): ${txt.slice(0, 160)}`);
    }
    const data = await res.json();
    const out = data?.choices?.[0]?.message?.content;
    if (!out) throw new Error('The AI returned an empty answer.');
    return out.trim();
  },

  minGapMs: 6500,   // Groq's free tier allows about 10 requests a minute per model
  _last: {},
  onWait: null,

  // Works out how long to wait from the error, e.g. "Please try again in 7.5s" or "in 2m3s".
  _retryWait(text, res, attempt) {
    const header = Number(res.headers.get('retry-after'));
    if (header > 0) return header * 1000 + 500;
    const m = String(text).match(/try again in\s*(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:([\d.]+)s)?/i);
    if (m && (m[1] || m[2] || m[3])) {
      const ms = ((+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)) * 1000;
      return Math.ceil(ms) + 1000;
    }
    return Math.min(60000, 10000 * (attempt + 1));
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
