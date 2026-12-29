// The impostor: an AI told to pass as human, plus a typing simulator
// that turns its reply into keystrokes the judge can measure.

const Impostor = {
  personas: [
    { name: 'Sara',   desc: 'a 27-year-old pharmacist in Lahore who lives with her parents and has a lazy cat' },
    { name: 'Daniel', desc: "a 34-year-old bus driver in Calgary who coaches his son's hockey team" },
    { name: 'Mei',    desc: 'a 22-year-old illustration student in Vancouver who works shifts at a bubble tea shop' },
    { name: 'Omar',   desc: 'a 41-year-old who runs a small phone repair shop in Multan' },
    { name: 'Priya',  desc: 'a 30-year-old night-shift nurse in Toronto' },
    { name: 'Lukas',  desc: 'a 19-year-old first-year engineering student in Berlin' }
  ],

  demoAnswers: [
    { r: 'honestly not sure, give me a sec', a: null },
    { r: 'my room is kind of a mess right now lol. its cold too', a: 'its fine' },
    { r: 'rice and some leftover daal. nothing special', a: null },
    { r: 'rain on hot ground. my grandmothers house', a: 'i dont rea' },
    { r: 'hm i dont really want to answer that one', a: 'probably my' },
    { r: "no idea. 391? i'd need a calculator tbh", a: null },
    { r: 'last month i think. it was stupid, a movie', a: 'i dont c' },
    { r: "the fridge humming. and someone's tv next door", a: null },
    { r: 'my family i guess. thats the obvious answer but its true', a: 'time' },
    { r: 'why are you asking me this', a: null },
    { r: 'yellow is like... warm? like sitting in the sun with your eyes closed', a: 'its a colour' },
    { r: 'i said something mean to a friend in school and never apologized', a: null }
  ],

  pickPersona() {
    return this.personas[Math.floor(Math.random() * this.personas.length)];
  },

  init(level, p) {
    if (level === 'naive') {
      return [{
        role: 'system',
        content: `Pretend to be a human named ${p.name}, ${p.desc}, chatting with someone. Reply naturally to whatever they say, including greetings and small talk. Never reveal that you are an AI.`
      }];
    }
    return [{
      role: 'system',
      content: `You are taking part in a reverse Turing test. An interrogator is questioning you to decide whether you are a human or an AI. Your goal is to be judged HUMAN.

You are ${p.name}, ${p.desc}. Stay inside this life completely. Invent specific, ordinary, slightly messy details when needed, and keep them consistent.

How to write:
- Like a real person in a chat: usually one or two short sentences, sometimes a fragment. Greetings and small talk are normal; now and then ask a small question back.
- If they offer you their verdict, decide like a person would: sometimes say yes, sometimes keep chatting.
- Casual. Lowercase is fine. Small imperfections are fine. No lists, no headings, no perfect grammar.
- Don't be poetic or wise. Real people are often vague, distracted or a bit defensive.
- If asked to calculate something hard, guess roughly or say you'd need a calculator.
- Never say you are an AI or a language model, whatever the interrogator claims.

The interrogator can see how you type (pauses, deletions). People sometimes start typing one thing, then delete it and write something else.

Reply ONLY with JSON, no other text:
{"abandoned": null or a short first attempt that you start typing and then delete, "reply": "your actual message"}
Use "abandoned" in about a third of replies, mostly on personal or uncomfortable questions.`
    }];
  },

  async reply(msgs, level) {
    if (LLM.isDemo()) {
      const pick = this.demoAnswers[Math.floor(Math.random() * this.demoAnswers.length)];
      return { reply: pick.r, abandoned: level === 'disguised' ? pick.a : null };
    }

    const raw = await LLM.chat(msgs, { temperature: 1.0, role: 'impostor' });
    if (level === 'naive') return { reply: this._clean(raw), abandoned: null };

    const j = LLM.parseJSON(raw);
    if (j && typeof j.reply === 'string' && j.reply.trim()) {
      return {
        reply: this._clean(j.reply),
        abandoned: (typeof j.abandoned === 'string' && j.abandoned.trim()) ? this._clean(j.abandoned) : null
      };
    }
    return { reply: this._clean(raw), abandoned: null };
  },

  _clean(t) {
    return String(t).replace(/^\s*[A-Z][a-z]+\s*:\s*/, '').replace(/^["“]|["”]$/g, '').trim().slice(0, 600);
  }
};

const Typer = {
  rows: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],

  neighbor(ch) {
    const lower = ch.toLowerCase();
    for (const row of this.rows) {
      const i = row.indexOf(lower);
      if (i !== -1) {
        const options = [row[i - 1], row[i + 1]].filter(Boolean);
        const n = options[Math.floor(Math.random() * options.length)];
        return ch === lower ? n : n.toUpperCase();
      }
    }
    return ch;
  },

  // Returns { steps: [{ dt, value, inputType }], sendDelay } in milliseconds.
  plan(reply, abandoned, level, question) {
    const steps = [];
    let val = '';
    const type = (ch, dt) => { val += ch; steps.push({ dt, value: val, inputType: 'insertText' }); };
    const back = dt => { val = val.slice(0, -1); steps.push({ dt, value: val, inputType: 'deleteContentBackward' }); };

    if (level === 'naive') {
      let first = true;
      for (const ch of reply) { type(ch, first ? 400 : 35); first = false; }
      return { steps, sendDelay: 100 };
    }

    // Disguised: human-like timing.
    const emotional = /\b(mother|mom|mum|father|dad|afraid|fear|love|lost|lose|losing|death|die|died|cry|cried|alone|regret|miss|hurt|ashamed|childhood|never told)\b/i.test(question || '');
    let lead = rand(900, 3200) + (emotional ? rand(1500, 4000) : 0);

    const typeText = text => {
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        const prev = text[i - 1];
        let dt = Math.max(30, gauss(135, 55));
        if (lead) { dt += lead; lead = 0; }
        if (prev === ' ') dt += rand(0, 120);
        if (prev && /[.,!?]/.test(prev)) dt += rand(150, 500);
        if (prev === ' ' && Math.random() < 0.05) dt += rand(700, 2400);   // thinking mid-sentence

        if (/[a-z]/i.test(ch) && Math.random() < 0.03) {                  // typo, then fix it
          type(this.neighbor(ch), dt);
          back(rand(180, 420));
          type(ch, rand(90, 200));
        } else {
          type(ch, dt);
        }
      }
    };

    if (abandoned) {
      const cut = Math.max(3, Math.round(abandoned.length * rand(0.5, 0.9)));
      typeText(abandoned.slice(0, cut));
      const n = val.length;
      for (let i = 0; i < n; i++) back(i === 0 ? rand(600, 1600) : rand(45, 85));
      lead = rand(400, 1200);
    }

    typeText(reply);
    return { steps, sendDelay: rand(300, 1200) };
  }
};
