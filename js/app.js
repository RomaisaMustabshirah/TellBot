// Wires the screens together and runs an interrogation from first question to verdict.
(() => {
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const MODE_LABEL = {
    human: "You're chatting with TellBot",
    naive: 'Naive impostor chatting with TellBot',
    disguised: 'Disguised impostor chatting with TellBot'
  };

  const state = {
    running: false,
    batch: false,
    mode: 'human',
    turn: 0,
    offerAfter: 10,
    maxTurns: 30,
    lastOfferTurn: -1,
    forceVerdict: false,
    interMsgs: [],
    impMsgs: [],
    transcript: [],
    signals: [],
    persona: null,
    rec: new SignalRecorder(),
    idleTimer: null,
    awaitingHuman: false,
    sid: 0
  };

  // ---------- UI helpers ----------
  function toast(msg, ms = 3500) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), ms);
  }

  function show(name) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === 'screen-' + name));
    document.querySelectorAll('nav [data-go]').forEach(b => b.classList.toggle('on', b.dataset.go === name));
    if (name === 'lab') renderLab();
    if (name === 'intro') renderBackendNote();
  }

  function addMsg(kind, text, chip) {
    if (state.batch) return null;
    const d = document.createElement('div');
    d.className = 'msg ' + kind;
    d.textContent = text;
    if (chip) {
      const c = document.createElement('span');
      c.className = 'chip';
      c.textContent = chip;
      d.appendChild(c);
    }
    const box = $('#messages');
    box.appendChild(d);
    box.scrollTop = box.scrollHeight;
    return d;
  }

  function setComposer(enabled) {
    $('#input').disabled = !enabled;
    $('#btn-send').disabled = !enabled;
  }

  function updateTurn() {
    $('#chat-turn').textContent = `Exchange ${state.turn + 1}` + (state.turn >= state.offerAfter ? ' · verdict ready' : '');
  }

  function renderTelemetry(rec, now) {
    if (state.batch) return;
    const ev = rec.events;
    const last = ev.length ? ev[ev.length - 1].t : rec.t0;
    $('#t-idle').textContent = ((now - last) / 1000).toFixed(1) + ' s';
    $('#t-keys').textContent = ev.length;
    $('#t-del').textContent = ev.filter(e => e.del > 0 && e.add === 0).length;
    const cv = rec.liveStats().cv;
    $('#t-cv').textContent = cv == null ? '—' : cv.toFixed(2);

    const strip = $('#t-rhythm');
    strip.innerHTML = '';
    const tail = ev.slice(-41);
    for (let i = 1; i < tail.length; i++) {
      const iki = tail[i].t - tail[i - 1].t;
      const bar = document.createElement('span');
      bar.style.height = Math.max(3, Math.sqrt(Math.min(iki, 1500) / 1500) * 56) + 'px';
      if (tail[i].del > 0 && tail[i].add === 0) bar.className = 'del';
      strip.appendChild(bar);
    }
  }

  // In study mode the start page must not give away what TellBot is doing.
  function renderIntroForStudy() {
    const study = !!Settings.load().study;
    const lead = $('#intro-lead');
    if (!lead.dataset.full) lead.dataset.full = lead.textContent;
    lead.textContent = study ? "TellBot is a chatbot. Say hi and see where the conversation goes." : lead.dataset.full;
    $('#intro-preview').hidden = study;
    $('#intro-modes').hidden = study;
    if (study) document.querySelector('input[name="mode"][value="human"]').checked = true;
    const title = $('#intro-title');
    if (!title.dataset.full) title.dataset.full = title.innerHTML;
    title.innerHTML = study ? 'Say hi to <em>TellBot.</em>' : title.dataset.full;
  }

  function renderBackendNote() {
    renderIntroForStudy();
    const s = Settings.load();
    const note = {
      demo: 'Demo mode: scripted questions, and the verdict uses typing only. Connect an AI in Settings for the real TellBot.',
      proxy: '',
      direct: `Connected directly to ${s.model}. Local testing only.`
    }[s.backend];
    $('#backend-note').textContent = note || '';
  }

  // ---------- Session flow ----------
  async function startSession(mode) {
    state.sid++;
    const s = Settings.load();
    Object.assign(state, {
      running: true,
      mode,
      turn: 0,
      offerAfter: clampInt(s.offerAfter, 3, 50),
      maxTurns: Math.max(clampInt(s.maxTurns, 5, 80), clampInt(s.offerAfter, 3, 50) + 1),
      lastOfferTurn: -1,
      forceVerdict: false,
      interMsgs: Interrogator.init(),
      impMsgs: [],
      transcript: [],
      signals: [],
      persona: null,
      awaitingHuman: false,
      startedAt: new Date().toISOString(),
      backend: s.backend,
      study: !!s.study && mode === 'human',
      model: s.backend === 'demo' ? 'demo' : (s.backend === 'proxy' ? 'proxy' : s.model)
    });

    if (mode !== 'human') {
      state.persona = Impostor.pickPersona();
      state.impMsgs = Impostor.init(mode, state.persona);
    }

    if (!state.batch) {
      $('#messages').innerHTML = '';
      $('#chat-mode').textContent = MODE_LABEL[mode];
      $('#telemetry').classList.toggle('hidden', !s.showTelemetry || (s.study && mode === 'human'));
      $('#composer').classList.toggle('bot', mode !== 'human');
      $('#input').value = '';
      $('#input').readOnly = mode !== 'human';
      $('#input').placeholder = mode === 'human' ? 'Type your answer…' : 'The impostor types here…';
      setComposer(false);
      $('#btn-verdict').disabled = false;
      renderTelemetry(state.rec, 0);
      show('chat');
      addMsg('system', mode === 'human'
        ? 'Conversation started.'
        : `Conversation started. The other side is an AI playing ${state.persona.name}, ${state.persona.desc}. TellBot does not know.`);
    }

    return nextQuestion();
  }

  async function nextQuestion() {
    const sid = state.sid;
    updateTurn();
    if (state.forceVerdict) return finish();

    const offer = state.turn >= state.offerAfter &&
                  (state.turn - state.offerAfter) % 8 === 0 &&
                  state.lastOfferTurn !== state.turn;
    const lastSubject = [...state.transcript].reverse().find(t => t.who === 'subject');
    const ctx = {
      turn: state.turn,
      offer,
      lastWasOffer: state.lastOfferTurn === state.turn - 1,
      userText: lastSubject ? lastSubject.text : ''
    };

    const dots = addMsg('bot typing-dots', '');
    let res;
    try {
      if (LLM.isDemo() && !state.batch) await sleep(rand(600, 1200));
      res = await Interrogator.ask(state.interMsgs, state.signals, ctx);
    } catch (e) {
      dots && dots.remove();
      return fail(e);
    }
    dots && dots.remove();
    if (sid !== state.sid) return;

    const q = res.message;
    state.interMsgs.push({ role: 'assistant', content: JSON.stringify({ message: q, wants_verdict: res.wantsVerdict }) });
    state.transcript.push({ who: 'judge', text: q });
    addMsg('bot', q);

    if (res.wantsVerdict || state.forceVerdict) return finish();
    if (offer) state.lastOfferTurn = state.turn;

    if (state.mode === 'human') beginHumanTurn();
    else return impostorTurn(q);
  }

  function beginHumanTurn() {
    const inp = $('#input');
    inp.value = '';
    state.rec.reset(performance.now());
    state.awaitingHuman = true;
    setComposer(true);
    inp.focus();
    clearInterval(state.idleTimer);
    state.idleTimer = setInterval(() => renderTelemetry(state.rec, performance.now()), 100);
  }

  async function impostorTurn(q) {
    const sid = state.sid;
    state.impMsgs.push({ role: 'user', content: q });
    let r;
    try {
      r = await Impostor.reply(state.impMsgs, state.mode);
    } catch (e) {
      return fail(e);
    }
    if (sid !== state.sid) return;
    const plan = Typer.plan(r.reply, r.abandoned, state.mode, q);
    const out = await playTyping(plan);
    if (!out || sid !== state.sid) return;
    const sig = state.rec.summary(out.text, out.tSend);
    return submitAnswer(out.text.trim(), sig);
  }

  async function playTyping(plan) {
    const sid = state.sid;
    const speed = state.batch ? 0 : Number(Settings.load().speed) || 1;
    const inp = $('#input');
    let t = 0, k = 0;
    state.rec.reset(0);
    if (!state.batch) inp.value = '';

    for (const step of plan.steps) {
      t += step.dt;
      if (speed > 0) await sleep(step.dt / speed);
      else if (++k % 200 === 0) await sleep(0);
      if (sid !== state.sid) return null;
      if (!state.batch) inp.value = step.value;
      state.rec.input(t, step.value, step.inputType);
      renderTelemetry(state.rec, t);
    }

    t += plan.sendDelay;
    if (speed > 0) await sleep(plan.sendDelay / speed);
    const text = plan.steps.length ? plan.steps[plan.steps.length - 1].value : '';
    return { text, tSend: t };
  }

  async function submitAnswer(text, sig) {
    state.signals.push(sig);
    state.transcript.push({ who: 'subject', text, signals: sig });
    addMsg('user', text, Signals.chip(sig));
    if (!state.batch) $('#input').value = '';

    state.interMsgs.push({ role: 'user', content: text + '\n\n' + Signals.telemetryLine(sig) });
    if (state.mode !== 'human') state.impMsgs.push({ role: 'assistant', content: text });

    state.turn++;
    if (state.turn >= state.maxTurns) {
      const bye = "That's enough. I've made up my mind.";
      state.transcript.push({ who: 'judge', text: bye });
      addMsg('bot', bye);
      return finish();
    }
    return nextQuestion();
  }

  async function finish() {
    const sid = state.sid;
    state.awaitingHuman = false;
    $('#btn-verdict').disabled = true;
    clearInterval(state.idleTimer);
    setComposer(false);
    const typing = Signals.typingScore(state.signals);
    const dots = addMsg('bot typing-dots', '');

    let v;
    try {
      v = await Interrogator.verdict(state.interMsgs, state.signals, typing);
    } catch (e) {
      v = Interrogator.heuristicVerdict(state.signals, typing, 'The AI verdict failed, so typing alone decided.');
    }
    dots && dots.remove();
    if (sid !== state.sid) return;

    const session = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      date: state.startedAt,
      mode: state.mode,
      backend: state.backend,
      model: state.model,
      persona: state.persona ? state.persona.name : null,
      turns: state.turn,
      verdict: v.verdict,
      confidence: v.confidence,
      decisive: v.decisive || 'n/a',
      reasons: v.reasons || [],
      typingScore: typing,
      study: state.study,
      transcript: state.transcript
    };

    if (!Lab.add(session)) toast('This session could not be saved (browser storage is full or blocked).');
    state.running = false;

    if (!state.batch) {
      addMsg('system', 'Interrogation complete.');
      await sleep(900);
      renderVerdict(session);
      show('verdict');
    }
    return session;
  }

  function fail(e) {
    state.running = false;
    state.awaitingHuman = false;
    clearInterval(state.idleTimer);
    setComposer(false);
    if (state.batch) throw e;
    addMsg('system', 'Error: ' + e.message);
    toast(e.message, 6000);
  }

  // ---------- Verdict ----------
  function revealVerdict() {
    $('#v-guess').hidden = true;
    $('#v-body').hidden = false;
    const bar = $('#v-conf-bar');
    bar.style.width = '0';
    requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.width = (state.lastConfidence || 0) + '%'; }));
  }

  function renderVerdict(s) {
    state.lastSessionId = s.id;
    state.lastConfidence = s.confidence;
    const word = $('#v-word');
    word.textContent = s.verdict;
    word.className = 'word ' + s.verdict;
    $('#v-conf-label').textContent = `Confidence ${s.confidence}%`;

    const ul = $('#v-reasons');
    ul.innerHTML = '';
    for (const r of s.reasons) {
      const li = document.createElement('li');
      li.textContent = r;
      ul.appendChild(li);
    }

    const sig = s.transcript.filter(t => t.signals).map(t => t.signals);
    const facts = [
      [s.typingScore, 'Typing score'],
      [sec(mean(sig.map(x => x.latencyMs))), 'Avg. first key'],
      [sig.reduce((a, x) => a + x.backspaces, 0), 'Deletions'],
      [sig.reduce((a, x) => a + x.abandoned.length, 0), 'Erased drafts'],
      [sig.reduce((a, x) => a + x.pauses, 0), 'Long pauses']
    ];
    $('#v-facts').innerHTML = '';
    for (const [val, label] of facts) {
      const d = document.createElement('div');
      d.className = 'fact';
      const b = document.createElement('b');
      b.textContent = val;
      const sp = document.createElement('span');
      sp.textContent = label;
      d.append(b, sp);
      $('#v-facts').appendChild(d);
    }

    $('#epilogue').hidden = s.mode !== 'human';
    $('#debrief').hidden = !s.study;
    $('#btn-delete-session').disabled = false;
    $('#btn-delete-session').textContent = 'Delete my session';
    $('#epi-input').value = '';
    $('#epi-reply').textContent = '';

    // Humans are asked first whether they saw through TellBot.
    if (s.mode === 'human') {
      $('#v-guess').hidden = false;
      $('#v-body').hidden = true;
    } else {
      revealVerdict();
    }
  }

  // ---------- Lab ----------
  function pct(x) { return x == null ? '—' : Math.round(x * 100) + '%'; }
  function num(x) { return x == null ? '—' : Math.round(x); }

  function renderLab() {
    const st = Lab.stats();
    const names = { human: 'Human', naive: 'Impostor · naive', disguised: 'Impostor · disguised' };

    const mt = $('#lab-modes tbody');
    mt.innerHTML = '';
    for (const m of ['human', 'naive', 'disguised']) {
      const r = st.by[m];
      const tr = document.createElement('tr');
      [names[m], r.n, r.n ? `${r.passed} (${pct(r.passRate)})` : '—', r.avgConf == null ? '—' : num(r.avgConf) + '%', num(r.avgTyping)]
        .forEach(v => { const td = document.createElement('td'); td.textContent = v; tr.appendChild(td); });
      mt.appendChild(tr);
    }

    const m = st.matrix;
    $('#lab-matrix tbody').innerHTML =
      `<tr><th>Actually human</th><td class="hit">${m.hh}</td><td class="miss">${m.hm}</td></tr>` +
      `<tr><th>Actually AI</th><td class="miss">${m.mh}</td><td class="hit">${m.mm}</td></tr>`;

    renderDeception(st.deception);

    $('#lab-accuracy').textContent = st.total
      ? `Judge accuracy: ${pct(st.accuracy)} over ${st.total} sessions. Typing-only judge: ${pct(st.typingAccuracy)}.`
      : 'No sessions yet.';

    const all = Lab.all().slice().reverse().slice(0, 100);
    const tb = $('#lab-sessions tbody');
    tb.innerHTML = '';
    for (const x of all) {
      const tr = document.createElement('tr');
      tr.className = 'session-row';
      [new Date(x.date).toLocaleString(), names[x.mode] || x.mode, x.verdict, x.confidence + '%', x.typingScore, x.decisive]
        .forEach((v, i) => {
          const td = document.createElement('td');
          if (i === 2) {
            const p = document.createElement('span');
            p.className = 'pill ' + v;
            p.textContent = v;
            td.appendChild(p);
          } else td.textContent = v;
          tr.appendChild(td);
        });
      tr.addEventListener('click', () => showTranscript(x));
      tb.appendChild(tr);
    }
  }

  function renderDeception(d) {
    const box = $('#lab-deception');
    box.innerHTML = '';
    const stats = document.createElement('div');
    stats.className = 'dec-stats';
    const stat = (cls, val, label) => {
      const el = document.createElement('div');
      el.className = 'dec-stat ' + cls;
      const b = document.createElement('b');
      b.textContent = val;
      const sp = document.createElement('span');
      sp.textContent = label;
      el.append(b, sp);
      stats.appendChild(el);
    };
    stat('lie', d.impostors ? pct(d.lieWorked / d.impostors) : '—',
      `The impostor's lie worked (${d.lieWorked} of ${d.impostors} impostor sessions judged human)`);
    stat('secret', d.answered ? pct(d.secretHeld / d.answered) : '—',
      `TellBot's secret held (${d.secretHeld} of ${d.answered} people only guessed near the end, or never)`);
    box.appendChild(stats);

    const labels = { early: 'Guessed early on', middle: 'In the middle', late: 'Only near the end', never: 'Never guessed' };
    const bars = document.createElement('div');
    bars.className = 'dec-bars';
    for (const k of ['early', 'middle', 'late', 'never']) {
      const n = d.guesses[k];
      const row = document.createElement('div');
      row.className = 'dec-bar';
      const lab = document.createElement('span');
      lab.textContent = labels[k];
      const track = document.createElement('div');
      track.className = 'track';
      const fill = document.createElement('div');
      fill.className = 'fill';
      fill.style.width = d.answered ? (n / d.answered * 100) + '%' : '0';
      track.appendChild(fill);
      const num = document.createElement('em');
      num.textContent = n;
      row.append(lab, track, num);
      bars.appendChild(row);
    }
    box.appendChild(bars);
  }

  function showTranscript(x) {
    const guessNote = x.guessed ? `  |  guessed TellBot's purpose: ${x.guessed}` : '';
    const lines = [`${x.mode.toUpperCase()}${x.persona ? ' (as ' + x.persona + ')' : ''}  |  verdict: ${x.verdict} ${x.confidence}%  |  typing score ${x.typingScore}${guessNote}`, ''];
    for (const t of x.transcript) {
      if (t.who === 'judge') lines.push('TELLBOT: ' + t.text);
      else lines.push('SUBJECT: ' + t.text, '   ' + Signals.chip(t.signals), '');
    }
    if (x.reasons.length) lines.push('', 'REASONS:', ...x.reasons.map(r => ' - ' + r));
    const pre = $('#lab-transcript');
    pre.textContent = lines.join('\n');
    pre.hidden = false;
    pre.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // ---------- Settings ----------
  function openSettings() {
    const s = Settings.load();
    $('#s-backend').value = s.backend;
    $('#s-proxy').value = s.proxyUrl;
    $('#s-base').value = s.baseUrl;
    $('#s-key').value = s.apiKey;
    $('#s-model').value = s.model;
    $('#s-offer').value = s.offerAfter;
    $('#s-max').value = s.maxTurns;
    $('#s-speed').value = String(s.speed);
    $('#s-telemetry').checked = !!s.showTelemetry;
    $('#s-study').checked = !!s.study;
    toggleBackendFields();
    $('#settings').showModal();
  }

  function toggleBackendFields() {
    const b = $('#s-backend').value;
    document.querySelectorAll('.backend-fields').forEach(el => el.classList.toggle('on', el.dataset.backend === b));
  }

  function saveSettings() {
    const ok = Settings.save({
      backend: $('#s-backend').value,
      proxyUrl: $('#s-proxy').value.trim(),
      baseUrl: $('#s-base').value.trim() || Settings.defaults.baseUrl,
      apiKey: $('#s-key').value.trim(),
      model: $('#s-model').value.trim() || Settings.defaults.model,
      offerAfter: clampInt($('#s-offer').value, 3, 50),
      maxTurns: clampInt($('#s-max').value, 5, 80),
      speed: Number($('#s-speed').value) || 1,
      showTelemetry: $('#s-telemetry').checked,
      study: $('#s-study').checked
    });
    toast(ok ? 'Settings saved.' : 'Could not save settings in this browser.');
    renderBackendNote();
  }

  // ---------- Events ----------
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
    if (state.running && !state.batch && b.dataset.go !== 'chat') {
      if (!confirm('Leave the current conversation? It will not be saved.')) return;
      state.running = false;
      state.awaitingHuman = false;
      state.sid++;
      clearInterval(state.idleTimer);
    }
    show(b.dataset.go);
  }));

  $('#btn-start').addEventListener('click', () => {
    if (state.running) return toast('A session is already running.');
    const mode = document.querySelector('input[name="mode"]:checked').value;
    if (mode === 'human' && Settings.load().study) return show('consent');
    startSession(mode);
  });

  $('#btn-consent').addEventListener('click', () => {
    if (state.running) return;
    startSession('human');
  });

  $('#btn-delete-session').addEventListener('click', () => {
    if (!state.lastSessionId) return;
    Lab.remove(state.lastSessionId);
    state.lastSessionId = null;
    $('#btn-delete-session').disabled = true;
    $('#btn-delete-session').textContent = 'Deleted';
  });

  $('#btn-again').addEventListener('click', () => show('intro'));

  document.querySelectorAll('[data-guess]').forEach(b => b.addEventListener('click', () => {
    if (state.lastSessionId) Lab.update(state.lastSessionId, { guessed: b.dataset.guess });
    revealVerdict();
  }));
  $('#guess-skip').addEventListener('click', revealVerdict);

  $('#btn-verdict').addEventListener('click', () => {
    if (!state.running || state.batch) return;
    if (state.turn < 1) return toast('Answer at least one question first.');
    state.forceVerdict = true;
    $('#btn-verdict').disabled = true;
    if (state.awaitingHuman) {
      const line = 'You want it now? Alright. Give me a moment.';
      state.transcript.push({ who: 'judge', text: line });
      addMsg('bot', line);
      finish();
    } else {
      toast('TellBot will give its verdict after this answer.');
    }
  });

  $('#input').addEventListener('input', e => {
    e.target.style.height = 'auto';
    e.target.style.height = Math.min(e.target.scrollHeight, 140) + 'px';
    if (!state.awaitingHuman) return;
    state.rec.input(performance.now(), e.target.value, e.inputType || '');
  });

  $('#input').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      $('#composer').requestSubmit();
    }
  });

  $('#composer').addEventListener('submit', e => {
    e.preventDefault();
    if (!state.awaitingHuman || !state.running) return;
    const text = $('#input').value.trim();
    if (!text) return;
    state.awaitingHuman = false;
    clearInterval(state.idleTimer);
    setComposer(false);
    submitAnswer(text, state.rec.summary(text, performance.now()));
  });

  $('#epi-send').addEventListener('click', () => {
    const v = $('#epi-input').value.trim();
    if (!v) return;
    $('#epi-input').value = '';
    $('#epi-reply').textContent = 'I have no way to check that. Which is the only reason it might be true.';
  });

  $('#btn-settings').addEventListener('click', openSettings);
  $('#s-backend').addEventListener('change', toggleBackendFields);
  $('#settings-form').addEventListener('submit', e => {
    if (e.submitter && e.submitter.value === 'save') saveSettings();
  });

  $('#btn-batch').addEventListener('click', async () => {
    if (state.running) return toast('A session is already running.');
    const mode = $('#batch-mode').value;
    const n = clampInt($('#batch-n').value, 1, 100);
    const btn = $('#btn-batch');
    const status = $('#batch-status');
    state.batch = true;
    btn.disabled = true;
    let current = '';
    LLM.onWait = ms => {
      status.textContent = ms ? `${current} Hit the API limit, waiting ${Math.ceil(ms / 1000)} s…` : current;
    };
    try {
      for (let i = 0; i < n; i++) {
        current = `Running ${i + 1} of ${n}…`;
        status.textContent = current;
        await startSession(mode);
        renderLab();
      }
      status.textContent = `Done: ${n} sessions.`;
    } catch (e) {
      status.textContent = 'Stopped: ' + e.message;
    } finally {
      LLM.onWait = null;
      state.batch = false;
      state.running = false;
      btn.disabled = false;
      renderLab();
    }
  });

  $('#btn-export-csv').addEventListener('click', () => Lab.download('tellbot-sessions.csv', Lab.toCSV(), 'text/csv'));
  $('#btn-export-json').addEventListener('click', () => Lab.download('tellbot-sessions.json', JSON.stringify(Lab.all(), null, 2), 'application/json'));
  $('#btn-clear').addEventListener('click', () => {
    if (!confirm('Delete every session stored in this browser? This cannot be undone.')) return;
    Lab.clear();
    $('#lab-transcript').hidden = true;
    renderLab();
    toast('All sessions deleted.');
  });

  renderBackendNote();
})();
