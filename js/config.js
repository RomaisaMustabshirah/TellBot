// Settings are stored only in this browser (localStorage).
const Settings = (() => {
  const KEY = 'tell.settings';

  const defaults = {
    backend: 'proxy',                                 // 'demo' | 'proxy' | 'direct'
    proxyUrl: 'https://tellbot.vercel.app/api',
    baseUrl: 'https://api.groq.com/openai/v1',        // any OpenAI-compatible endpoint
    apiKey: '',
    model: 'openai/gpt-oss-120b',                     // Groq free tier; check your provider's current model names
    offerAfter: 10,                                   // TellBot offers its verdict after this many exchanges
    maxTurns: 30,                                     // hard stop
    speed: 1,
    showTelemetry: true,
    study: false                                      // consent + debrief for real participants
  };

  function load() {
    try {
      const s = { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
      // The old Cloudflare address doesn't work from Pakistan; move saved settings over.
      if (/workers\.dev/.test(s.proxyUrl || '')) s.proxyUrl = defaults.proxyUrl;
      return s;
    } catch (e) {
      return { ...defaults };
    }
  }

  function save(s) {
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
      return true;
    } catch (e) {
      return false;
    }
  }

  return { load, save, defaults };
})();

// Small shared helpers
function mean(arr) {
  const a = arr.filter(v => v != null && !isNaN(v));
  return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
}

function std(arr) {
  const a = arr.filter(v => v != null && !isNaN(v));
  if (a.length < 2) return null;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1));
}

function cvOf(arr) {
  const m = mean(arr), s = std(arr);
  return (m && s != null) ? s / m : null;
}

function rand(min, max) { return min + Math.random() * (max - min); }

function gauss(mu, sigma) {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return mu + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function clampInt(v, min, max) {
  const n = parseInt(v, 10);
  return isNaN(n) ? min : Math.max(min, Math.min(max, n));
}

function sec(ms) { return ((ms || 0) / 1000).toFixed(1) + ' s'; }
