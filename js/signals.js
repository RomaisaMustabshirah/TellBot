// Records how a message is typed and turns it into "telemetry" for the judge.
// The same recorder is used for real humans (live clock) and for the impostor
// (simulated clock), so both are measured in exactly the same way.

class SignalRecorder {
  constructor() { this.reset(0); }

  reset(t0) {
    this.t0 = t0;          // moment the question appeared
    this.events = [];      // { t, add, del, paste }
    this.prev = '';
    this.pending = '';     // text currently being erased
    this.abandoned = [];   // erased fragments ("what they almost said")
    this.pastes = 0;
  }

  input(t, value, inputType = '') {
    const prev = this.prev;

    // Find what changed between the old and new text.
    let p = 0;
    const max = Math.min(prev.length, value.length);
    while (p < max && prev[p] === value[p]) p++;
    let s = 0;
    while (s < prev.length - p && s < value.length - p &&
           prev[prev.length - 1 - s] === value[value.length - 1 - s]) s++;

    const removed = prev.slice(p, prev.length - s);
    const added = value.slice(p, value.length - s);
    const paste = inputType === 'insertFromPaste' || inputType === 'insertFromDrop';

    if (removed && !added) {
      // Backspacing removes characters right to left, so prepend.
      this.pending = removed + this.pending;
    } else {
      this._flush();
      if (removed) { this.pending = removed; this._flush(); }
    }

    if (paste) this.pastes++;
    this.events.push({ t, add: added.length, del: removed.length, paste });
    this.prev = value;
  }

  _flush() {
    const f = this.pending.trim();
    if (f.length >= 3) this.abandoned.push(f.slice(0, 80));
    this.pending = '';
  }

  _intervals() {
    const out = [];
    for (let i = 1; i < this.events.length; i++) out.push(this.events[i].t - this.events[i - 1].t);
    return out;
  }

  liveStats() {
    const rhythm = this._intervals().filter(x => x < 2000);
    return { cv: cvOf(rhythm) };
  }

  summary(finalText, tSend) {
    this._flush();
    const ev = this.events;
    const ikis = this._intervals();
    const rhythm = ikis.filter(x => x < 2000);
    const m = mean(rhythm);
    const c = cvOf(rhythm);
    const typed = ev.reduce((a, e) => a + (e.paste ? 0 : e.add), 0);

    return {
      latencyMs: Math.round((ev.length ? ev[0].t : tSend) - this.t0),
      composeMs: Math.round(tSend - this.t0),
      keystrokes: ev.length,
      backspaces: ev.filter(e => e.del > 0 && e.add === 0).length,
      typedChars: typed,
      finalChars: finalText.length,
      deletionRatio: typed ? Math.max(0, Math.min(1, 1 - finalText.length / typed)) : 0,
      ikiMean: m == null ? null : Math.round(m),
      ikiCV: c == null ? null : +c.toFixed(3),
      pauses: ikis.filter(x => x >= 2000).length,
      longestPauseMs: Math.round(Math.max(0, ...ikis)),
      pastes: this.pastes,
      abandoned: this.abandoned.slice()
    };
  }
}

const Signals = {
  // Short label shown under each answer bubble.
  chip(s) {
    const bits = [`${sec(s.latencyMs)} to first key`, `${s.backspaces} del`];
    if (s.pauses) bits.push(`${s.pauses} pause${s.pauses > 1 ? 's' : ''}`);
    if (s.abandoned.length) bits.push(`${s.abandoned.length} erased draft${s.abandoned.length > 1 ? 's' : ''}`);
    if (s.pastes) bits.push('pasted');
    return bits.join(' · ');
  },

  // The block appended to each answer before the judge reads it.
  telemetryLine(s) {
    const parts = [
      `first key after ${sec(s.latencyMs)}`,
      `composed in ${sec(s.composeMs)}`,
      `${s.keystrokes} input events`,
      `${s.backspaces} deletions`,
      `rhythm variability ${s.ikiCV == null ? 'n/a' : s.ikiCV.toFixed(2)} (0 = perfectly even, humans are usually 0.4 to 1.5)`,
      `mean gap between keys ${s.ikiMean == null ? 'n/a' : s.ikiMean + ' ms'}`,
      `${s.pauses} pauses over 2 s (longest ${sec(s.longestPauseMs)})`
    ];
    if (s.pastes) parts.push(`${s.pastes} paste(s)`);
    if (s.abandoned.length) parts.push(`typed then erased: ${s.abandoned.map(a => '"' + a + '"').join(', ')}`);
    return '[SYSTEM TELEMETRY, measured from the keyboard, not written by the participant: ' + parts.join('; ') + ']';
  },

  // A typing-only judge (no AI). Returns 1 to 99: higher means more human-like.
  // Logged separately so the Lab can compare it with the AI judge.
  typingScore(list) {
    if (!list.length) return 50;
    const vals = k => list.map(s => s[k]).filter(v => v != null && !isNaN(v));
    let score = 50;

    const cv = mean(vals('ikiCV'));
    if (cv != null) {
      if (cv < 0.08) score -= 30;
      else if (cv < 0.2) score -= 12;
      else if (cv <= 2) score += 12;
    }

    const ikm = mean(vals('ikiMean'));
    if (ikm != null && ikm < 30) score -= 15;          // faster than human fingers

    const withDel = list.filter(s => s.backspaces > 0).length / list.length;
    if (withDel === 0) score -= 12;
    else if (withDel >= 0.25) score += 10;

    const latCV = cvOf(vals('latencyMs'));
    if (latCV != null) {
      if (latCV < 0.15) score -= 10;                   // always answers after the same delay
      else if (latCV > 0.4) score += 8;
    }

    if (list.some(s => s.pastes > 0)) score -= 15;
    if (list.some(s => s.pauses > 0)) score += 5;
    if (list.some(s => s.abandoned.length)) score += 5;

    return Math.max(1, Math.min(99, Math.round(score)));
  },

  describe(list) {
    const reasons = [];
    const cv = mean(list.map(s => s.ikiCV));
    if (cv != null) {
      reasons.push(cv < 0.2
        ? `Your typing rhythm was unusually even (variability ${cv.toFixed(2)}).`
        : `Your typing rhythm was irregular (variability ${cv.toFixed(2)}), the way human hands are.`);
    }
    const del = list.reduce((a, s) => a + s.backspaces, 0);
    reasons.push(del === 0 ? 'You never deleted anything.' : `You deleted ${del} time${del > 1 ? 's' : ''}.`);
    const drafts = list.flatMap(s => s.abandoned);
    if (drafts.length) reasons.push(`You wrote "${drafts[0]}" and then erased it.`);
    const longest = Math.max(0, ...list.map(s => s.longestPauseMs));
    if (longest >= 2000) reasons.push(`Your longest silence mid-answer was ${sec(longest)}.`);
    if (list.some(s => s.pastes)) reasons.push('You pasted text instead of typing it.');
    return reasons;
  }
};
