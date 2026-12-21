# TellBot

A chatbot with one purpose: to decide whether you're human. It reads what you say and how you type it, and it can be tested against an AI pretending to be human.

## The idea

A reverse Turing test. Instead of a human judging a machine, a machine interrogates you, and it watches more than your words: your pauses, your backspaces, the rhythm of your typing. At the end it delivers a verdict: human or machine.

In **Impostor** mode, a second AI is instructed to pass as human. The interrogator never knows which mode it is in. Every session feeds a local **Lab** that tracks how often the judge is fooled, which turns the piece into an experiment on the judge itself.

## Modes

| Mode | Who answers | How it types |
|---|---|---|
| **I am the subject** | You | However your hands actually type |
| **Impostor · naive** | An AI told to pretend to be human | Perfectly even, no corrections, instant start |
| **Impostor · disguised** | An AI playing a specific persona | Simulated hesitation, typos and fixes, thinking pauses, drafts it starts and then erases |

Both humans and impostors are measured by the same recorder, so the judge sees the same kind of telemetry for both:

- time before the first key
- total time to compose
- number of deletions
- rhythm variability (how uneven the gaps between keys are)
- long pauses
- pasted text
- text that was typed and then erased

## The Lab

- Pass rate for each subject type (how often each was judged human)
- Confusion matrix (actual human or AI vs judged human or machine)
- Accuracy of the AI judge compared with a **typing-only judge** that uses no AI at all
- Bulk runs of impostor sessions for the experiment
- Full transcript of every session
- CSV and JSON export for analysis

All sessions are stored only in the browser's localStorage. Nothing is sent to any server except the chat messages themselves, which go to the AI provider.

## Running it

### 1. Demo mode (no AI, works immediately)
Open `index.html` in a browser, or use VS Code's **Live Server** extension. Demo mode uses scripted questions and scripted impostor answers, and gives a typing-only verdict. It's good for testing the interface and the telemetry.

### 2. Direct API key (local testing only)
**Settings → AI connection → Direct API key.** Enter an OpenAI-compatible base URL, your key and a model name.

The defaults are set up for Groq's free tier: base URL `https://api.groq.com/openai/v1` and model `openai/gpt-oss-120b`. Get a free key at console.groq.com/keys.

Examples of OpenAI-compatible base URLs:
- Groq: `https://api.groq.com/openai/v1`
- Google Gemini: `https://generativelanguage.googleapis.com/v1beta/openai`
- OpenAI: `https://api.openai.com/v1`

Check your provider's documentation for current model names. The key is saved only in your own browser. **Never use this mode on the public site.**

### 3. Proxy (for the public GitHub Pages site)
The API key lives in a Cloudflare Worker, never in the page code.

1. In the Cloudflare dashboard, go to **Workers & Pages → Create → Worker**, and paste in `worker/worker.js`.
2. Under **Settings → Variables and Secrets**, add:
   - `BASE_URL`: your provider's OpenAI-compatible URL
   - `MODEL`: the model name
   - `ALLOWED_ORIGINS`: `https://romaisamustabshirah.github.io,http://127.0.0.1:5500`
   - `API_KEY`: your key (as a **Secret**)
3. Deploy, then copy the Worker URL into **Settings → AI connection → Proxy**.

## Publishing on GitHub Pages
Repository **Settings → Pages → Deploy from a branch → `main` / root**. The site will be at `https://romaisamustabshirah.github.io/TellBot/`.

## Files

```
index.html          the whole interface
css/style.css       visual style
js/config.js        settings and shared helpers
js/llm.js           connection to the AI (proxy or direct)
js/signals.js       keystroke recorder, telemetry, typing-only judge
js/interrogator.js  TELL: questions and verdicts
js/impostor.js      the impostor AI and the typing simulator
js/lab.js           session storage, statistics, export
js/app.js           screens and session flow
worker/worker.js    Cloudflare Worker proxy that keeps the API key secret
```

## License
MIT
