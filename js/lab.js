// Stores every session in this browser and computes the experiment results.
const Lab = {
  KEY: 'tell.sessions',

  all() {
    try { return JSON.parse(localStorage.getItem(this.KEY) || '[]'); }
    catch (e) { return []; }
  },

  add(session) {
    const a = this.all();
    a.push(session);
    try {
      localStorage.setItem(this.KEY, JSON.stringify(a));
      return true;
    } catch (e) {
      return false;
    }
  },

  clear() {
    try { localStorage.removeItem(this.KEY); } catch (e) { /* ignore */ }
  },

  stats() {
    const a = this.all();
    const by = {};
    for (const m of ['human', 'naive', 'disguised']) {
      const s = a.filter(x => x.mode === m);
      const passed = s.filter(x => x.verdict === 'human').length;
      by[m] = {
        n: s.length,
        passed,
        passRate: s.length ? passed / s.length : null,
        avgConf: mean(s.map(x => x.confidence)),
        avgTyping: mean(s.map(x => x.typingScore))
      };
    }

    const isHuman = x => x.mode === 'human';
    const matrix = {
      hh: a.filter(x => isHuman(x) && x.verdict === 'human').length,
      hm: a.filter(x => isHuman(x) && x.verdict !== 'human').length,
      mh: a.filter(x => !isHuman(x) && x.verdict === 'human').length,
      mm: a.filter(x => !isHuman(x) && x.verdict !== 'human').length
    };

    // A typing-only judge for comparison: score of 50 or more counts as "human".
    const typingCorrect = a.filter(x => (x.typingScore >= 50) === isHuman(x)).length;

    return {
      total: a.length,
      by,
      matrix,
      accuracy: a.length ? (matrix.hh + matrix.mm) / a.length : null,
      typingAccuracy: a.length ? typingCorrect / a.length : null
    };
  },

  toCSV() {
    const cols = ['id', 'date', 'mode', 'backend', 'model', 'persona', 'turns', 'verdict', 'confidence', 'decisive',
                  'typingScore', 'avgLatencyMs', 'avgRhythmCV', 'totalDeletions', 'erasedDrafts', 'pastes'];
    const esc = v => {
      const s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const rows = this.all().map(x => {
      const sig = x.transcript.filter(t => t.signals).map(t => t.signals);
      const lat = mean(sig.map(s => s.latencyMs));
      const cv = mean(sig.map(s => s.ikiCV));
      return [
        x.id, x.date, x.mode, x.backend, x.model, x.persona, x.turns, x.verdict, x.confidence, x.decisive,
        x.typingScore,
        lat == null ? '' : Math.round(lat),
        cv == null ? '' : cv.toFixed(3),
        sig.reduce((a, s) => a + s.backspaces, 0),
        sig.reduce((a, s) => a + s.abandoned.length, 0),
        sig.reduce((a, s) => a + s.pastes, 0)
      ].map(esc).join(',');
    });
    return [cols.join(','), ...rows].join('\n');
  },

  download(name, text, type) {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
};
