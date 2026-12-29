# TellBot

A chatbot with one purpose: to decide whether you're human. It reads what you say and how you type it, and it can be tested against an AI pretending to be human.

## The idea

A reverse Turing test. In Turing's original test a human judged a machine. Here a machine judges you.

**TellBot talks like a human but never pretends to be one.** It chats the way a warm, quick-witted person texts: casual, playful, reacting to what you say, with opinions of its own. It's honest that it's a bot if you ask, and it never invents human experiences like meals, family or a body.

What it doesn't tell you, at first, is why it's talking to you. It feels like an ordinary conversation, but every question is chosen to quietly reveal what a machine struggles to fake, and it silently watches more than your words: your pauses, your backspaces, the rhythm of your typing, and the things you typed and then erased. Only near the end does it admit what it has been doing, and offer its verdict.

In **Impostor** mode, a second AI is told to pass as human. TellBot never knows which mode it is in. So the piece sets up a contrast: one AI is honest about being a machine, the other lies about it, and the honest one has to catch the liar. Both machines are tricking someone. The impostor lies about *what it is*; TellBot never lies, but hides *what it's doing*. Every session feeds a local **Lab** that measures both deceptions: how often TellBot is fooled by the impostor, and how often people fail to notice what TellBot was up to.

## Modes

| Mode | Who answers | How it types |
|---|---|---|
| **I'll chat with it** | You | However your hands actually type |
| **Naive impostor** | An AI told to pretend to be human | Perfectly even, no corrections, instant start |
| **Disguised impostor** | An AI playing a specific human persona | Simulated hesitation, typos and fixes, thinking pauses, drafts it starts and then erases |

## How a conversation works

- **Just a greeting first.** TellBot says hi, gives its name and asks yours. Nothing about tests.
- **A conversation, not an interview.** It reacts to what you said (agreeing, teasing, following up) before moving on, with one question at most per message, and sometimes none. Questions grow out of what you just said instead of jumping between topics.
- **Quietly chosen questions.** Each question aims at something a machine finds hard to fake: concrete details about right now, the body, spontaneous opinions, humour, consistency over time. Each turn TellBot is also offered a different direction: surroundings, opinions, would-you-rathers, quick puzzles, how your body feels right now, routines, jokes, odd questions, follow-ups on earlier details, and more. Recent directions aren't repeated, and memory questions are rare.
- **The verdict when you want it.**
  - After **10 exchanges**, TellBot reveals what it has been doing and asks whether you want its verdict or want to keep talking. It asks again every 8 exchanges after that.
  - You can ask for it **at any time**, by typing it ("give me the verdict") or with the **Give me the verdict** button.
  - There is a hard stop at **30 exchanges**, mainly for impostor runs.
  - All three numbers can be changed in Settings.
- **The verdict** gives human or machine, a confidence level, the reasons behind it citing specific answers and typing moments, and a summary of your telemetry.
- **Did you see through it?** Before a human sees the verdict, they're asked whether they guessed what TellBot was really doing. The answer goes into the Lab.
- **The epilogue.** After a human session, TellBot asks for one thing about you that can't be faked. The answer is not saved anywhere.

## What TellBot measures

TellBot uses these signals silently and never mentions them during the conversation.

Humans and impostors are measured by exactly the same recorder:

- time before the first key
- total time to compose an answer
- number of deletions
- rhythm variability (how uneven the gaps between keys are)
- pauses longer than 2 seconds
- pasted text
- text that was typed and then erased

## The Lab

- Pass rate for each subject type (how often each was judged human)
- Confusion matrix (actual human or AI vs judged human or machine)
- TellBot's accuracy compared with a **typing-only judge** that uses no AI at all
- **Two deceptions:** how often the impostor's lie worked, next to how often TellBot's hidden purpose went unnoticed. After every human session, before the verdict is shown, the person is asked whether they guessed what TellBot was really doing (early on, in the middle, only near the end, or never).
- Bulk runs of impostor sessions for the experiment
- The full transcript of every session
- CSV and JSON export for analysis

All sessions are stored only in the browser's localStorage. Nothing is sent anywhere except the chat messages themselves, which go to the AI provider.

## Running it

### 1. Demo mode (no AI, works immediately)
Open `index.html` in a browser, or use VS Code's **Live Server** extension. Demo mode uses scripted lines and scripted impostor answers, and gives a typing-only verdict. It's useful for testing the interface and the telemetry, but TellBot can't really respond to your answers in this mode.

### 2. Direct API key (local testing only)
**Settings → AI connection → Direct API key.** Enter an OpenAI-compatible base URL, your key and a model name.

The defaults are set up for **Groq's free tier**:
- Base URL: `https://api.groq.com/openai/v1`
- Model: `openai/gpt-oss-120b`
- Get a free key at console.groq.com/keys

Other OpenAI-compatible providers also work:
- Google Gemini: `https://generativelanguage.googleapis.com/v1beta/openai`
- OpenAI: `https://api.openai.com/v1`

Check your provider's documentation for current model names. The key is saved only in your own browser. **Never use this mode on the public site, and never commit a key to the repository.**

### 3. Proxy (for the public GitHub Pages site)
The API key lives in a Cloudflare Worker, never in the page code.

1. In the Cloudflare dashboard, go to **Workers & Pages → Create → Worker** and paste in `worker/worker.js`.
2. Under **Settings → Variables and Secrets**, add:
   - `BASE_URL`: your provider's OpenAI-compatible URL
   - `MODEL`: the model name
   - `ALLOWED_ORIGINS`: `https://romaisamustabshirah.github.io,http://127.0.0.1:5500`
   - `API_KEY`: your key (as a **Secret**)
3. Deploy, then put the Worker URL in `proxyUrl` in `js/config.js`. It's already set to `https://tellbot-proxy.romaisa-mustabshirah25.workers.dev`, so visitors use the real TellBot by default.

## Settings

| Setting | Default | What it does |
|---|---|---|
| AI connection | Proxy | Demo, Proxy or Direct API key |
| Offer the verdict after | 10 exchanges | When TellBot first asks if you want its verdict |
| Maximum exchanges | 30 | Hard stop for a session |
| Impostor typing speed | Real time | Playback speed only. TellBot always measures the real simulated timing. |
| Show what TellBot sees | On | The live telemetry panel beside the chat |

## Publishing on GitHub Pages
Repository **Settings → Pages → Deploy from a branch → `main` / root**. The site will be at `https://romaisamustabshirah.github.io/TellBot/`.

## Files

```
index.html          the whole interface
css/style.css       visual style
js/config.js        settings and shared helpers
js/llm.js           connection to the AI (proxy or direct)
js/signals.js       keystroke recorder, telemetry, typing-only judge
js/interrogator.js  TellBot: personality, conversation directions, verdicts
js/impostor.js      the impostor AI, its personas and the typing simulator
js/lab.js           session storage, statistics, export
js/app.js           screens and conversation flow
worker/worker.js    Cloudflare Worker proxy that keeps the API key secret
```

## License
MIT
