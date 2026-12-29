# TellBot

Live: https://romaisamustabshirah.github.io/TellBot/

TellBot is a chatbot that tries to figure out if you're human. It doesn't tell you that at the start. It just chats with you, asks about your day, your room, what you think of things, and meanwhile it's paying attention to how you type: how long you wait before answering, what you delete, how uneven your typing is. After a while it admits what it's been doing and asks if you want its verdict.

It's honest about being a bot if you ask. It just doesn't say why it's talking to you.

## Impostor mode

You can also make another AI talk to TellBot while pretending to be a person. There are two versions:

- naive: it types every reply at a perfectly even speed and never makes mistakes
- disguised: it plays a made-up person and fakes the typing too, with pauses, typos and half-written replies it deletes

TellBot doesn't know which one it's talking to. So both sides are hiding something. The impostor lies about what it is, and TellBot hides what it's doing.

## The Lab

Every conversation gets saved in your browser (only there, nothing goes to a server), and the Lab page shows the results:

- how often each type of subject got judged human
- how often TellBot was right overall, compared to a simple score that only looks at typing
- how often people guessed what TellBot was doing before it told them (you get asked this before you see your verdict)
- full transcripts, and CSV/JSON export

There's also a button to run a batch of impostor conversations at once.

## What it measures

For every message: time before the first key, total time to write it, deletions, gaps between keys, pauses over 2 seconds, pasting, and anything typed and then erased. Humans and impostors go through the same code, so they're measured the same way.

## Running it locally

Open the folder in VS Code and start Live Server on `index.html`. It should open at `http://127.0.0.1:5500`.

By default it talks to the Vercel function below. You can change that in Settings:

- Demo uses scripted lines and needs no API at all, which is useful for testing the interface
- Direct lets you paste your own API key for local testing. The key only stays in your browser, so don't use this on the live site.

## The API key

The API key can't be in the page code, since anyone could read it there, so it sits in a small server function that passes the messages on to Groq. It's deployed on Vercel at `https://tellbot.vercel.app/api/chat` (`api/chat.js`).

I first used a Cloudflare Worker (`worker/worker.js`, still in the repo), but from my internet connection in Pakistan the `workers.dev` addresses kept getting cut off, so I moved it to Vercel.

Either one needs these settings (environment variables on Vercel, Variables and Secrets on Cloudflare):

```
BASE_URL         https://api.groq.com/openai/v1
MODEL            openai/gpt-oss-120b
ALLOWED_ORIGINS  https://romaisamustabshirah.github.io,http://127.0.0.1:5500
API_KEY          (your Groq key, added as a Secret)
```

The address goes in `proxyUrl` in `js/config.js`.

The free Groq tier only allows about 10 requests a minute per model, so TellBot spaces its requests out and waits when it hits the limit. The impostor uses a different, smaller model (`llama-3.1-8b-instant` by default, or whatever `IMPOSTOR_MODEL` is set to) so it doesn't eat into TellBot's limit. Bulk runs are slow because of this: about 2 minutes per conversation.

## Files

```
index.html          the page
css/style.css       styles
js/config.js        settings and small helpers
js/llm.js           talks to the API
js/signals.js       records typing and scores it
js/interrogator.js  TellBot's instructions, topics and verdict
js/impostor.js      the impostor and its fake typing
js/lab.js           saves sessions and works out the stats
js/app.js           runs the conversation and the screens
api/chat.js         the Vercel function that holds the API key
worker/worker.js    the old Cloudflare Worker version
```

MIT license.
