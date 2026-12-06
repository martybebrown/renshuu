// ── Init ──────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadMistakeData(); // refresh mistake log + weak-point profile from the gist
  const speechSpeed = localStorage.getItem('renshuu_speech_speed') || '100';
  document.getElementById('speechSpeed').value = speechSpeed;
  document.getElementById('speedVal').textContent = speechSpeed + '%';
  const vocabReinforce = localStorage.getItem('renshuu_vocab_reinforce');
  if (vocabReinforce === '0') document.getElementById('vocabReinforce').checked = false;
  const vLvlSlider = document.getElementById('vocabLevel');
  if (vLvlSlider) { const vLvl = getVocabLevel(); vLvlSlider.value = String(vLvl); setVocabLevel(vLvl); }
  const cLvlSlider = document.getElementById('convoLevel');
  if (cLvlSlider) { const cLvl = getConvoLevel(); cLvlSlider.value = String(cLvl); setConvoLevel(cLvl); }
  syncRandomMixUI();
  // Migrate old favorites format (array of IDs → array of objects)
  if (S.favorites.length && typeof S.favorites[0] === 'string') {
    S.favorites = S.favorites.map(id => SCENARIO_POOL.find(s => s.id === id)).filter(Boolean);
    localStorage.setItem('renshuu_favorites', JSON.stringify(S.favorites));
  }
  // Restore generated scenarios from session, or generate fresh
  const savedSc = sessionStorage.getItem('renshuu_scenarios');
  if (savedSc) {
    try {
      const parsed = JSON.parse(savedSc);
      if (Array.isArray(parsed) && parsed.length && typeof parsed[0] === 'object' && parsed[0].jp) {
        S.scenarios = parsed;
      } else {
        sessionStorage.removeItem('renshuu_scenarios');
      }
    } catch (_) { sessionStorage.removeItem('renshuu_scenarios'); }
  }
  if (!S.scenarios.length) {
    generateScenarios().then(() => { if (S.mode === 'roleplay') renderRoleplay(); });
    // Use fallback until generation completes
    S.scenarios = fallbackScenarios();
  }
  // English roleplay scenarios
  const savedEngSc = sessionStorage.getItem('renshuu_eng_scenarios');
  if (savedEngSc) {
    try {
      const parsed = JSON.parse(savedEngSc);
      if (Array.isArray(parsed) && parsed.length && typeof parsed[0] === 'object' && parsed[0].jp) {
        S.engScenarios = parsed;
      } else { sessionStorage.removeItem('renshuu_eng_scenarios'); }
    } catch (_) { sessionStorage.removeItem('renshuu_eng_scenarios'); }
  }
  if (!S.engScenarios.length) {
    generateEngScenarios().then(() => { if (S.mode === 'eng_roleplay') renderEngRoleplay(); });
    S.engScenarios = engFallbackScenarios();
  }
  loadCards();
});

document.addEventListener('click', e => {
  // Close settings panel when clicking outside it
  if (!e.target.closest('#settingsBtn') && !e.target.closest('#settingsPanel')) {
    const sp = document.getElementById('settingsPanel');
    if (sp && sp.style.display !== 'none') sp.style.display = 'none';
  }

  // Close mobile sidebar when clicking main content, or after tab/focus clicks
  if (!e.target.closest('aside') && !e.target.closest('#menuBtn')) {
    closeMenu();
  }

  // Close any open "New batch" custom-theme popover when clicking outside it
  if (!e.target.closest('.split-btn')) {
    document.querySelectorAll('.split-menu').forEach(m => m.setAttribute('hidden', ''));
  }

  // Drill submit button
  const btn = e.target.closest('.drill-submit[data-di]');
  if (btn) { checkDrill(parseInt(btn.dataset.di, 10)); return; }

  // Compose submit button
  const cBtn = e.target.closest('.compose-submit[data-ci]');
  if (cBtn) { submitCompose(parseInt(cBtn.dataset.ci, 10)); return; }

  // Compose revision (retry) submit button
  const rBtn = e.target.closest('.compose-revise-submit[data-cri]');
  if (rBtn) { submitRevision(parseInt(rBtn.dataset.cri, 10)); return; }

  // Drill revision (retry) submit button
  const drBtn = e.target.closest('.drill-revise-submit[data-dri]');
  if (drBtn) { submitDrillRevision(parseInt(drBtn.dataset.dri, 10)); return; }

  // Drill speak button
  const drillSpeak = e.target.closest('.drill-speak[data-sentence]');
  if (drillSpeak) { speakJapanese(drillSpeak.dataset.sentence, drillSpeak); return; }

  // Speak message aloud
  const speakBtn = e.target.closest('.speak-btn[data-mi]');
  if (speakBtn) {
    const mi = parseInt(speakBtn.dataset.mi, 10);
    if (S.mode === 'eng_roleplay') {
      const msg = S.engConvo[mi];
      if (msg) speakEnglish(msg.content, speakBtn, mi);
    } else {
      // Check RPG dialogue convo first, then regular convo
      const rpgDs = window._rpg?.inDialogue && window._rpg?.dialogueState;
      const convo = rpgDs ? rpgDs.convo : S.convo;
      const msg = convo[mi];
      if (msg) speakJapanese(msg.content, speakBtn, mi);
    }
    return;
  }

  // Audio player play/pause
  const apBtn = e.target.closest('.ap-btn[data-ap]');
  if (apBtn && _currentAudio && _currentMsgId === parseInt(apBtn.dataset.ap, 10)) {
    if (_currentAudio.paused) {
      _bdStopMs = null;
      _currentAudio.play();
      apBtn.innerHTML = IC.pause;
      apBtn.classList.add('playing');
      updatePlayer(_currentMsgId);
    } else {
      _currentAudio.pause();
      apBtn.innerHTML = IC.play;
      apBtn.classList.remove('playing');
    }
    return;
  }

  // Audio player scrub
  const apTrack = e.target.closest('.ap-track[data-ap-track]');
  if (apTrack && _currentAudio && _currentMsgId === parseInt(apTrack.dataset.apTrack, 10)) {
    const rect = apTrack.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    _bdStopMs = null;
    _currentAudio.currentTime = pct * _currentAudio.duration;
    updatePlayer(_currentMsgId);
    return;
  }

  // Click word to scrub audio — works when audio is loaded (playing or paused)
  if (_currentAudio && _wordMap?.length && _wordBounds?.length) {
    const wordEl = e.target.closest('.wt, [data-rt]');
    if (wordEl) {
      const wm = _wordMap.find(m => m.el === wordEl);
      if (wm) {
        const wb = _wordBounds.find(b => b.plainOffset < wm.end && b.plainOffset + b.plainLen > wm.start);
        if (wb) {
          _bdStopMs = null;
          _currentAudio.currentTime = wb.ms / 1000;
          updatePlayer(_currentMsgId);
          // Also show furigana on the clicked word
          document.querySelectorAll('[data-rt].active').forEach(x => x.classList.remove('active'));
          if (wordEl.hasAttribute('data-en')) wordEl.classList.add('active');
          return;
        }
      }
    }
  }

  // Next sentence in breakdown
  const prevBtn = e.target.closest('.bd-prev-btn[data-mi]');
  if (prevBtn && !prevBtn.disabled) {
    breakdownPrev(parseInt(prevBtn.dataset.mi, 10));
    return;
  }

  const nextBtn = e.target.closest('.bd-next-btn[data-mi]');
  if (nextBtn && !nextBtn.disabled) {
    breakdownNext(parseInt(nextBtn.dataset.mi, 10));
    return;
  }

  // Break down message
  const bdBtn = e.target.closest('.breakdown-btn[data-mi]');
  if (bdBtn) {
    const mi = parseInt(bdBtn.dataset.mi, 10);
    if (S.mode === 'eng_roleplay') {
      const msg = S.engConvo[mi];
      if (msg) breakdownEngMessage(msg, bdBtn, mi);
    } else {
      // Check RPG dialogue convo first, then regular convo
      const rpgDs = window._rpg?.inDialogue && window._rpg?.dialogueState;
      const convo = rpgDs ? rpgDs.convo : S.convo;
      const msg = convo[mi];
      if (msg) breakdownMessage(msg, bdBtn, mi);
    }
    return;
  }

  // Furigana click-to-reveal
  const el = e.target.closest('[data-rt][data-en]');
  const wasActive = el?.classList.contains('active');
  document.querySelectorAll('[data-rt].active').forEach(x => x.classList.remove('active'));
  if (el && !wasActive) el.classList.add('active');
});

document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  // Custom-theme input in the "New batch" split menu: Enter generates.
  const themeInp = e.target.closest('.batch-theme-input');
  if (themeInp) {
    e.preventDefault();
    applyComposeThemeFromMenu(themeInp.parentElement.querySelector('.btn'));
    return;
  }
  // Compose textarea: Enter submits; Shift+Enter inserts a newline.
  const cInp = e.target.closest('.compose-input[data-ci]');
  if (cInp) {
    if (!e.shiftKey) {
      e.preventDefault();
      submitCompose(parseInt(cInp.dataset.ci, 10));
    }
    return;
  }
  // Compose revision textarea: Enter submits the revised attempt.
  const rInp = e.target.closest('.compose-revision-textarea[data-cri]');
  if (rInp) {
    if (!e.shiftKey) {
      e.preventDefault();
      submitRevision(parseInt(rInp.dataset.cri, 10));
    }
    return;
  }
  // Drill revision input: Enter submits the revised answer.
  const drInp = e.target.closest('.drill-revision-input[data-dri]');
  if (drInp) {
    e.preventDefault();
    submitDrillRevision(parseInt(drInp.dataset.dri, 10));
    return;
  }
  const inp = e.target.closest('.answer-input[data-di]');
  if (!inp) return;
  e.preventDefault();
  checkDrill(parseInt(inp.dataset.di, 10));
});

// ── Icons (inline SVGs for use in template literals) ─────────────────────────
const IC = {
  volume:   '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
  book:     '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>',
  ff:       '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 19 22 12 13 5 13 19"/><polygon points="2 19 11 12 2 5 2 19"/></svg>',
  star:     '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  reset:    '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>',
  back:     '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>',
  kebab:    '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></svg>',
  send:     '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>',
  map:      '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" x2="9" y1="3" y2="18"/><line x1="15" x2="15" y1="6" y2="21"/></svg>',
  x:        '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
  play:     '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 3 20 12 6 21 6 3"/></svg>',
  pause:    '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/></svg>',
  loader:   '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="spin-icon"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>',
  chevL:    '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
  chevLL:   '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m11 17-5-5 5-5"/><path d="m18 17-5-5 5-5"/></svg>',
  chevRR:   '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 17 5-5-5-5"/><path d="m13 17 5-5-5-5"/></svg>',
  refresh:  '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>',
  bulb:     '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"/></svg>',
  chevD:    '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
  mic:      '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>',
  sparkle:  '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/></svg>',
};

// Lightweight transient toast (uses the .renshuu-toast styles)
function showToast(msg, isErr) {
  let t = document.querySelector('.renshuu-toast');
  if (!t) { t = document.createElement('div'); t.className = 'renshuu-toast'; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.toggle('err', !!isErr);
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(t._hide);
  t._hide = setTimeout(() => t.classList.remove('show'), 2600);
}

// ── Speech-to-text (modular) ──────────────────────────────────────────────────
// Web Speech API dictation that targets any <input>/<textarea>. Drop a mic
// button next to a field with micButtonHTML(targetId); it transcribes speech
// into that field. Reused by Compose and Roleplay.
const Mic = (() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const supported = !!SR;
  let active = null; // { rec, btn, target, base }

  // Web Speech returns no punctuation, and it settles a result whenever the
  // speaker pauses — so a chunk boundary is a breath, not a sentence. Closing
  // every chunk planted full stops mid-clause, so instead a chunk is only ended
  // when it reads like the end of a sentence. A missing full stop is far less
  // disruptive than one in the wrong place, so the rules stay conservative.
  const SENTENCE_END = /[。．.!?！？…]["'”’)）」』]*$/;

  // Endings that keep a clause open: particles, te-form, connectives. Tested
  // first, so 「行くから」 runs on into the next chunk while 「行く」 stops.
  const JA_OPEN = /(?:から|まで|より|けど|けれど|ので|のに|たら|なら|れば|ながら|[はがをにへとやものでてし])$/;

  // Endings that close one: polite forms, plain verbs, い-adjectives and the
  // past た/だ, each optionally trailed by a final particle (ね / よ / かな…).
  const JA_CLOSE = /(?:ません|ください|なさい|[ぁ-んァ-ヶー一-龥][いうくぐすつぬぶむるただ])(?:[ねよなかわぞぜさ]|かな|かね|よね)?$/;

  // Japanese only. English chunks carry no reliable cue mid-stream, so they are
  // left bare and closed once when dictation stops.
  function closeSentence(chunk, ja) {
    if (!ja || SENTENCE_END.test(chunk) || JA_OPEN.test(chunk)) return chunk;
    return JA_CLOSE.test(chunk) ? chunk + '。' : chunk;
  }

  function cleanup() {
    if (active && active.btn) active.btn.classList.remove('recording');
    active = null;
  }

  function stop() {
    if (active && active.rec) { try { active.rec.stop(); } catch (_) {} }
  }

  function start(btn, target, lang) {
    const rec = new SR();
    rec.lang = lang || 'ja-JP';
    rec.interimResults = true;
    rec.continuous = true;
    // Append to whatever is already in the field, on a fresh line if non-empty.
    const existing = target.value || '';
    const base = existing && !/\s$/.test(existing) ? existing + ' ' : existing;
    active = { rec, btn, target, base };
    btn.classList.add('recording');

    rec.onresult = (e) => {
      if (!target.isConnected) { stop(); return; }
      // Japanese runs sentences together; Latin scripts need a space between.
      const ja = /^ja/i.test(rec.lang);
      let txt = '';
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        let chunk = r[0].transcript.trim();
        if (!chunk) continue;
        if (r.isFinal) chunk = closeSentence(chunk, ja);
        if (txt && !ja) txt += ' ';
        txt += chunk;
      }
      target.value = active.base + txt;
      target.dispatchEvent(new Event('input', { bubbles: true }));
    };
    rec.onend = () => {
      // The speaker has stopped, so the trailing chunk really is the end —
      // unless it runs on into a clause that never arrived.
      const ja = /^ja/i.test(rec.lang);
      const tail = (target.value || '').slice(base.length).trim();
      if (tail && !SENTENCE_END.test(tail) && !(ja && JA_OPEN.test(tail))) {
        target.value = base + tail + (ja ? '。' : '.');
        target.dispatchEvent(new Event('input', { bubbles: true }));
      }
      cleanup();
      try { target.focus(); } catch (_) {}
    };
    rec.onerror = (ev) => {
      cleanup();
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        showToast('Microphone blocked — allow mic access for this site', true);
      } else if (ev.error !== 'aborted' && ev.error !== 'no-speech') {
        showToast('Speech input error: ' + ev.error, true);
      }
    };
    try { rec.start(); } catch (_) { cleanup(); }
  }

  function toggle(btn) {
    if (!supported) { showToast('Speech input isn’t supported in this browser', true); return; }
    const target = document.getElementById(btn.dataset.micTarget);
    if (!target) return;
    if (active && active.btn === btn) { stop(); return; }
    if (active) stop();
    start(btn, target, btn.dataset.micLang);
  }

  return { supported, toggle, stop };
})();

// Inline handler target (function declarations are reachable from onclick="")
function micToggle(btn) { Mic.toggle(btn); }

// Returns a mic button bound to the given field id, or '' when unsupported.
function micButtonHTML(targetId, lang = 'ja-JP') {
  if (!Mic.supported) return '';
  return `<button type="button" class="mic-btn" data-mic-target="${targetId}" data-mic-lang="${lang}" onclick="micToggle(this)" title="Speak — click to start/stop dictation" aria-label="Dictate by voice">${IC.mic}</button>`;
}

// ── State ─────────────────────────────────────────────────────────────────────
const S = {
  mode: 'drill',
  focus: new Set(['n', 'y', 'm']),
  // When on, pickWords samples uniformly across the active tiers instead of
  // skewing the draw towards young and new vocabulary.
  randomMix: localStorage.getItem('renshuu_random_mix') === '1',
  cards: { new: [], young: [], mature: [] },
  drills: [],
  compose: { theme: '', themeJp: '', prompts: [], pendingTheme: '' },
  scenario: null,
  scenarios: [],
  favorites: JSON.parse(localStorage.getItem('renshuu_favorites') || '[]'),
  convo: [],
  sysPrompt: '',
  sessionWords: [],
  sierraMode: true,
  // English roleplay (reverse mode)
  engScenario: null,
  engScenarios: [],
  engFavorites: JSON.parse(localStorage.getItem('renshuu_eng_favorites') || '[]'),
  engConvo: [],
  engSysPrompt: '',
  // Mistake log + AI-distilled weak-point profile (the "teacher's notes")
  mistakes: JSON.parse(localStorage.getItem('renshuu_mistakes') || '[]'),
  weakPoints: JSON.parse(localStorage.getItem('renshuu_weakpoints') || 'null'),
  analyzing: false,
  // Leech Fixer — mnemonic-based recovery for troublesome ("leech") cards
  leech: {
    phase: 'start',        // 'start' | 'learn' | 'test' | 'done'
    cards: [],             // leech cards pulled from Anki
    queue: [],             // session working set (cards being fixed this round)
    idx: 0,                // current position in queue
    loading: false,
    testInput: '',
    testResult: null,      // null | 'correct' | 'wrong'
    revealed: false,
  },
  // Cached generated mnemonics, keyed by card id → { mnemonics:[{hook,explanation}], jp, en, rd }
  mnemonics: JSON.parse(localStorage.getItem('renshuu_mnemonics') || '{}'),
};


// ── AnkiConnect ───────────────────────────────────────────────────────────────
// Deck that one-click "mined" vocab (from roleplay breakdowns) is added to.
const MINED_DECK = 'Renshuu Mined';

async function anki(action, params = {}) {
  const r = await fetch('http://localhost:8765', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, version: 6, params }),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

function stripHtml(s) {
  const d = document.createElement('div');
  d.innerHTML = s || '';
  return d.textContent.trim();
}

const JP_CHAR_RX = /[\u3040-\u30ff\u4e00-\u9fff]/;

// "だれが新宿に行きましたか (dare ga Shinjuku ni ikimashita ka)." → drop the romaji gloss.
function stripRomajiGloss(s) {
  return s.replace(/\s*[（(][^（）()]*[A-Za-z][^（）()]*[)）][\s.。]*$/, '').trim();
}

// Recover the plain meaning from an exam-style question:
//   "Translate the phrase: 'Who went to Shinjuku?'" → "Who went to Shinjuku?"
//   "What is an architect called in Japanese?"      → "an architect"
//   "What is the Japanese word for the equator?"    → "the equator"
function cleanQuizPrompt(s) {
  let t = (s || '').trim();
  const afterColon = t.match(/^(?:translate|say|write|give)\b[^:]{0,40}:\s*(.+)$/is);
  if (afterColon) t = afterColon[1];
  const asked =
    t.match(/^what (?:is|are)\s+(.+?)(?:\s+called)?\s+in japanese\s*[?.]?$/i) ||
    t.match(/^what (?:is|are)\s+the\s+(?:\w+\s+)?japanese\s+(?:word|term|name)\s+for\s+(.+?)\s*[?.]?$/i);
  if (asked) t = asked[1];
  return t.replace(/^['"“‘]+|['"”’]+$/g, '').trim();
}

// Anki decks mix several card shapes. Two of them look like junk but hold real
// vocabulary: quiz prompts that bury the word in brackets ("What is 'masui'
// (麻酔)?"), and reversed cards where the Japanese sits on the answer side.
// Left unrepaired these would blank out an English exam question in a drill and
// bloat the roleplay vocab list, so recover the underlying word or sentence and
// tag what we ended up with.
function salvageCard(c) {
  let { jp, en } = c;

  // Reversed card: the question is English and the answer holds the Japanese.
  if (!JP_CHAR_RX.test(jp) && JP_CHAR_RX.test(en)) {
    const question = jp;
    jp = en;
    en = cleanQuizPrompt(question) || question;
  }

  // The Japanese side may still be wrapped as "kenchikuka (建築家)",
  // "建築家 (kenchikuka)." or "What is 'masui' (麻酔)?" — reduce it to the word.
  if (JP_CHAR_RX.test(jp) && /[A-Za-z]/.test(jp)) {
    const bracketedJp = jp.match(/[（(]\s*([^（）()]*[\u3040-\u30ff\u4e00-\u9fff][^（）()]*?)\s*[)）]/);
    jp = bracketedJp ? bracketedJp[1].trim() : stripRomajiGloss(jp);
    if (en === c.en) en = cleanQuizPrompt(c.en) || c.en;
  }
  // "イノシシ／猪" — keep the first spelling.
  jp = jp.split(/[／/]/)[0].trim().replace(/[。.]+$/, '');

  // 'word' entries are safe to drill and to list as known vocabulary; 'phrase'
  // entries are full sentences, useful as grammar patterns but not as answers.
  const kind = JP_CHAR_RX.test(jp) && jp.length <= 12 && !/[A-Za-z]{4}/.test(jp) ? 'word' : 'phrase';
  return { ...c, jp, en, kind };
}

function parseCard(info) {
  const f = info.fields;
  const keys = Object.keys(f);
  const JP = ['Expression','Front','Word','Japanese','表現','語句','単語'];
  const EN = ['Meaning','Back','Definition','English','意味','訳'];
  const RD = ['Reading','Kana','Furigana','読み','読み方'];
  const jk = JP.find(k => f[k]?.value) || keys[0];
  const ek = EN.find(k => f[k]?.value) || keys[Math.min(1, keys.length - 1)];
  const rk = RD.find(k => f[k]?.value);
  return salvageCard({
    id: info.cardId,
    jp: stripHtml(f[jk]?.value),
    en: stripHtml(f[ek]?.value),
    rd: rk ? stripHtml(f[rk]?.value) : '',
  });
}

async function fetchBatch(ids) {
  if (!ids.length) return [];
  const out = [];
  for (let i = 0; i < ids.length; i += 50) {
    const batch = await anki('cardsInfo', { cards: ids.slice(i, i + 50) });
    out.push(...batch.map(parseCard).filter(c => c.jp));
  }
  return out;
}

async function loadCards() {
  const btn = document.getElementById('loadBtn');
  btn.disabled = true; btn.classList.add('spinning');
  setDot('', 'connecting…');

  try {
    // Populate deck dropdown (preserve current selection if any)
    const deckSel = document.getElementById('deckFilter');
    const savedDeck = deckSel.value;
    try {
      const names = await anki('deckNames');
      names.sort((a, b) => a.localeCompare(b));
      deckSel.innerHTML = '<option value="">All decks</option>' +
        names.map(n => `<option value="${escHtml(n)}"${n === savedDeck ? ' selected' : ''}>${escHtml(n)}</option>`).join('');
      localStorage.setItem('renshuu_decks', JSON.stringify(names));
    } catch (_) {
      const cd = localStorage.getItem('renshuu_decks');
      if (cd) {
        const names = JSON.parse(cd);
        deckSel.innerHTML = '<option value="">All decks</option>' +
          names.map(n => `<option value="${escHtml(n)}"${n === savedDeck ? ' selected' : ''}>${escHtml(n)}</option>`).join('');
      }
    }

    const df = document.getElementById('deckFilter').value.trim();
    const pfx = df ? `deck:"${df}" ` : '';

    const [nIds, lIds, yIds, mIds] = await Promise.all([
      anki('findCards', { query: `${pfx}is:new` }),
      anki('findCards', { query: `${pfx}is:learn` }),
      anki('findCards', { query: `${pfx}is:review prop:ivl<21` }),
      anki('findCards', { query: `${pfx}is:review prop:ivl>=21` }),
    ]);

    const youngAll = [...new Set([...lIds, ...yIds])];

    const [nc, yc, mc] = await Promise.all([
      fetchBatch(nIds),
      fetchBatch(youngAll),
      fetchBatch(mIds),
    ]);

    S.cards = { new: nc, young: yc, mature: mc };
    document.getElementById('cntNew').textContent = nc.length;
    document.getElementById('cntYoung').textContent = yc.length;
    document.getElementById('cntMature').textContent = mc.length;

    const cachePayload = JSON.stringify({ cards: S.cards, timestamp: Date.now() });
    localStorage.setItem('renshuu_cards', cachePayload);
    gistPush(S.cards); // fire-and-forget — sync to gist in background

    document.getElementById('corsNotice').style.display = 'none';
    setDot('on', 'anki connected');
    renderMode();
  } catch (e) {
    // Try gist first, then local cache
    const loadFromData = ({ cards, timestamp }) => {
      S.cards = cards;
      document.getElementById('cntNew').textContent = cards.new.length;
      document.getElementById('cntYoung').textContent = cards.young.length;
      document.getElementById('cntMature').textContent = cards.mature.length;
      document.getElementById('corsNotice').style.display = 'none';
      const mins = Math.round((Date.now() - timestamp) / 60000);
      const age = mins < 60 ? `${mins}m ago` : mins < 1440 ? `${Math.round(mins / 60)}h ago` : `${Math.round(mins / 1440)}d ago`;
      setDot('', `cached · synced ${age}`);
      renderMode();
    };
    try {
      const gistData = await gistFetch();
      if (gistData?.cards) {
        localStorage.setItem('renshuu_cards', JSON.stringify(gistData));
        // Restore favorites from gist if present
        if (gistData.favorites?.length) {
          S.favorites = gistData.favorites;
          localStorage.setItem('renshuu_favorites', JSON.stringify(S.favorites));
        }
        loadFromData(gistData);
        btn.disabled = false; btn.classList.remove('spinning');
        return;
      }
    } catch (_) {}
    const cached = localStorage.getItem('renshuu_cards');
    if (cached) {
      try {
        loadFromData(JSON.parse(cached));
        btn.disabled = false; btn.classList.remove('spinning');
        return;
      } catch (_) {}
    }
    setDot('err', 'error');
    showBanner(e.message.includes('fetch')
      ? 'Cannot reach AnkiConnect. Is Anki running? Check CORS config.'
      : e.message);
    markSplashReady();
  }

  btn.disabled = false; btn.classList.remove('spinning');
}

function setDot(cls, txt) {
  document.getElementById('dot').className = `dot ${cls}`;
  document.getElementById('statusText').textContent = txt;
}

function showBanner(msg) {
  const el = document.getElementById('corsNotice');
  el.style.display = 'block';
  el.innerHTML = `<strong>Error:</strong> ${msg}`;
}

// ── Gist sync ─────────────────────────────────────────────────────────────────
const GIST_FILE = 'renshuu-cards.json';
const GIST_DESC = 'renshuu-cards';

async function gistGetId() {
  let id = localStorage.getItem('renshuu_gist_id');
  if (id) return id;
  const list = await fetch('/.netlify/functions/gist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'list' }),
  }).then(r => r.json());
  if (!Array.isArray(list)) return null;
  const found = list.find(g => g.description === GIST_DESC && g.files?.[GIST_FILE]);
  if (found) { localStorage.setItem('renshuu_gist_id', found.id); return found.id; }
  return null;
}

// Debounced gist push for favorites changes
let _gistPushTimer = null;
function gistPushAll() {
  clearTimeout(_gistPushTimer);
  _gistPushTimer = setTimeout(() => gistPush(S.cards), 2000);
}

async function gistPush(cards) {
  const content = JSON.stringify({ cards, favorites: S.favorites, timestamp: Date.now() });
  let id = await gistGetId();
  if (id) {
    await fetch('/.netlify/functions/gist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update', id, file: GIST_FILE, content }),
    });
  } else {
    const r = await fetch('/.netlify/functions/gist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create', description: GIST_DESC, file: GIST_FILE, content }),
    }).then(r => r.json());
    if (r.id) localStorage.setItem('renshuu_gist_id', r.id);
  }
}

async function gistFetch() {
  const id = await gistGetId();
  if (!id) return null;
  const gist = await fetch('/.netlify/functions/gist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'get', id }),
  }).then(r => r.json());
  const raw = gist.files?.[GIST_FILE]?.content;
  return raw ? JSON.parse(raw) : null;
}

// Generic per-file gist read/write (reuses the same gist as the cards file).
// Writes only when a gist already exists — otherwise we rely on localStorage
// until the cards sync creates the gist, to avoid fragmenting into many gists.
async function gistPushFile(file, obj) {
  const id = await gistGetId();
  if (!id) return;
  await fetch('/.netlify/functions/gist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'update', id, file, content: JSON.stringify(obj) }),
  });
}
async function gistFetchFile(file) {
  const id = await gistGetId();
  if (!id) return null;
  const gist = await fetch('/.netlify/functions/gist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'get', id }),
  }).then(r => r.json());
  const raw = gist.files?.[file]?.content;
  return raw ? JSON.parse(raw) : null;
}

// ── Mistake log + weak-point analysis ─────────────────────────────────────────
const MISTAKES_FILE = 'renshuu-mistakes.json';
const WEAK_FILE = 'renshuu-weakpoints.json';
const MAX_MISTAKES = 200;       // rolling cap — keeps gist storage small
const ANALYZE_THRESHOLD = 20;   // new mistakes needed before a re-analysis runs
const ANALYZE_FIRST_RUN = 60;   // mistakes to seed the very first profile

function clip(s, n) { s = String(s || '').trim(); return s.length > n ? s.slice(0, n) : s; }

let _mistakePushTimer = null;
function scheduleMistakePush() {
  clearTimeout(_mistakePushTimer);
  _mistakePushTimer = setTimeout(() => gistPushFile(MISTAKES_FILE, S.mistakes), 4000);
}

// Record one corrected mistake. wrote = what the student wrote, fix = corrected
// form. Cheap, deduped against no-op corrections; bounded; debounced to gist.
function logMistake({ src, wrote, fix, note, idea, constraint }) {
  wrote = clip(wrote, 200); fix = clip(fix, 200);
  if (!wrote || !fix) return;
  const norm = s => s.replace(/[\s。、！？.,!?]/g, '');
  if (norm(wrote) === norm(fix)) return; // nothing actually changed
  const e = { t: Math.floor(Date.now() / 1000), src, wrote, fix };
  if (note) e.note = clip(note, 240);
  if (idea) e.idea = clip(idea, 160);
  if (constraint) e.cn = clip(constraint, 60);
  S.mistakes.push(e);
  if (S.mistakes.length > MAX_MISTAKES) S.mistakes = S.mistakes.slice(-MAX_MISTAKES);
  localStorage.setItem('renshuu_mistakes', JSON.stringify(S.mistakes));
  scheduleMistakePush();
  if (newMistakeCount() >= ANALYZE_THRESHOLD) analyzeWeakPoints();
  else renderFocusSidebar();
}

// Pull the log + profile from the gist on startup (authoritative across devices).
async function loadMistakeData() {
  try {
    const [m, w, mn] = await Promise.all([gistFetchFile(MISTAKES_FILE), gistFetchFile(WEAK_FILE), gistFetchFile(MNEMO_FILE)]);
    if (Array.isArray(m)) {
      S.mistakes = m.slice(-MAX_MISTAKES);
      localStorage.setItem('renshuu_mistakes', JSON.stringify(S.mistakes));
    }
    if (w && w.weakPoints) {
      S.weakPoints = w;
      localStorage.setItem('renshuu_weakpoints', JSON.stringify(w));
    }
    if (mn && typeof mn === 'object') {
      S.mnemonics = { ...S.mnemonics, ...mn };
      localStorage.setItem('renshuu_mnemonics', JSON.stringify(S.mnemonics));
    }
  } catch (_) {}
  renderFocusSidebar();
}

function newMistakeCount() {
  const through = S.weakPoints?.analyzedThrough || 0;
  return S.mistakes.filter(m => m.t > through).length;
}

// Incrementally update the weak-point profile. Feeds the existing profile +
// only the NEW mistakes to Claude, so cost stays flat as history grows.
async function analyzeWeakPoints(force = false) {
  if (S.analyzing) return S.weakPoints;
  if (S.mistakes.length === 0) return S.weakPoints;
  const profile = S.weakPoints;
  const through = profile?.analyzedThrough || 0;
  const fresh = S.mistakes.filter(m => m.t > through);
  if (!force && fresh.length < ANALYZE_THRESHOLD) return profile;

  // First run analyses a recent window; later runs only the new mistakes.
  const toAnalyze = profile ? fresh : S.mistakes.slice(-ANALYZE_FIRST_RUN);
  if (toAnalyze.length === 0) return profile;

  S.analyzing = true;
  try {
    const lines = toAnalyze.map(m => {
      const where = m.src === 'r' ? 'roleplay' : 'compose';
      const ctx = m.idea ? ` | task: ${m.idea}` : '';
      const cn = m.cn ? ` | required pattern: ${m.cn}` : '';
      const nt = m.note ? ` | tutor note: ${m.note}` : '';
      return `(${where}) wrote: "${m.wrote}" → fix: "${m.fix}"${ctx}${cn}${nt}`;
    }).join('\n');

    const prior = profile ? JSON.stringify({ weakPoints: profile.weakPoints, summary: profile.summary }) : 'none yet';

    const sys = `You are an expert Japanese teacher keeping private longitudinal notes on ONE student's recurring errors, exactly as a professional tutor would between lessons.
You receive the CURRENT error profile (may be empty) and a batch of NEW mistakes. Each mistake shows what the student wrote and the corrected form (sometimes with the task and a tutor note).
Your job: diagnose the UNDERLYING competence gaps, not surface slips. For each mistake, mentally diff wrote→fix and ask "what rule does the student not yet control?" Then maintain the profile:
- The NEW MISTAKES below are the student's MOST RECENT work. Weight recency heavily: a gap they are getting wrong RIGHT NOW matters far more than one they struggled with long ago. The profile must track what they're struggling with *now*, weighted against their past.
- Reinforce existing weak points when these recent mistakes show the same gap (raise severity, set trend "persistent"). When an existing gap does NOT appear in this recent batch, DECAY it — lower its severity and set trend "improving" — and let long-dormant gaps drift down the list.
- Add genuinely new weak points (trend "new") only when there is real evidence.
- Be specific and diagnostic: "に vs で — marks location of existence vs action" NOT "particles"; "transitive/intransitive pairs (なる vs する, 開く vs 開ける)" NOT "verbs".
- Order so the student's CURRENT struggles come first: rank by recent activity, using severity as the tiebreaker. Keep up to 15 weak points so smaller and emerging gaps stay tracked, but the top of the list must reflect what they're getting wrong now.
Return STRICT JSON only, no prose, no fences:
{
  "weakPoints": [
    { "id": "kebab-case-stable-id", "label": "short specific name", "category": "particles|conjugation|transitivity|word-choice|word-order|politeness|tense-aspect|counters|other", "diagnosis": "one sentence: the rule the student is missing and how to fix it", "examples": ["wrote → fix"], "severity": 1, "trend": "new|persistent|improving" }
  ],
  "summary": "2-3 sentences: the student's overall pattern and what to drill next, in plain encouraging language."
}`;

    const msg = `CURRENT PROFILE:\n${prior}\n\nNEW MISTAKES (${toAnalyze.length}):\n${lines}`;
    const raw = await claude([{ role: 'user', content: msg }], sys, 2500);
    const parsed = parseLooseJSON(raw);
    const maxT = toAnalyze.reduce((a, m) => Math.max(a, m.t), through);
    // Recency-weighted ordering: actively-recurring gaps ("new"/"persistent")
    // outrank ones that are fading ("improving"), with severity as the lever
    // within each. Keeps "what I'm struggling with now" at the top.
    const recencyWeight = t => (t === 'improving' ? 0.45 : t === 'new' ? 1.2 : 1);
    const score = w => (w.severity || 1) * recencyWeight(w.trend);
    const weakPoints = (Array.isArray(parsed.weakPoints) ? parsed.weakPoints : [])
      .slice()
      .sort((a, b) => score(b) - score(a))
      .slice(0, 15);
    S.weakPoints = {
      updated: Math.floor(Date.now() / 1000),
      analyzedThrough: maxT,
      mistakeCount: S.mistakes.length,
      weakPoints,
      summary: parsed.summary || '',
    };
    localStorage.setItem('renshuu_weakpoints', JSON.stringify(S.weakPoints));
    gistPushFile(WEAK_FILE, S.weakPoints);
  } catch (e) {
    showToast('Weak-point analysis failed: ' + e.message, true);
  } finally {
    S.analyzing = false;
  }
  renderFocusSidebar();
  return S.weakPoints;
}

// ── Util ──────────────────────────────────────────────────────────────────────
function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ── Romaji helpers (fallback if wanakana CDN is unavailable) ──────────────────
const _H2R2 = {
  'きゃ':'kya','きゅ':'kyu','きょ':'kyo','しゃ':'sha','しゅ':'shu','しょ':'sho',
  'ちゃ':'cha','ちゅ':'chu','ちょ':'cho','にゃ':'nya','にゅ':'nyu','にょ':'nyo',
  'ひゃ':'hya','ひゅ':'hyu','ひょ':'hyo','みゃ':'mya','みゅ':'myu','みょ':'myo',
  'りゃ':'rya','りゅ':'ryu','りょ':'ryo','ぎゃ':'gya','ぎゅ':'gyu','ぎょ':'gyo',
  'じゃ':'ja','じゅ':'ju','じょ':'jo','びゃ':'bya','びゅ':'byu','びょ':'byo',
  'ぴゃ':'pya','ぴゅ':'pyu','ぴょ':'pyo',
};
const _H2R1 = {
  'あ':'a','い':'i','う':'u','え':'e','お':'o',
  'か':'ka','き':'ki','く':'ku','け':'ke','こ':'ko',
  'が':'ga','ぎ':'gi','ぐ':'gu','げ':'ge','ご':'go',
  'さ':'sa','し':'shi','す':'su','せ':'se','そ':'so',
  'ざ':'za','じ':'ji','ず':'zu','ぜ':'ze','ぞ':'zo',
  'た':'ta','ち':'chi','つ':'tsu','て':'te','と':'to',
  'だ':'da','で':'de','ど':'do',
  'な':'na','に':'ni','ぬ':'nu','ね':'ne','の':'no',
  'は':'ha','ひ':'hi','ふ':'fu','へ':'he','ほ':'ho',
  'ば':'ba','び':'bi','ぶ':'bu','べ':'be','ぼ':'bo',
  'ぱ':'pa','ぴ':'pi','ぷ':'pu','ぺ':'pe','ぽ':'po',
  'ま':'ma','み':'mi','む':'mu','め':'me','も':'mo',
  'や':'ya','ゆ':'yu','よ':'yo',
  'ら':'ra','り':'ri','る':'ru','れ':'re','ろ':'ro',
  'わ':'wa','を':'wo','ん':'n','ー':'',
};
function hiraToRomaji(str) {
  let out = '', i = 0;
  while (i < str.length) {
    const two = str.slice(i, i + 2);
    if (_H2R2[two]) { out += _H2R2[two]; i += 2; continue; }
    if (str[i] === 'っ') {
      const nxt = _H2R1[str[i + 1]] || _H2R2[str.slice(i + 1, i + 3)] || '';
      out += nxt ? nxt[0] : 'tt'; i++; continue;
    }
    out += _H2R1[str[i]] || str[i]; i++;
  }
  return out;
}
function readingToRomaji(hira) {
  try { return wanakana.toRomaji(hira).toLowerCase(); } catch (_) {}
  return hiraToRomaji(hira).toLowerCase();
}
function inputToHira(romaji) {
  try { return wanakana.toHiragana(romaji, { passRomaji: false }); } catch (_) {}
  return romaji; // can't convert without wanakana; romaji comparison covers it
}

// Levenshtein edit distance — used for fuzzy drill answer matching
function levenshtein(a, b) {
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const row = [...Array(b.length + 1).keys()];
  for (let i = 0; i < a.length; i++) {
    let prev = i + 1;
    for (let j = 0; j < b.length; j++) {
      const next = a[i] === b[j] ? row[j] : 1 + Math.min(row[j], row[j + 1], prev);
      row[j] = prev; prev = next;
    }
    row[b.length] = prev;
  }
  return row[b.length];
}

function toggleSettings() {
  const p = document.getElementById('settingsPanel');
  if (!p) return;
  p.style.display = p.style.display === 'none' ? 'block' : 'none';
}

function submitSettings() {
  toggleSettings();
}

function toggleMenu() {
  document.querySelector('aside').classList.toggle('sidebar-open');
}
function closeMenu() {
  document.querySelector('aside')?.classList.remove('sidebar-open');
}
function toggleSidebar() {
  const layout = document.getElementById('layout');
  const btn = document.getElementById('sidebarToggle');
  layout.classList.toggle('sidebar-collapsed');
  const collapsed = layout.classList.contains('sidebar-collapsed');
  btn.classList.toggle('active', !collapsed);
  btn.title = collapsed ? 'Show sidebar' : 'Hide sidebar';
  localStorage.setItem('renshuu_sidebar', collapsed ? '0' : '1');
}
// Restore sidebar state on load
if (localStorage.getItem('renshuu_sidebar') === '0') {
  document.getElementById('layout')?.classList.add('sidebar-collapsed');
  const tb = document.getElementById('sidebarToggle');
  if (tb) { tb.classList.remove('active'); tb.title = 'Show sidebar'; }
}

// Strip all HTML except <span data-rt="...">, preserving data-en and data-new
function safeAnnotated(html) {
  const div = document.createElement('div');
  div.innerHTML = html || '';
  div.querySelectorAll('*').forEach(el => {
    if (el.tagName === 'SPAN' && (el.hasAttribute('data-rt') || el.hasAttribute('data-new'))) {
      [...el.attributes].forEach(a => {
        if (!['data-rt', 'data-en', 'data-new'].includes(a.name)) el.removeAttribute(a.name);
      });
    } else {
      el.replaceWith(...el.childNodes);
    }
  });
  return div.innerHTML;
}

// Convert [[word|reading|english]] or [[word|reading|english|0or1]] markers → spans.
// The 4th pipe field (new flag) is optional.
function buildAnnotated(body) {
  return (body || '')
    // 3-value: [[word|reading|english]] with optional |0/1 flag
    .replace(
      /\[\[([^\[\]|]+)\|([^\[\]|]+)\|([^\[\]|]+)(?:\|([01]))?\]\]/g,
      (_, word, rt, en, isNew) => {
        const newAttr = isNew === '1' ? ' data-new="1"' : '';
        return `<span data-rt="${rt.trim()}" data-en="${en.trim()}"${newAttr}>${word.trim()}</span>`;
      }
    )
    // 2-value: [[kanji|reading]] — no English
    .replace(
      /\[\[([^\[\]|]+)\|([^\[\]|]+)\]\]/g,
      (_, word, rt) => `<span data-rt="${rt.trim()}">${word.trim()}</span>`
    );
}

// Format *action* text as styled blocks (RPG mode only)
function formatActions(html) {
  return html.replace(/\*([^*]+)\*/g, '<span class="rpg-action">$1</span>');
}

// Strip [[word|reading|english]] markers and *action* markers, keeping just the surface text
function stripMarkers(text) {
  return (text || '')
    .replace(/\[\[([^\[\]|]+)\|[^\[\]]+\]\]/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1');
}

// Cancel any in-progress speech
let _azureSynth = null;
let _currentAudio = null;
let _currentMsgId = null;
let _apRAF = null;
let _wordBounds = null;
let _wordMap = null;
// When set (ms), the shared player auto-pauses at this point — used to play a single breakdown sentence.
let _bdStopMs = null;

function cancelSpeech() {
  if (window.speechSynthesis) speechSynthesis.cancel();
  if (_azureSynth) { _azureSynth.close(); _azureSynth = null; }
  if (_currentAudio) { _currentAudio.pause(); _currentAudio = null; }
  if (_apRAF) { cancelAnimationFrame(_apRAF); _apRAF = null; }
  document.querySelectorAll('.speak-btn.speaking').forEach(b => b.classList.remove('speaking'));
  // Hide all players and reset
  document.querySelectorAll('.audio-player').forEach(p => { p.style.display = 'none'; });
  document.querySelectorAll('.ap-btn').forEach(b => { b.innerHTML = IC.play; b.classList.remove('playing'); });
  document.querySelectorAll('.w-active').forEach(el => el.classList.remove('w-active'));
  _wordBounds = null;
  _wordMap = null;
  _currentMsgId = null;
  _bdStopMs = null;
}

function fmtTime(s) {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return m + ':' + (sec < 10 ? '0' : '') + sec;
}

function updatePlayer(msgId) {
  const player = document.getElementById('ap-' + msgId);
  if (!player || !_currentAudio) return;
  // Stop at the end of a single breakdown sentence when a stop-point is set.
  if (_bdStopMs != null && _currentAudio.currentTime * 1000 >= _bdStopMs) {
    _currentAudio.pause();
    _bdStopMs = null;
    document.querySelectorAll('.speak-btn.speaking').forEach(b => b.classList.remove('speaking'));
    const apBtn = document.querySelector('.ap-btn[data-ap="' + msgId + '"]');
    if (apBtn) { apBtn.innerHTML = IC.play; apBtn.classList.remove('playing'); }
  }
  const fill = player.querySelector('.ap-fill');
  const time = player.querySelector('.ap-time');
  const pct = _currentAudio.duration ? (_currentAudio.currentTime / _currentAudio.duration) * 100 : 0;
  if (fill) fill.style.width = pct + '%';
  if (time) time.textContent = fmtTime(_currentAudio.currentTime);
  // Highlight current word
  if (_wordBounds?.length && _wordMap?.length) {
    const ms = _currentAudio.currentTime * 1000;
    // Find current word boundary
    let wb = null;
    for (let i = _wordBounds.length - 1; i >= 0; i--) {
      if (ms >= _wordBounds[i].ms) { wb = _wordBounds[i]; break; }
    }
    // Clear previous highlights
    _wordMap.forEach(m => m.el.classList.remove('w-active'));
    // Highlight matching nodes
    if (wb) {
      const wStart = wb.plainOffset;
      const wEnd = wStart + wb.plainLen;
      _wordMap.forEach(m => {
        if (m.start < wEnd && m.end > wStart) m.el.classList.add('w-active');
      });
    }
  }
  if (!_currentAudio.paused && !_currentAudio.ended) {
    _apRAF = requestAnimationFrame(() => updatePlayer(msgId));
  }
}

// Build a map from DOM elements in the message body to character positions in the plain text
function buildWordMap(msgBodyEl) {
  const map = [];
  let pos = 0;
  function walk(node) {
    if (node.nodeType === 3) { // text node
      const len = node.textContent.length;
      if (len > 0) {
        // Wrap bare text node in a span so we can highlight it
        const span = document.createElement('span');
        span.className = 'wt';
        node.parentNode.replaceChild(span, node);
        span.appendChild(node);
        map.push({ el: span, start: pos, end: pos + len });
        pos += len;
      }
    } else if (node.nodeType === 1) {
      if (node.hasAttribute('data-rt')) {
        // Annotated kanji span — treat as atomic unit
        const len = node.textContent.length;
        map.push({ el: node, start: pos, end: pos + len });
        pos += len;
      } else if (!node.classList?.contains('wt')) {
        // Container — walk children (take snapshot to avoid mutation issues)
        Array.from(node.childNodes).forEach(walk);
      }
    }
  }
  Array.from(msgBodyEl.childNodes).forEach(walk);
  return map;
}

async function speakJapanese(rawText, btn, msgIdx) {
  // Normalize undefined → null so guards like (_currentMsgId !== msgIdx) work for drills
  if (msgIdx == null) msgIdx = null;
  // If this message already has audio loaded, just toggle play
  if (msgIdx != null && _currentMsgId === msgIdx && _currentAudio) {
    if (_currentAudio.paused) {
      _currentAudio.play();
      const apBtn = document.querySelector(`.ap-btn[data-ap="${msgIdx}"]`);
      if (apBtn) { apBtn.innerHTML = IC.pause; apBtn.classList.add('playing'); }
      btn?.classList.add('speaking');
      updatePlayer(msgIdx);
    } else {
      _currentAudio.pause();
      const apBtn = document.querySelector(`.ap-btn[data-ap="${msgIdx}"]`);
      if (apBtn) { apBtn.innerHTML = IC.play; apBtn.classList.remove('playing'); }
      btn?.classList.remove('speaking');
    }
    return;
  }

  cancelSpeech();
  const text = stripMarkers(rawText);
  if (!text.trim()) return;
  _currentMsgId = msgIdx != null ? msgIdx : null;

  // ── Azure Speech (premium) ──────────────────────────────────────────────
  if (window.SpeechSDK) {
    btn?.classList.add('speaking');
    try {
      const az = await fetch('/.netlify/functions/azure-token').then(r => r.json());
      if (az.error) throw new Error(az.error);
      const cfg = SpeechSDK.SpeechConfig.fromAuthorizationToken(az.token, az.region);
      cfg.speechSynthesisLanguage = 'ja-JP';
      // Pick voice: use scenario character voice if in roleplay, else default
      const voiceName = S.scenario?.voice || 'ja-JP-NanamiNeural';
      cfg.speechSynthesisVoiceName = voiceName;
      // Build SSML with speed control
      // Azure prosody rate: relative percentage. 0% = normal, -50% = half, +50% = 1.5x
      const speed = parseInt(localStorage.getItem('renshuu_speech_speed') || '100', 10);
      const offset = speed - 100;
      const rate = (offset >= 0 ? '+' : '') + offset + '%';
      const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="ja-JP">
        <voice name="${voiceName}">
          <prosody rate="${rate}">${text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</prosody>
        </voice>
      </speak>`;
      const synth = new SpeechSDK.SpeechSynthesizer(cfg, null);
      _azureSynth = synth;
      // Collect word boundary events for karaoke highlighting
      // Azure audioOffset is in 100ns ticks and already accounts for prosody rate
      const wordBounds = [];
      synth.wordBoundary = (s, e) => {
        wordBounds.push({ ms: e.audioOffset / 10000, text: e.text, ssmlOffset: e.textOffset, len: e.wordLength });
      };
      synth.speakSsmlAsync(ssml,
        result => {
          if (_currentMsgId !== msgIdx) { synth.close(); return; }
          if (result.reason === SpeechSDK.ResultReason.SynthesizingAudioCompleted && result.audioData) {
            const blob = new Blob([result.audioData], { type: 'audio/wav' });
            const audio = new Audio(URL.createObjectURL(blob));
            _currentAudio = audio;
            audio.onended = audio.onerror = () => {
              btn?.classList.remove('speaking');
              // Clear word highlights
              if (_wordMap) _wordMap.forEach(m => m.el.classList.remove('w-active'));
              if (msgIdx != null) {
                const apBtn = document.querySelector(`.ap-btn[data-ap="${msgIdx}"]`);
                if (apBtn) { apBtn.innerHTML = IC.play; apBtn.classList.remove('playing'); }
                updatePlayer(msgIdx);
              } else {
                _currentAudio = null;
              }
            };
            // Build word map for karaoke highlighting
            if (msgIdx != null && wordBounds.length) {
              // Map word boundaries to plain text positions by sequential matching
              let plainPos = 0;
              wordBounds.forEach(wb => {
                const wbText = wb.text.trim();
                const idx = text.indexOf(wbText, plainPos);
                if (idx !== -1) {
                  wb.plainOffset = idx;
                  wb.plainLen = wbText.length;
                  plainPos = idx + wbText.length;
                } else {
                  // Try searching from start (Azure may reorder across punctuation)
                  const fallback = text.indexOf(wbText);
                  if (fallback !== -1) {
                    wb.plainOffset = fallback;
                    wb.plainLen = wbText.length;
                  } else {
                    wb.plainOffset = plainPos;
                    wb.plainLen = wbText.length;
                  }
                }
              });
              _wordBounds = wordBounds;
              // Build DOM word map from the message body
              const msgBody = document.getElementById('ap-' + msgIdx)?.closest('.msg')?.querySelector('.msg-body');
              if (msgBody) {
                _wordMap = buildWordMap(msgBody);
                // Verify: DOM text should match plain text. If not, log for debugging.
                const domText = msgBody.textContent;
                if (domText !== text) {
                  console.warn('Word map mismatch — DOM text differs from plain text sent to Azure.',
                    { domLen: domText.length, plainLen: text.length });
                }
              }
            }
            // Show player if msgIdx
            if (msgIdx != null) {
              const player = document.getElementById('ap-' + msgIdx);
              if (player) player.style.display = 'flex';
              const apBtn = document.querySelector(`.ap-btn[data-ap="${msgIdx}"]`);
              if (apBtn) { apBtn.innerHTML = IC.pause; apBtn.classList.add('playing'); }
            }
            audio.play();
            if (msgIdx != null) updatePlayer(msgIdx);
          } else {
            btn?.classList.remove('speaking');
          }
          synth.close();
          _azureSynth = null;
        },
        err => {
          if (_currentMsgId !== msgIdx) { synth.close(); return; }
          console.warn('Azure TTS failed, falling back to Web Speech:', err);
          synth.close();
          _azureSynth = null;
          speakWebSpeech(text, btn);
        }
      );
    } catch (e) {
      console.warn('Azure TTS error, falling back to Web Speech:', e);
      speakWebSpeech(text, btn);
    }
    return;
  }

  // ── Web Speech (fallback) ───────────────────────────────────────────────
  speakWebSpeech(text, btn);
}

function speakWebSpeech(text, btn) {
  if (!window.speechSynthesis) return;
  const trySpeak = () => {
    const voices = speechSynthesis.getVoices();
    const jpVoice =
      voices.find(v => v.lang === 'ja-JP' && v.localService && /kyoko|o-ren|otoya/i.test(v.name)) ||
      voices.find(v => v.lang === 'ja-JP' && v.localService) ||
      voices.find(v => v.lang === 'ja-JP') ||
      voices.find(v => v.lang.startsWith('ja'));
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = 'ja-JP';
    const speed = parseInt(localStorage.getItem('renshuu_speech_speed') || '100', 10);
    utt.rate = (speed / 100) * 0.85; // scale from the base 0.85 rate
    if (jpVoice) utt.voice = jpVoice;
    btn?.classList.add('speaking');
    utt.onend = utt.onerror = () => btn?.classList.remove('speaking');
    speechSynthesis.speak(utt);
  };
  if (speechSynthesis.getVoices().length) trySpeak();
  else { speechSynthesis.onvoiceschanged = () => { speechSynthesis.onvoiceschanged = null; trySpeak(); }; }
}

function splitSentences(text) {
  const parts = text.split(/(?<=[。！？])/g).map(s => s.trim()).filter(s => s);
  return parts.length > 0 ? parts : [text.trim()];
}

function splitEngSentences(text) {
  // Split on sentence-ending punctuation (.!?) keeping the punctuation,
  // but be tolerant of trailing quotes/parens.
  const matches = text.match(/[^.!?]+[.!?]+["')\]”’]*\s*/g);
  if (!matches) return [text.trim()].filter(Boolean);
  return matches.map(s => s.trim()).filter(Boolean);
}

function parseNumberedTranslation(translationPart, expectedCount) {
  if (!translationPart) return null;
  // Match lines starting with "N. " or "N) " — handle markdown-stripped output too
  const cleaned = translationPart.replace(/\*\*/g, '').replace(/^#{1,3}\s*/gm, '');
  const lines = cleaned.split('\n').map(l => l.trim()).filter(Boolean);
  const items = [];
  for (const line of lines) {
    const m = line.match(/^(\d+)[.)]\s*(.+)$/);
    if (m) items.push(m[2].trim());
  }
  return items.length === expectedCount ? items : null;
}

function extractTranslationText(translationPart) {
  return (translationPart || '')
    .replace(/\*\*/g, '')
    .replace(/^#{1,3}\s*/gm, '')
    .replace(/^TRANSLATION:?\s*/im, '')
    .trim();
}

// Speak a single sentence from the breakdown carousel
window.bdSpeak = function(mi, si) {
  const inRpg = window._rpg?.inDialogue && window._rpg?.dialogueState;
  const convo = inRpg ? window._rpg.dialogueState.convo : S.convo;
  const msg = convo[mi];
  if (!msg?.bdState?.sentences?.[si]) return;
  const sentence = msg.bdState.sentences[si];
  const btn = document.querySelector(`.bd-speak-btn[data-mi="${mi}"][data-si="${si}"]`);

  // If the full message audio is already loaded, play just this sentence from the full track
  if (_currentMsgId === mi && _currentAudio && _wordBounds?.length) {
    const plain = stripMarkers(msg.content);
    const sentenceOffset = plain.indexOf(sentence);
    if (sentenceOffset !== -1) {
      // First word boundary at or after this sentence's start
      const startWb = _wordBounds.find(b => b.plainOffset >= sentenceOffset) || _wordBounds[0];
      // End of this sentence = start of the next sentence's audio (or the end of the track)
      let stopMs = null;
      const nextSentence = msg.bdState.sentences[si + 1];
      if (nextSentence) {
        const nextOffset = plain.indexOf(nextSentence, sentenceOffset + sentence.length);
        if (nextOffset !== -1) {
          const endWb = _wordBounds.find(b => b.plainOffset >= nextOffset);
          if (endWb) stopMs = endWb.ms;
        }
      }
      if (startWb) {
        _bdStopMs = stopMs;
        _currentAudio.currentTime = startWb.ms / 1000;
        document.querySelectorAll('.speak-btn.speaking').forEach(b => b.classList.remove('speaking'));
        btn?.classList.add('speaking');
        const p = _currentAudio.play();
        if (p?.catch) p.catch(() => {});
        const apBtn = document.querySelector(`.ap-btn[data-ap="${mi}"]`);
        if (apBtn) { apBtn.innerHTML = IC.pause; apBtn.classList.add('playing'); }
        updatePlayer(mi);
        return;
      }
    }
  }

  // Fallback: synthesise just this sentence
  speakJapanese(sentence, btn, null);
};

function parseFirstBdReply(text) {
  const m = text.search(/^(?:#{1,3}\s*)?SENTENCE\b/im);
  if (m === -1) return { translationPart: text, sentencePart: '' };
  return { translationPart: text.slice(0, m), sentencePart: text.slice(m) };
}

function renderBdState(state, mi) {
  const total = state.sentences.length;
  const cur = state.idx;

  // Translation card — clickable sentences when count matches JP count
  let translationInner;
  if (!state.translationHtml) {
    translationInner = '<span class="spin"></span>';
  } else {
    let engSentences = state.translationSentences;
    if (!engSentences && state.translationText) {
      const split = splitEngSentences(state.translationText);
      if (split.length === total) engSentences = split;
    }
    if (engSentences && engSentences.length === total && total >= 1) {
      const items = engSentences.map((s, i) =>
        `<span class="bd-tr-sentence${i === cur ? ' bd-tr-sentence-active' : ''}" onclick="bdJumpTo(${mi}, ${i})" title="Jump to this sentence">${escHtml(s)}</span>`
      ).join(' ');
      translationInner = `<div class="bd-heading">Translation</div><div class="bd-translation">${items}</div>`;
    } else {
      translationInner = state.translationHtml;
    }
  }
  const translationCard = `<div class="bd-card bd-card-translation">${translationInner}</div>`;

  // Carousel: all loaded sentence cards, showing only current
  const prevDisabled = cur === 0 ? 'disabled' : '';
  const nextLoading = state.sentenceHtml[cur] === null;
  const nextDisabled = (cur >= total - 1 && !nextLoading) ? 'disabled' : '';

  let sentenceCards = '';
  for (let i = 0; i <= cur; i++) {
    const visible = i === cur;
    const jpHeader = `<div class="bd-sentence-row">
        <div class="bd-sentence">${escHtml(state.sentences[i])}</div>
        <button class="bd-speak-btn speak-btn" data-mi="${mi}" data-si="${i}" onclick="bdSpeak(${mi},${i})" title="Listen to this sentence">${IC.volume}</button>
      </div>`;
    const body = state.sentenceHtml[i] != null
      ? state.sentenceHtml[i]
      : `<div style="padding:12px 0;text-align:center"><span class="spin"></span></div>`;

    const qa = (state.questions?.[i] || []).map(qa => `
      <div class="bd-qa">
        <div class="bd-q">${escHtml(qa.q)}</div>
        <div class="bd-a">${qa.a == null ? '<span class="spin"></span>' : qa.a}</div>
      </div>`).join('');
    const askForm = state.sentenceHtml[i] != null ? `
      <form class="bd-ask-form" onsubmit="event.preventDefault(); bdAsk(this, ${mi}, ${i})">
        <input class="bd-ask-input" placeholder="Ask about this sentence…" autocomplete="off" />
        <button class="bd-ask-btn" type="submit">Ask</button>
      </form>` : '';
    const qaBlock = qa || askForm ? `<div class="bd-qa-thread">${qa}</div>${askForm}` : '';

    sentenceCards += `<div class="bd-slide${visible ? ' bd-slide-active' : ''}">${jpHeader}${body}${qaBlock}</div>`;
  }

  // Dots
  let dots = '';
  for (let i = 0; i < total; i++) {
    dots += `<span class="bd-dot${i === cur ? ' bd-dot-active' : ''}"></span>`;
  }

  const carousel = total > 0 ? `
    <div class="bd-carousel">
      <div class="bd-slides">${sentenceCards}</div>
      ${total > 1 ? `
      <div class="bd-carousel-nav">
        <button class="bd-prev-btn bd-nav-btn" data-mi="${mi}" ${prevDisabled} title="Previous sentence">‹</button>
        <span class="bd-dots">${dots}</span>
        <button class="bd-next-btn bd-nav-btn" data-mi="${mi}" ${nextDisabled} title="Next sentence">${nextLoading ? '<span class="spin"></span>' : '›'}</button>
      </div>` : ''}
    </div>` : '';

  return translationCard + carousel;
}

function repaintBreakdown(inRpg, mi) {
  if (inRpg) {
    rpgRenderChatMessages();
    const ds = window._rpg?.dialogueState;
    const msg = ds?.convo[mi];
    const drawer = document.getElementById('rpgBdDrawer');
    const body = document.getElementById('rpgBdDrawerBody');
    const sceneView = document.getElementById('rpgSceneView');
    if (msg?.breakdown && drawer && body) {
      body.innerHTML = `<div class="msg-breakdown">${msg.breakdown}</div>`;
      sceneView.classList.add('bd-open');
    } else if (drawer) {
      sceneView.classList.remove('bd-open');
      body.innerHTML = '';
    }
  } else {
    const chatWin = document.getElementById('chatWin');
    if (chatWin) {
      chatWin.innerHTML = renderMessages();
      restoreAudioPlayer();
    }
    const stdDrawer = document.getElementById('rpBdDrawer');
    const stdBody = document.getElementById('rpBdDrawerBody');
    const rpgFrame = document.querySelector('.rpg-frame');
    if (stdDrawer && stdBody && rpgFrame) {
      const msg = S.convo[mi];
      if (msg?.breakdown) {
        stdBody.innerHTML = `<div class="msg-breakdown">${msg.breakdown}</div>`;
        rpgFrame.classList.add('bd-open');
      } else {
        rpgFrame.classList.remove('bd-open');
        stdBody.innerHTML = '';
      }
    }
  }
}

function closeRpgBdDrawer() {
  const sceneView = document.getElementById('rpgSceneView');
  const body = document.getElementById('rpgBdDrawerBody');
  if (sceneView) sceneView.classList.remove('bd-open');
  if (body) body.innerHTML = '';
}

function closeStdBdDrawer() {
  const frame = document.querySelector('.rpg-frame');
  const body = document.getElementById('rpBdDrawerBody');
  if (frame) frame.classList.remove('bd-open');
  if (body) body.innerHTML = '';
}

const BD_SYS = 'You are a Japanese language teacher giving thorough, student-friendly grammar explanations. Never just label a grammar point — always explain how and why it works in the specific sentence.';

async function breakdownMessage(msg, btn, mi) {
  const inRpg = window._rpg?.inDialogue && window._rpg?.dialogueState;

  if (msg.bdState) {
    delete msg.bdState;
    delete msg.breakdown;
    if (inRpg) {
      rpgRenderChatMessages();
      closeRpgBdDrawer();
    } else {
      updateChat();
      closeStdBdDrawer();
    }
    return;
  }

  btn.classList.add('active');
  btn.innerHTML = IC.loader;

  const plain = stripMarkers(msg.content);
  const sentences = splitSentences(plain);
  msg.bdState = { sentences, idx: 0, translationHtml: null, translationText: null, sentenceHtml: new Array(sentences.length).fill(null) };

  try {
    const numbered = sentences.map((s, i) => `${i + 1}. ${s}`).join('\n');
    const reply = await claude([{ role: 'user', content:
`Message: ${plain}

The Japanese has been split into ${sentences.length} sentence(s):
${numbered}

Give the translation as ONE English sentence per Japanese sentence, in the same order, then break down only the first sentence for a ${CONVO_LEVELS[getConvoLevel()].jlpt} learner.

TRANSLATION:
1. [English for sentence 1]${sentences.length > 1 ? '\n2. [English for sentence 2]' : ''}${sentences.length > 2 ? '\n3. [English for sentence 3]' : ''}${sentences.length > 3 ? '\n... (one numbered line per Japanese sentence)' : ''}

SENTENCE: ${sentences[0]}
MEANING: [English translation of this sentence]
VOCAB:
・[word] ([reading]) — [meaning]
・[word] ([reading]) — [meaning]
STRUCTURE: [How this sentence is built — its overall pattern and how the parts connect. Short paragraph.]
GRAMMAR:
・[element] — [explanation]
・[element] — [explanation]`
    }], BD_SYS, 800, 'claude-haiku-4-5-20251001');
    const { translationPart, sentencePart } = parseFirstBdReply(reply);
    const trSentences = parseNumberedTranslation(translationPart, sentences.length);
    msg.bdState.translationSentences = trSentences;
    msg.bdState.translationHtml = trSentences
      ? `<div class="bd-heading">Translation</div><div class="bd-translation">${escHtml(trSentences.join(' '))}</div>`
      : formatBreakdown(translationPart);
    msg.bdState.translationText = trSentences ? trSentences.join(' ') : extractTranslationText(translationPart);
    msg.bdState.sentenceHtml[0] = formatBreakdown(sentencePart);
  } catch (err) {
    msg.bdState.translationHtml = `<span style="color:var(--red)">Failed: ${escHtml(err.message)}</span>`;
  }

  msg.breakdown = renderBdState(msg.bdState, mi);
  repaintBreakdown(inRpg, mi);
}

function breakdownPrev(mi) {
  const inRpg = window._rpg?.inDialogue && window._rpg?.dialogueState;
  const convo = inRpg ? window._rpg.dialogueState.convo : S.convo;
  const msg = convo[mi];
  if (!msg?.bdState || msg.bdState.idx <= 0) return;
  msg.bdState.idx--;
  msg.breakdown = renderBdState(msg.bdState, mi);
  repaintBreakdown(inRpg, mi);
}

async function loadSentenceBreakdown(msg, si, mi, inRpg) {
  const state = msg.bdState;
  if (state.sentenceHtml[si] !== null) return;
  try {
    const plain = stripMarkers(msg.content);
    const sentence = state.sentences[si];
    const reply = await claude([{ role: 'user', content:
`Full message context: ${plain}

Break down only this sentence for a ${CONVO_LEVELS[getConvoLevel()].jlpt} learner:

SENTENCE: ${sentence}
MEANING: [English translation]
VOCAB:
・[word] ([reading]) — [meaning]
・[word] ([reading]) — [meaning]
STRUCTURE: [How this sentence is built — short paragraph]
GRAMMAR:
・[element] — [explanation]
・[element] — [explanation]`
    }], BD_SYS, 800, 'claude-haiku-4-5-20251001');
    state.sentenceHtml[si] = formatBreakdown(reply);
  } catch (err) {
    state.sentenceHtml[si] = `<span style="color:var(--red)">Failed: ${escHtml(err.message)}</span>`;
  }
  msg.breakdown = renderBdState(state, mi);
  repaintBreakdown(inRpg, mi);
}

window.bdJumpTo = async function(mi, si) {
  const inRpg = window._rpg?.inDialogue && window._rpg?.dialogueState;
  const convo = inRpg ? window._rpg.dialogueState.convo : S.convo;
  const msg = convo[mi];
  if (!msg?.bdState) return;
  const state = msg.bdState;
  if (si < 0 || si >= state.sentences.length || si === state.idx) return;
  state.idx = si;
  msg.breakdown = renderBdState(state, mi);
  repaintBreakdown(inRpg, mi);
  if (state.sentenceHtml[si] === null) {
    await loadSentenceBreakdown(msg, si, mi, inRpg);
  }
};

async function breakdownNext(mi) {
  const inRpg = window._rpg?.inDialogue && window._rpg?.dialogueState;
  const convo = inRpg ? window._rpg.dialogueState.convo : S.convo;
  const msg = convo[mi];
  if (!msg?.bdState) return;

  const state = msg.bdState;
  if (state.idx >= state.sentences.length - 1) return;
  state.idx++;

  msg.breakdown = renderBdState(state, mi);
  repaintBreakdown(inRpg, mi);

  if (state.sentenceHtml[state.idx] === null) {
    await loadSentenceBreakdown(msg, state.idx, mi, inRpg);
  }
}

window.bdAsk = async function(form, mi, si) {
  const inRpg = window._rpg?.inDialogue && window._rpg?.dialogueState;
  const convo = inRpg ? window._rpg.dialogueState.convo : S.convo;
  const msg = convo[mi];
  if (!msg?.bdState) return;

  const input = form.querySelector('.bd-ask-input');
  const question = input.value.trim();
  if (!question) return;

  const state = msg.bdState;
  if (!state.questions) state.questions = [];
  if (!state.questions[si]) state.questions[si] = [];

  const entry = { q: question, a: null };
  state.questions[si].push(entry);
  input.value = '';
  msg.breakdown = renderBdState(state, mi);
  repaintBreakdown(inRpg, mi);

  try {
    const fullMsg = stripMarkers(msg.content);
    const sentence = state.sentences[si];
    const history = state.questions[si].slice(0, -1)
      .map(p => `Q: ${p.q}\nA: ${typeof p.a === 'string' ? p.a.replace(/<[^>]+>/g, '') : ''}`).join('\n\n');
    const reply = await claude([{ role: 'user', content:
`Full message: ${fullMsg}
Specific sentence: ${sentence}
${history ? `\nPrevious Q&A on this sentence:\n${history}\n` : ''}
Student's question: ${question}

Answer the student's question directly, focusing on this specific sentence and what they don't understand. Be concise and clear — usually 2-4 sentences. If you cite Japanese words, you may use [[word|reading|english]] markers, but only for the specific words you're explaining (don't mark up everything).`
    }], BD_SYS, 600, 'claude-haiku-4-5-20251001');

    entry.a = safeAnnotated(buildAnnotated(reply.trim()));
  } catch (err) {
    entry.a = `<span style="color:var(--red)">Failed: ${escHtml(err.message)}</span>`;
  }

  msg.breakdown = renderBdState(state, mi);
  repaintBreakdown(inRpg, mi);
};

// Rebuild word map on zoom/resize so highlighting stays in sync
window.addEventListener('resize', () => {
  if (_currentMsgId == null || !_currentAudio || !_wordBounds?.length) return;
  const msgBody = document.getElementById('ap-' + _currentMsgId)?.closest('.msg')?.querySelector('.msg-body');
  if (msgBody) {
    _wordMap = buildWordMap(msgBody);
    updatePlayer(_currentMsgId);
  }
});

// After any re-render, restore audio player visibility and word map if audio is active
function restoreAudioPlayer() {
  if (_currentMsgId == null || !_currentAudio) return;
  const player = document.getElementById('ap-' + _currentMsgId);
  if (player) {
    player.style.display = 'flex';
    const apBtn = player.querySelector('.ap-btn');
    if (apBtn) {
      apBtn.innerHTML = _currentAudio.paused ? IC.play : IC.pause;
      if (!_currentAudio.paused) apBtn.classList.add('playing');
    }
  }
  // Rebuild word map from new DOM
  if (_wordBounds?.length) {
    const msgBody = document.getElementById('ap-' + _currentMsgId)?.closest('.msg')?.querySelector('.msg-body');
    if (msgBody) _wordMap = buildWordMap(msgBody);
  }
  if (!_currentAudio.paused) updatePlayer(_currentMsgId);
}

// Split a vocab/grammar string into individual "word (reading) — meaning" items
function splitVocabItems(text) {
  if (!text.trim()) return [];
  // Split on ・ or • bullet markers only — regex fallback was over-splitting
  // parenthetical content like "(temporal and locational adverbials)"
  if (/[・•]/.test(text)) {
    return text.split(/\s*[・•]\s*/).map(s => s.trim()).filter(Boolean);
  }
  return [text.trim()];
}

// Parse a breakdown vocab bullet ("word（reading）— meaning") into its parts so
// it can be one-click added to Anki. Returns null if it isn't a vocab line.
function parseVocabItem(raw) {
  const s = (raw || '').replace(/^[・•\-\*\s]+/, '').trim();
  // word（reading）— meaning
  let m = s.match(/^(.+?)\s*[（(]\s*([^（）()]+?)\s*[）)]\s*[—–:\-]\s*(.+)$/);
  if (m) return { jp: m[1].trim(), reading: m[2].trim(), meaning: m[3].trim() };
  // word — meaning (no reading given)
  m = s.match(/^(.+?)\s*[—–:]\s*(.+)$/);
  if (m) return { jp: m[1].trim(), reading: '', meaning: m[2].trim() };
  return null;
}

// A vocab bullet, with a one-click "add to Anki" button when it parses cleanly.
function vocabBulletHTML(item) {
  const v = parseVocabItem(item);
  if (!v) return `<div class="bd-bullet">${escHtml(item)}</div>`;
  return `<div class="bd-bullet bd-vocab">` +
    `<span class="bd-vocab-text">${escHtml(item)}</span>` +
    `<button class="bd-add" title="Add to Anki — ${escAttr(MINED_DECK)}"` +
    ` data-jp="${escAttr(v.jp)}" data-reading="${escAttr(v.reading)}" data-meaning="${escAttr(v.meaning)}"` +
    ` onclick="addVocabToAnki(this)">+ Anki</button>` +
    `</div>`;
}

// Add one mined vocab word to the dedicated Anki deck via AnkiConnect.
async function addVocabToAnki(btn) {
  if (btn.disabled) return;
  const jp = btn.dataset.jp || '';
  const reading = btn.dataset.reading || '';
  const meaning = btn.dataset.meaning || '';
  const front = reading && reading !== jp ? `${jp}（${reading}）` : jp;
  btn.disabled = true; btn.classList.add('busy'); btn.textContent = '…';
  try {
    await anki('createDeck', { deck: MINED_DECK }); // idempotent
    await anki('addNote', { note: {
      deckName: MINED_DECK,
      modelName: 'Basic',
      fields: { Front: front, Back: meaning },
      options: { allowDuplicate: false, duplicateScope: 'deck' },
      tags: ['renshuu', 'mined'],
    } });
    btn.classList.remove('busy'); btn.classList.add('added');
    btn.textContent = '✓ Added';
  } catch (e) {
    btn.classList.remove('busy');
    if (/duplicate/i.test(e.message || '')) {
      btn.classList.add('added'); btn.textContent = '✓ In deck';
    } else {
      btn.disabled = false; btn.textContent = '+ Anki';
      showToast('Could not add to Anki: ' + e.message, true);
    }
  }
}

function formatBreakdown(text) {
  const clean = text.replace(/\*\*/g, '');
  const lines = clean.split('\n');
  const parts = [];
  let sentenceCount = 0;
  let inBulletSection = false;
  // When SENTENCE: header has no inline content, the next line is the Japanese
  let awaitingSentenceContent = false;
  // Track current prose section so continuation lines know where to go
  let lastSection = null;

  function closeBullets() {
    if (inBulletSection) { parts.push(`</div>`); inBulletSection = false; }
  }

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line === '---') { awaitingSentenceContent = false; continue; }
    // Strip leading markdown heading markers
    const stripped = line.replace(/^#{1,3}\s*/, '');

    if (/^TRANSLATION\b/i.test(stripped)) {
      closeBullets(); awaitingSentenceContent = false; lastSection = 'translation';
      const content = stripped.replace(/^TRANSLATION:?\s*/i, '').trim();
      parts.push(`<div class="bd-heading">Translation</div>`);
      parts.push(`<div class="bd-translation">${content ? escHtml(content) : ''}</div>`);
    } else if (/^BREAKDOWN\b/i.test(stripped)) {
      closeBullets(); awaitingSentenceContent = false;
    } else if (/^SENTENCE\b/i.test(stripped)) {
      // Skip — the Japanese sentence is injected directly from state.sentences[i] in renderBdState
      closeBullets();
      lastSection = 'sentence';
      const content = stripped.replace(/^SENTENCE:?\s*/i, '').trim();
      // If content follows on the next line, skip that too
      awaitingSentenceContent = !!content ? false : true;
    } else if (/^MEANING\b/i.test(stripped)) {
      closeBullets(); awaitingSentenceContent = false; lastSection = 'meaning';
      parts.push(`<div class="bd-meaning">${escHtml(stripped.replace(/^MEANING:?\s*/i, ''))}</div>`);
    } else if (/^VOCAB\b/i.test(stripped)) {
      closeBullets(); awaitingSentenceContent = false; lastSection = 'vocab';
      const content = stripped.replace(/^VOCAB:?\s*/i, '').trim();
      parts.push(`<div class="bd-label">Vocab</div>`);
      parts.push(`<div class="bd-bullets">`); inBulletSection = true;
      if (content) splitVocabItems(content).forEach(item => parts.push(vocabBulletHTML(item)));
    } else if (/^STRUCTURE\b/i.test(stripped)) {
      closeBullets(); awaitingSentenceContent = false; lastSection = 'structure';
      const content = stripped.replace(/^STRUCTURE:?\s*/i, '').trim();
      parts.push(`<div class="bd-label">Structure</div>`);
      if (content) parts.push(`<div class="bd-item">${escHtml(content)}</div>`);
    } else if (/^GRAMMAR\b/i.test(stripped)) {
      closeBullets(); awaitingSentenceContent = false; lastSection = 'grammar';
      const content = stripped.replace(/^GRAMMAR:?\s*/i, '').trim();
      parts.push(`<div class="bd-label">Grammar</div>`);
      parts.push(`<div class="bd-bullets">`); inBulletSection = true;
      if (content) splitVocabItems(content).forEach(item => parts.push(`<div class="bd-bullet">${escHtml(item)}</div>`));
    } else {
      // Continuation content — use stripped (# already removed)
      const bulletText = stripped.replace(/^[・•\-\*]\s*/, '');
      if (awaitingSentenceContent) {
        // Skip — sentence text comes from state.sentences[i], not Claude's response
        awaitingSentenceContent = false;
      } else if (inBulletSection) {
        const render = lastSection === 'vocab' ? vocabBulletHTML : (item => `<div class="bd-bullet">${escHtml(item)}</div>`);
        splitVocabItems(bulletText).forEach(item => parts.push(render(item)));
      } else {
        // Prose continuation — append to last bd-item or start new one
        const last = parts.length - 1;
        if (last >= 0 && parts[last].startsWith('<div class="bd-item">')) {
          parts[last] = parts[last].replace(/<\/div>$/, ` ${escHtml(bulletText)}</div>`);
        } else {
          parts.push(`<div class="bd-item">${escHtml(bulletText)}</div>`);
        }
      }
    }
  }
  closeBullets();
  return parts.join('');
}

let _msgCounter = Date.now();
function msgId() { return 'm' + (++_msgCounter); }

function shuffle(a) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

function pickWords(n = 10) {
  // Drills and compose prompts blank out a single target, so sentence cards
  // can't serve as answers — draw from the word-shaped entries only. Fall back
  // to the raw tier if a deck happens to be all sentences.
  const wordsOf = list => {
    const w = list.filter(c => c.kind !== 'phrase');
    return w.length ? w : list;
  };
  const nw = wordsOf(S.cards.new);
  const yw = wordsOf(S.cards.young);
  const mw = wordsOf(S.cards.mature);
  const f = S.focus;
  // Build pool from all active tiers
  const parts = [];
  if (f.has('n')) parts.push(...shuffle(nw).map(c => ({ ...c, tier: 'n' })));
  if (f.has('y')) parts.push(...shuffle(yw).map(c => ({ ...c, tier: 'y' })));
  if (f.has('m')) parts.push(...shuffle(mw).map(c => ({ ...c, tier: 'm' })));
  // If multiple tiers active, weight towards YOUNG words — vocab the student has
  // studied but not yet mastered (the highest-value words to reinforce). Random
  // mix opts out, falling through to a flat shuffle of the whole pool.
  if (!S.randomMix && f.size > 1 && parts.length > n) {
    const weighted = [];
    if (f.has('y')) weighted.push(...shuffle(yw).slice(0, Math.ceil(n * 0.55)).map(c => ({ ...c, tier: 'y' })));
    if (f.has('n')) weighted.push(...shuffle(nw).slice(0, Math.ceil(n * 0.35)).map(c => ({ ...c, tier: 'n' })));
    if (f.has('m')) weighted.push(...shuffle(mw).slice(0, Math.ceil(n * 0.25)).map(c => ({ ...c, tier: 'm' })));
    return shuffle(weighted).slice(0, n);
  }
  return shuffle(parts).slice(0, n);
}

function toggleFocus(tier) {
  closeMenu();
  const btn = document.getElementById(`focus-${tier}`);
  if (S.focus.has(tier)) {
    // Don't allow deselecting the last one
    if (S.focus.size <= 1) return;
    S.focus.delete(tier);
    btn.classList.remove('active');
  } else {
    S.focus.add(tier);
    btn.classList.add('active');
  }
  // Reset session so next gen uses new focus
  S.drills = [];
  S.convo = [];
  if (total() > 0) renderMode();
}

function setRandomMix(on) {
  closeMenu();
  S.randomMix = !!on;
  localStorage.setItem('renshuu_random_mix', S.randomMix ? '1' : '0');
  syncRandomMixUI();
  // Same reset as a focus change — the current set was drawn under the old rule.
  S.drills = [];
  S.convo = [];
  if (total() > 0) renderMode();
}

function syncRandomMixUI() {
  const row = document.getElementById('focus-mix');
  if (!row) return;
  row.classList.toggle('active', S.randomMix);
  row.setAttribute('aria-checked', String(S.randomMix));
}

function total() { return S.cards.new.length + S.cards.young.length + S.cards.mature.length; }

// ── Mode ──────────────────────────────────────────────────────────────────────
function toggleLangMode() {
  const btn = document.getElementById('langToggle');
  if (S.mode === 'eng_roleplay') {
    // Switch back to Japanese learning mode
    btn.textContent = '🇯🇵';
    btn.title = '英語学習モードに切替';
    S.mode = 'drill';
    setPageTheme();
    // Show sidebar and restore it
    const layout = document.getElementById('layout');
    layout.classList.remove('eng-mode');
    if (localStorage.getItem('renshuu_sidebar') !== '0') {
      layout.classList.remove('sidebar-collapsed');
      const tb = document.getElementById('sidebarToggle');
      if (tb) { tb.classList.add('active'); tb.title = 'Hide sidebar'; }
    }
    document.querySelectorAll('[id^="tab-"]').forEach(t => t.classList.remove('active'));
    document.getElementById('tab-drill').classList.add('active');
    if (total() > 0) renderMode();
  } else {
    // Switch to English learning mode
    btn.textContent = '🇬🇧';
    btn.title = '日本語学習モードに切替';
    S.mode = 'eng_roleplay';
    setPageTheme();
    // Hide sidebar and collapse for split view
    const layout = document.getElementById('layout');
    layout.classList.add('eng-mode');
    if (!layout.classList.contains('sidebar-collapsed')) {
      layout.classList.add('sidebar-collapsed');
      const tb = document.getElementById('sidebarToggle');
      if (tb) { tb.classList.remove('active'); tb.title = 'Show sidebar'; }
    }
    document.querySelectorAll('[id^="tab-"]').forEach(t => t.classList.remove('active'));
    renderMode();
  }
}

function switchMode(m) {
  closeMenu();
  S.mode = m;
  setPageTheme();
  document.querySelectorAll('[id^="tab-"]').forEach(t => t.classList.remove('active'));
  document.getElementById(`tab-${m}`)?.classList.add('active');
  document.querySelectorAll('[id^="hm-"]').forEach(t => t.classList.remove('active'));
  document.getElementById(`hm-${m}`)?.classList.add('active');
  moveModeIndicator();
  animateMainContent();
  if (m === 'eng_roleplay' || m === 'leech' || total() > 0) renderMode();
}

// Slide the header toggle's pill indicator under the active mode button.
function moveModeIndicator() {
  const toggle = document.getElementById('headerModeToggle');
  const indicator = document.getElementById('headerModeIndicator');
  const active = toggle?.querySelector('.header-mode.active');
  if (!toggle || !indicator || !active) return;
  const tRect = toggle.getBoundingClientRect();
  const aRect = active.getBoundingClientRect();
  indicator.style.left = `${aRect.left - tRect.left}px`;
  indicator.style.width = `${aRect.width}px`;
}

// Re-trigger the fade/slide-in animation on the main content area.
function animateMainContent() {
  const m = document.getElementById('mainContent');
  if (!m) return;
  m.classList.remove('mode-switching');
  void m.offsetWidth; // force reflow so the animation restarts
  m.classList.add('mode-switching');
}

// Keep the indicator aligned on load and when the viewport resizes.
window.addEventListener('load', () => moveModeIndicator());
window.addEventListener('resize', () => moveModeIndicator());

// Dismiss the loading splash once the app's first content is ready. We keep it
// up while drills/compose are generated in the background, with a brief minimum
// show so it never just flashes, and a safety timeout so it can't get stuck.
const _splash = { start: Date.now(), done: false, MIN_MS: 900, MAX_MS: 20000 };
function markSplashReady() {
  if (_splash.done) return;
  _splash.done = true;
  const splash = document.getElementById('splash');
  if (!splash) return;
  const wait = Math.max(0, _splash.MIN_MS - (Date.now() - _splash.start));
  setTimeout(() => {
    splash.classList.add('hide');
    setTimeout(() => splash.remove(), 700);
  }, wait);
}
// Safety net: never let the splash hang if generation stalls or errors silently.
setTimeout(markSplashReady, _splash.MAX_MS);

// Roleplay conversation view uses a full-page dark theme (not the scenario picker).
function setPageTheme() {
  const dark = (S.mode === 'roleplay' && S.scenario) || (S.mode === 'eng_roleplay' && S.engScenario);
  document.body.classList.toggle('rp-dark', dark);
}

function renderMode() {
  setPageTheme();
  if (S.mode === 'drill') renderDrills();
  else if (S.mode === 'compose') renderCompose();
  else if (S.mode === 'roleplay') { renderRoleplay(); markSplashReady(); }
  else if (S.mode === 'eng_roleplay') { renderEngRoleplay(); markSplashReady(); }
  else if (S.mode === 'leech') { renderLeech(); markSplashReady(); }
}

// ── Claude ────────────────────────────────────────────────────────────────────
// Long system prompts that stay identical across a burst of calls (roleplay
// personas carry the persona + vocab list on every single turn) are worth
// marking cacheable: Anthropic then bills repeat reads at ~10% of the normal
// input rate for 5 minutes. Below ~1k tokens caching is a no-op, so only opt in
// for genuinely large prompts.
const CACHE_MIN_CHARS = 2000;

// Most turns of transcript to replay to the model on each roleplay message.
const CONVO_WINDOW = 24;

// Roleplay turns run with thinking off. On claude-sonnet-5-5 (the proxy's
// default model), omitting thinking runs adaptive thinking at high effort,
// which can spend a roleplay turn's whole 500-token budget before any reply
// is written. A chat reply needs no deliberation, and thinking off is faster.
// between_tools is a Sonnet 5.5 setting: revisit this if the default changes.
const CHAT_OPTS = { thinking: { type: 'between_tools' } };

class ClaudeMaxTokensError extends Error {
  constructor() {
    super('Claude reached the response length limit. Please try again.');
  }
}

async function claude(messages, system = '', maxTokens = 1000, model = null, opts = {}) {
  const cacheable = opts.cache && typeof system === 'string' && system.length >= CACHE_MIN_CHARS;
  const body = {
    messages,
    system: cacheable
      ? [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }]
      : system,
    max_tokens: maxTokens,
  };
  if (model) body.model = model;
  if (opts.thinking) body.thinking = opts.thinking;
  if (opts.jsonSchema) body.output_config = { format: { type: 'json_schema', schema: opts.jsonSchema } };
  const maxRetries = 3;
  let retriedLength = false;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const r = await fetch('/.netlify/functions/claude', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (r.status === 529 && attempt < maxRetries) {
      await new Promise(ok => setTimeout(ok, 1000 * (attempt + 1)));
      continue;
    }
    if (!r.ok) {
      const text = await r.text().catch(() => '');
      throw new Error(`API error ${r.status}${text && !text.startsWith('<') ? ': ' + text : ''}`);
    }
    // Success is a streamed SSE body — accumulate the text deltas and return
    // the full string, so every caller keeps its plain-text contract.
    try {
      if ((r.headers.get('content-type') || '').includes('text/event-stream')) {
        return await readClaudeStream(r);
      }
      // Fallback for a non-streamed JSON response (shouldn't normally happen).
      const d = await r.json();
      if (d.error) throw new Error(d.error.message || JSON.stringify(d.error));
      checkClaudeStopReason(d.stop_reason);
      return d.content[0].text;
    } catch (e) {
      if (e instanceof ClaudeMaxTokensError && opts.jsonSchema && !retriedLength && body.max_tokens < 8192) {
        body.max_tokens = Math.min(body.max_tokens * 2, 8192);
        retriedLength = true;
        attempt--;
        continue;
      }
      throw e;
    }
  }
}

function checkClaudeStopReason(reason) {
  if (reason === 'max_tokens') throw new ClaudeMaxTokensError();
  if (reason === 'model_context_window_exceeded') throw new Error('Claude exceeded its context window. Please try again with less context.');
  if (reason === 'refusal') throw new Error('Claude declined to generate this response. Please try again.');
  if (reason && reason !== 'end_turn') throw new Error(`Claude stopped unexpectedly (${reason}). Please try again.`);
}

// Read an Anthropic SSE stream and return the concatenated assistant text.
async function readClaudeStream(r) {
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buf = '', text = '', stopReason = null, stopped = false;
  function processLine(line) {
    const s = line.trim();
    if (!s.startsWith('data:')) return;
    const payload = s.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    let evt;
    try { evt = JSON.parse(payload); } catch { throw new Error('Invalid data in Claude response stream. Please try again.'); }
    if (evt.type === 'content_block_delta' && typeof evt.delta?.text === 'string') {
      text += evt.delta.text;
    } else if (evt.type === 'message_delta' && evt.delta?.stop_reason) {
      stopReason = evt.delta.stop_reason;
    } else if (evt.type === 'message_stop') {
      stopped = true;
    } else if (evt.type === 'error') {
      throw new Error(evt.error?.message || 'stream error');
    }
  }
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop(); // keep the trailing, possibly-incomplete line
    for (const line of lines) processLine(line);
  }
  buf += decoder.decode();
  if (buf) processLine(buf);
  if (!stopped || !stopReason) throw new Error('Claude response was interrupted. Please try again.');
  checkClaudeStopReason(stopReason);
  return text;
}

// ── DRILL MODE ────────────────────────────────────────────────────────────────
const DRILL_SCHEMA = {
  type: 'object',
  properties: {
    drills: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sentence: { type: 'string' },
          annotated_sentence: { type: 'string' },
          target: { type: 'string' },
          reading: { type: 'string' },
          meaning: { type: 'string' },
          translation: { type: 'string' },
          hint: { type: 'string' },
          tier: { type: 'string', enum: ['n', 'y', 'm'] },
        },
        required: ['sentence', 'annotated_sentence', 'target', 'reading', 'meaning', 'translation', 'hint', 'tier'],
        additionalProperties: false,
      },
    },
  },
  required: ['drills'],
  additionalProperties: false,
};

function renderDrills() {
  const m = document.getElementById('mainContent');
  m.innerHTML = `
    <div class="row-between">
      <div>
        <div class="label">Vocabulary Drills</div>
        <div style="color:var(--muted);font-size:11px;margin-top:2px">Fill in the blank. ${S.randomMix ? 'Random mix across all tiers.' : 'Young words (若) prioritised.'}</div>
      </div>
      <button class="btn btn-primary" onclick="genDrills(true)" id="genBtn">${IC.sparkle} New set</button>
    </div>
    <div id="drillZone"><div class="loading-row"><span class="spin"></span> generating from your vocab…</div></div>
  `;
  if (S.drills.length > 0) {
    paintDrills();
  } else {
    genDrills();
  }
}

async function genDrills(append = false) {
  const zone = document.getElementById('drillZone');
  const list = document.getElementById('drillList');
  const more = document.getElementById('drillMore');
  const btn = document.getElementById('genBtn');
  // Appending keeps answered cards and half-typed answers on screen; a cold
  // start has nothing to preserve, so it still replaces the whole zone.
  append = append && !!list && !!more;
  if (btn) btn.disabled = true;
  const spinner = '<div class="loading-row"><span class="spin"></span> building sentences…</div>';
  if (append) { syncDrillInputs(); more.innerHTML = spinner; }
  else zone.innerHTML = spinner;

  // Skip words already drilled this session. Tracked as we hand them to the
  // model, not from d.target — target holds the inflected surface form
  // (おくっていきます for 送る), so it can't be matched back to a dictionary entry.
  if (!append || !S.drillWords) S.drillWords = new Set();
  const seenWords = S.drillWords;
  const pool = pickWords(seenWords.size ? 30 : 9);
  const fresh = pool.filter(w => !seenWords.has(w.jp));
  const words = (fresh.length >= 5 ? fresh : pool).slice(0, 9);
  words.forEach(w => seenWords.add(w.jp));
  S.sessionWords = words;

  const wordBlock = words.map(w =>
    `${w.jp}${w.rd ? `（${w.rd}）` : ''} = ${w.en} [${w.tier === 'n' ? 'NEW' : w.tier === 'y' ? 'young' : 'mature'}]`
  ).join('\n');

  const sys = `You are a Japanese language teacher creating fill-in-the-blank sentences.
Return ONLY valid JSON, no markdown fences, no preamble.

For "annotated_sentence": write the sentence using [[word|reading|english]] pipe markers for EVERY Japanese word — kanji compounds (with okurigana), katakana words, AND hiragana words/phrases (2+ chars). Use hiragana as the reading for katakana and hiragana-only words. Do NOT leave any content word unmarked.
Example: [[日本語|にほんご|Japanese]]の[[勉強|べんきょう|study]]を[[コーヒー|こーひー|coffee]]で[[やっぱり|やっぱり|as expected]][[して|して|doing]]います。

Schema:
{
  "drills": [
    {
      "sentence": "full Japanese sentence, plain text no markup",
      "annotated_sentence": "same sentence with [[word|reading|english]] markers on every kanji segment",
      "target": "exact word/phrase as it appears in sentence",
      "reading": "hiragana reading",
      "meaning": "English meaning",
      "translation": "full English translation of sentence",
      "hint": "brief usage note or grammar point (max 8 words)",
      "tier": "n|y|m"
    }
  ]
}
Rules:
- Generate exactly 5 drills
- Each drill uses ONE word from the list as the target (to be blanked)
- Every drill must target a DIFFERENT word — never reuse a word across drills
- Prioritise YOUNG words (studied but not yet mastered) — use as many as possible
- Sentences should be natural, N4-N3 level, 8-20 characters
- 'target' must appear verbatim in 'sentence'
- In annotated_sentence the target word must also be wrapped with a [[word|reading|english]] marker (it will be replaced by the blank in the UI)`;

  try {
    const raw = await claude(
      [{ role: 'user', content: `Generate 5 drills from this vocab list. Prioritise [young] words:\n\n${wordBlock}` }],
      sys,
      4096, null, { jsonSchema: DRILL_SCHEMA }
    );
    const { drills } = JSON.parse(raw);
    if (!Array.isArray(drills) || drills.length !== 5) throw new Error('Claude did not return five drills. Please try again.');
    // The model still occasionally targets one word twice, so drop repeats
    // rather than showing the student the same blank again.
    const seen = new Set();
    if (append) S.drills.forEach(d => { seen.add(d.target); seen.add(d.meaning); });
    const unique = drills.filter(d => {
      if (seen.has(d.target) || seen.has(d.meaning)) return false;
      seen.add(d.target); seen.add(d.meaning);
      return true;
    });
    const start = append ? S.drills.length : 0;
    const made = unique.map((d, k) => ({ ...d, i: start + k, answered: false, correct: null, input: '', revisions: [], draft: '', hintLevel: 0 }));
    if (!made.length) throw new Error('no new drills came back — try again');
    if (append) {
      S.drills = S.drills.concat(made);
      list.insertAdjacentHTML('beforeend', made.map(d => drillHTML(d)).join(''));
      // Every card header reads "n / total", so the existing ones go stale.
      list.querySelectorAll('.drill-card .num').forEach((el, k) => {
        el.textContent = `${k + 1} / ${S.drills.length}`;
      });
      document.getElementById('drillScore').innerHTML = drillScoreHTML();
      more.innerHTML = newSetBtnHTML();
      document.getElementById(`dc-${start}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      S.drills = made;
      paintDrills();
    }
  } catch (e) {
    const msg = `<div style="color:var(--red);font-size:12px">Error: ${escHtml(e.message)}</div>`;
    if (append) more.innerHTML = msg + newSetBtnHTML();
    else zone.innerHTML = msg;
    markSplashReady();
  }
  if (btn) btn.disabled = false;
}

function newSetBtnHTML() {
  return `<button class="btn btn-primary" onclick="genDrills(true)">${IC.sparkle} New set</button>`;
}

function drillScoreHTML() {
  const answered = S.drills.filter(d => d.answered);
  if (!answered.length) return '';
  const correct = answered.filter(d => d.correct && !d.partial).length;
  const close   = answered.filter(d => d.partial).length;
  const wrong   = answered.filter(d => !d.correct).length;
  return `
    <div class="drill-score-row">
      <span class="score-chip score-correct">✓ ${correct}</span>
      <span class="score-chip score-close">△ ${close}</span>
      <span class="score-chip score-wrong">✗ ${wrong}</span>
      <span class="score-total">${answered.length} / ${S.drills.length} answered</span>
    </div>`;
}

function paintDrills() {
  const zone = document.getElementById('drillZone');
  zone.innerHTML = `
    <div id="drillList">${S.drills.map(d => drillHTML(d)).join('')}</div>
    <div id="drillScore">${drillScoreHTML()}</div>
    <div id="drillMore" style="text-align:center;margin-top:16px">${newSetBtnHTML()}</div>`;
  markSplashReady();
}

function drillHTML(d) {
  const tierMap = { n: ['新 new', 'n'], y: ['若 young', 'y'], m: ['熟 mature', 'm'] };
  const [tLabel, tClass] = tierMap[d.tier] || ['?', 'n'];

  // Convert [[word|reading|english]] markers → spans, then sanitise
  const annotated = safeAnnotated(buildAnnotated(d.annotated_sentence || d.sentence));
  const esc = escapeRegex(d.target);
  // Try multiple patterns: exact span match, span containing target, or plain text
  const patterns = [
    new RegExp(`<span[^>]*data-rt[^>]*>${esc}<\\/span>`),                    // exact span
    new RegExp(`<span[^>]*data-rt="[^"]*"[^>]*>[^<]*${esc}[^<]*<\\/span>`), // span containing target
    new RegExp(esc),                                                          // plain text
  ];
  const targetPat = patterns.find(p => p.test(annotated)) || patterns[2];

  let displaySentence;
  if (d.answered) {
    const clr = d.correct ? 'var(--green)' : 'var(--red)';
    displaySentence = annotated.replace(
      targetPat,
      `<span class="blank-span blank-revealed" style="color:${clr};border-bottom-color:${clr}" data-rt="${d.reading}">${d.target}</span>`
    );
  } else {
    displaySentence = annotated.replace(
      targetPat,
      `<span class="blank-span">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</span>`
    );
  }

  const cardClass = d.answered ? (d.partial ? ' partial-card' : d.correct ? ' correct-card' : ' wrong-card') : '';

  return `
    <div class="drill-card${cardClass}" id="dc-${d.i}">
      <div class="drill-top">
        <div class="jp-sentence">${displaySentence}</div>
        <div class="drill-head">
          <span class="tier-badge ${tClass}">${tLabel}</span>
          <span class="num">${d.i + 1} / ${S.drills.length}</span>
        </div>
      </div>
      <div class="hint-text" style="display:flex;align-items:center;gap:6px">
        <button class="speak-btn drill-speak" data-sentence="${escHtml(stripMarkers(d.sentence))}" title="Listen">${IC.volume}</button>
        <span>Fill in: ${d.meaning}${d.hint ? ` · ${d.hint}` : ''}</span>
      </div>
      <div class="answer-row">
        <input
          class="answer-input"
          id="ai-${d.i}"
          data-di="${d.i}"
          placeholder="answer…"
          value="${d.input}"
          autocomplete="off"
          ${d.answered ? 'disabled' : ''}
        />
        <button class="btn drill-hint-btn" onclick="revealDrillHint(${d.i})" title="Reveal next character" ${d.answered ? 'disabled' : ''}>${IC.bulb} Hint</button>
        <button class="btn drill-submit" data-di="${d.i}" ${d.answered ? 'disabled' : ''}>${IC.send}</button>
      </div>
      ${d.answered ? `
        <div class="feedback ${d.partial ? 'partial' : d.correct ? 'ok' : 'no'}" id="fb-${d.i}">
          ${d.correct
            ? d.partial
              ? `△ &nbsp;Close! &nbsp;→&nbsp; ${d.target}（${d.reading}）`
              : `✓ Correct`
            : d.aiFeedback
              ? `✗ &nbsp;${d.aiFeedback}`
              : `<span class="spin"></span>`}
          <div class="tl">${d.translation}</div>
        </div>
        ${drillRevisionsHTML(d)}` : ''}
    </div>
  `;
}

function checkDrill(i) {
  const d = S.drills[i];
  if (!d || d.answered) return;
  const inputEl = document.getElementById(`ai-${i}`);
  const ans = (inputEl ? inputEl.value : d.input).trim();
  if (!ans) return;
  d.input = ans;
  const { correct, partial } = gradeDrillAnswer(d, ans);
  d.correct  = correct;
  d.partial  = partial;
  d.answered = true;
  paintDrills();
  speakJapanese(stripMarkers(d.sentence));
  if (!d.correct) fetchDrillFeedback(d, d);
}

// Progressive hint: each press fills in one more character of the target's
// hiragana reading into the answer input.
function revealDrillHint(i) {
  const d = S.drills[i];
  if (!d || d.answered) return;
  const chars = Array.from(d.reading || '');
  if (!chars.length) return;
  d.hintLevel = Math.min((d.hintLevel || 0) + 1, chars.length);
  d.input = chars.slice(0, d.hintLevel).join('');
  const inputEl = document.getElementById(`ai-${i}`);
  if (inputEl) {
    inputEl.value = d.input;
    inputEl.focus();
    inputEl.setSelectionRange(d.input.length, d.input.length);
  }
  const hintBtn = document.querySelector(`.drill-hint-btn[onclick="revealDrillHint(${i})"]`);
  if (hintBtn && d.hintLevel >= chars.length) hintBtn.disabled = true;
}

// Grade a single typed answer against the drill's target: exact match on target,
// reading, meaning, or romaji, plus one-character typo tolerance for partials.
function gradeDrillAnswer(d, ans) {
  const ansLow     = ans.toLowerCase();
  const ansHira    = inputToHira(ans);
  const rdRomaji   = readingToRomaji(d.reading);

  const exact = (
    ans    === d.target  ||
    ans    === d.reading ||
    ansLow === (d.meaning || '').toLowerCase() ||
    ansHira === d.reading ||
    (rdRomaji && ansLow === rdRomaji)
  );
  const close = (a, b) => a.length >= 3 && b.length >= 3 && levenshtein(a, b) === 1;
  const almost = !exact && (
    close(ans,    d.target)  ||
    close(ansLow, d.reading) ||
    close(ansHira, d.reading) ||
    (rdRomaji && close(ansLow, rdRomaji))
  );
  return { correct: exact || almost, partial: almost };
}

// Ask Claude why an answer was wrong. Shared by the first attempt (attempt === d)
// and every revision (attempt === a revision object); writes the feedback onto
// the attempt and repaints so the correction + revision chain refresh together.
async function fetchDrillFeedback(d, attempt) {
  const sys = `You are a concise Japanese tutor giving feedback on fill-in-the-blank drill answers. Respond with ONLY a JSON object, no other text.
If the student's answer is just a spelling/romaji typo of the correct answer, respond: {"correct":true,"feedback":"Just a typo — close enough!"}
Otherwise explain in one short sentence what's wrong. Example: {"correct":false,"feedback":"おそく is the adverbial form; the adjective form おそい is needed here."}`;
  const msg = `Sentence: ${d.sentence}
Target: ${d.target}（${d.reading}）= ${d.meaning}
Student answered: "${attempt.input}"`;
  try {
    const raw = await claude([{ role: 'user', content: msg }], sys, 150, 'claude-haiku-4-5-20251001');
    // Extract JSON even if Claude wraps it in backticks or adds surrounding text
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    const result = JSON.parse(jsonMatch ? jsonMatch[0] : raw);
    if (result.correct) { attempt.correct = true; attempt.partial = true; }
    attempt.aiFeedback = result.feedback;
  } catch (e) {
    attempt.aiFeedback = `Correct answer: ${d.target}（${d.reading}）`;
  }
  attempt.loading = false;
  syncDrillInputs();
  paintDrills();
}

// Chain of revision attempts shown below the first correction — mirrors compose.
// Each retry the student types gets its own check; while the latest attempt is
// still wrong, a fresh input keeps the card growing entry→correction→entry→…
function drillRevisionsHTML(d) {
  if (!d.answered || d.correct) return '';
  const revs = d.revisions || [];
  // The most recent attempt decides whether we keep offering another go.
  const last = revs.length ? revs[revs.length - 1] : d;
  const lastLoading = revs.length ? last.loading : !d.aiFeedback;
  const solved = !!last.correct;

  const attempts = revs.map((rev, ri) => `
    <div class="compose-revision">
      <div class="compose-revision-entry"><span class="crev-arrow">↳</span> ${escHtml(rev.input)}</div>
      <div class="feedback ${rev.correct ? (rev.partial ? 'partial' : 'ok') : 'no'}" id="drfb-${d.i}-${ri}">${drillRevisionFeedbackHTML(d, rev)}</div>
    </div>`).join('');

  // Offer a fresh input only when nothing is mid-check and it isn't solved yet.
  const openInput = (!solved && !lastLoading) ? `
    <div class="compose-revision-open">
      <div class="compose-revision-label">Revise and try again</div>
      <div class="answer-row">
        <input
          class="answer-input drill-revision-input"
          id="dri-${d.i}"
          data-dri="${d.i}"
          placeholder="try again…"
          value="${escHtml(d.draft || '')}"
          autocomplete="off"
        />
        <button class="btn drill-revise-submit" data-dri="${d.i}">${IC.send}</button>
      </div>
    </div>` : '';

  if (!attempts && !openInput) return '';
  return `<div class="compose-revisions">${attempts}${openInput}</div>`;
}

function drillRevisionFeedbackHTML(d, rev) {
  if (rev.loading) return '<span class="spin"></span> checking…';
  if (rev.correct && !rev.partial) return `✓ Correct`;
  if (rev.partial) return `△ &nbsp;${rev.aiFeedback || `Close! &nbsp;→&nbsp; ${d.target}（${d.reading}）`}`;
  return `✗ &nbsp;${rev.aiFeedback || `Correct answer: ${d.target}（${d.reading}）`}`;
}

// Submit a revised drill answer for prompt i. Appends a new entry→correction
// pair, graded exactly like the first attempt — but revisions never change the
// score (that stays fixed on the first try, matching compose).
async function submitDrillRevision(i) {
  const d = S.drills[i];
  if (!d || !d.answered) return;
  const revs = d.revisions || (d.revisions = []);
  if (revs.some(r => r.loading)) return; // one revision in flight at a time
  const el = document.getElementById(`dri-${i}`);
  const ans = (el ? el.value : (d.draft || '')).trim();
  if (!ans) return;
  syncDrillInputs();

  const { correct, partial } = gradeDrillAnswer(d, ans);
  const rev = { input: ans, correct, partial, aiFeedback: null, loading: !correct };
  revs.push(rev);
  d.draft = '';
  syncDrillInputs();
  paintDrills();
  speakJapanese(stripMarkers(d.sentence));

  if (!correct) await fetchDrillFeedback(d, rev);
}

// Preserve in-progress drill text back into state before any repaint.
function syncDrillInputs() {
  document.querySelectorAll('.answer-input[data-di]').forEach(el => {
    const d = S.drills[parseInt(el.dataset.di, 10)];
    if (d && !d.answered) d.input = el.value;
  });
  document.querySelectorAll('.drill-revision-input[data-dri]').forEach(el => {
    const d = S.drills[parseInt(el.dataset.dri, 10)];
    if (d) d.draft = el.value;
  });
}

// ── LEECH FIXER MODE ──────────────────────────────────────────────────────────
// Pulls "leech" cards (tagged `leech` in Anki — cards you keep forgetting),
// generates 2–3 memorable mnemonics per card, teaches them one at a time, then
// tests recall using the mnemonic as the cue. Mnemonics are cached locally and
// synced to the gist so they persist across sessions/devices.
const MNEMO_FILE = 'renshuu-mnemonics.json';
const LEECH_SESSION_SIZE = 10; // cards worked per round

function renderLeech() {
  const m = document.getElementById('mainContent');
  const L = S.leech;

  // If no leeches loaded yet, offer to fetch them.
  if (L.cards.length === 0) {
    m.innerHTML = `
      <div class="row-between">
        <div>
          <div class="label">Leech Fixer</div>
          <div style="color:var(--muted);font-size:11px;margin-top:2px">Turn the words you keep forgetting into memorable mnemonics.</div>
        </div>
        <button class="btn" id="leechLoadBtn" onclick="loadLeeches()" ${L.loading ? 'disabled' : ''}>${L.loading ? 'loading…' : 'Load leeches →'}</button>
      </div>
      <div id="leechZone">
        <div class="leech-empty">
          <div class="leech-empty-kanji">虫</div>
          <span>${L.loading ? 'Finding your leech cards…' : 'Load your <b>leech</b>-tagged cards from Anki to begin.'}</span>
          ${!L.loading ? `<span style="font-size:11px;color:var(--muted);max-width:340px;text-align:center">Leeches are cards Anki flags as repeatedly forgotten. In Anki they carry the <code>leech</code> tag automatically.</span>` : ''}
        </div>
      </div>`;
    markSplashReady();
    return;
  }

  if (L.phase === 'start') return renderLeechStart(m);
  if (L.phase === 'learn') return renderLeechLearn(m);
  if (L.phase === 'test')  return renderLeechTest(m);
  if (L.phase === 'done')  return renderLeechDone(m);
}

function renderLeechStart(m) {
  const L = S.leech;
  const withMnemo = L.cards.filter(c => S.mnemonics[c.id]).length;
  m.innerHTML = `
    <div class="row-between">
      <div>
        <div class="label">Leech Fixer</div>
        <div style="color:var(--muted);font-size:11px;margin-top:2px">${L.cards.length} leech ${L.cards.length === 1 ? 'card' : 'cards'} found${withMnemo ? ` · ${withMnemo} already have mnemonics` : ''}.</div>
      </div>
      <button class="btn" onclick="reloadLeeches()">${IC.refresh} Reload</button>
    </div>
    <div id="leechZone">
      <div class="leech-start-card">
        <div class="leech-start-kanji">虫</div>
        <div class="leech-start-title">Ready to tackle ${Math.min(LEECH_SESSION_SIZE, L.cards.length)} ${L.cards.length === 1 ? 'leech' : 'leeches'}</div>
        <div class="leech-start-sub">I'll craft 2–3 mnemonics for each word, teach them one at a time, then quiz you.</div>
        <button class="btn leech-start-btn" onclick="startLeechSession()">Start session →</button>
      </div>
      <div class="leech-list">
        ${L.cards.slice(0, 40).map(c => `
          <div class="leech-list-row">
            <span class="leech-list-jp">${escHtml(c.jp)}</span>
            <span class="leech-list-en">${escHtml(c.en)}</span>
            ${S.mnemonics[c.id] ? `<span class="leech-list-badge">✓ mnemonic</span>` : ''}
          </div>`).join('')}
        ${L.cards.length > 40 ? `<div class="leech-list-more">+${L.cards.length - 40} more…</div>` : ''}
      </div>
    </div>`;
  markSplashReady();
}

function renderLeechLearn(m) {
  const L = S.leech;
  const card = L.queue[L.idx];
  if (!card) { L.phase = 'done'; return renderLeech(); }
  const entry = S.mnemonics[card.id];
  const pos = `${L.idx + 1} / ${L.queue.length}`;

  const body = !entry
    ? `<div class="loading-row"><span class="spin"></span> crafting mnemonics for ${escHtml(card.jp)}…</div>`
    : `
      <div class="leech-word">
        <div class="leech-word-jp">${escHtml(card.jp)}</div>
        ${card.rd && card.rd !== card.jp ? `<div class="leech-word-rd">${escHtml(card.rd)}</div>` : ''}
        <div class="leech-word-en">${escHtml(card.en)}</div>
        <button class="speak-btn leech-speak" onclick="speakJapanese('${escJsAttr(card.rd || card.jp)}')" title="Listen">${IC.volume}</button>
      </div>
      <div class="leech-mnemo-label">Mnemonics — click the one that sticks to pin it</div>
      <div class="leech-mnemos">
        ${(entry.mnemonics || []).map((mn, i) => `
          <div class="leech-mnemo${entry.pinned === i ? ' pinned' : ''}" onclick="pinMnemonic(${i})" title="Click to pin this mnemonic">
            <div class="leech-mnemo-num">${i + 1}</div>
            <div class="leech-mnemo-body">
              <div class="leech-mnemo-hook">${mdBold(mn.hook || '')}</div>
              ${mn.explanation ? `<div class="leech-mnemo-exp">${mdBold(mn.explanation)}</div>` : ''}
            </div>
            <div class="leech-mnemo-pin">${entry.pinned === i ? `${IC.star} pinned` : 'pin'}</div>
          </div>`).join('')}
      </div>
      <div class="leech-actions">
        <button class="btn leech-regen" onclick="regenMnemonics()">${IC.refresh} New mnemonics</button>
        <button class="btn leech-next" onclick="leechLearnNext()">${L.idx + 1 < L.queue.length ? 'Got it — next →' : 'Got it — test me →'}</button>
      </div>`;

  m.innerHTML = `
    <div class="row-between">
      <div>
        <div class="label">Leech Fixer · Learn</div>
        <div style="color:var(--muted);font-size:11px;margin-top:2px">Study the mnemonic, then you'll be tested.</div>
      </div>
      <button class="btn" onclick="quitLeechSession()">${IC.x} End</button>
    </div>
    <div class="leech-progress"><div class="leech-progress-bar" style="width:${((L.idx) / L.queue.length) * 100}%"></div></div>
    <div class="leech-pos">${pos}</div>
    <div id="leechZone"><div class="leech-card">${body}</div></div>`;
  markSplashReady();

  if (!entry && !L.loading) genMnemonics(card);
}

function renderLeechTest(m) {
  const L = S.leech;
  const card = L.queue[L.idx];
  if (!card) { L.phase = 'done'; return renderLeech(); }
  const entry = S.mnemonics[card.id] || {};
  // Show the pinned mnemonic (or the first) as the cue; recall the word/reading.
  const cueIdx = Number.isInteger(entry.pinned) ? entry.pinned : 0;
  const cue = (entry.mnemonics && entry.mnemonics[cueIdx] && entry.mnemonics[cueIdx].hook) || '';
  const pos = `${L.idx + 1} / ${L.queue.length}`;
  const answered = L.testResult !== null;

  m.innerHTML = `
    <div class="row-between">
      <div>
        <div class="label">Leech Fixer · Test</div>
        <div style="color:var(--muted);font-size:11px;margin-top:2px">Recall the word from its meaning and mnemonic.</div>
      </div>
      <button class="btn" onclick="quitLeechSession()">${IC.x} End</button>
    </div>
    <div class="leech-progress"><div class="leech-progress-bar" style="width:${(L.idx / L.queue.length) * 100}%"></div></div>
    <div class="leech-pos">${pos}</div>
    <div id="leechZone">
      <div class="leech-card">
        <div class="leech-test-prompt">
          <div class="leech-test-en">${escHtml(card.en)}</div>
          ${cue ? `<div class="leech-test-cue"><span class="leech-test-cue-label">mnemonic</span>${mdBold(cue)}</div>` : ''}
        </div>
        <div class="answer-row">
          <input class="answer-input" id="leechInput" placeholder="type the word (kana/romaji) or its meaning…"
            value="${escHtml(L.testInput)}" autocomplete="off" ${answered ? 'disabled' : ''}
            oninput="S.leech.testInput=this.value"
            onkeydown="if(event.key==='Enter'){event.preventDefault();checkLeech()}" />
          ${!answered ? `<button class="btn drill-hint-btn" onclick="revealLeech()" title="Reveal answer">${IC.bulb} Reveal</button>` : ''}
          ${!answered ? `<button class="btn" onclick="checkLeech()">${IC.send}</button>` : ''}
        </div>
        ${answered ? `
          <div class="feedback ${L.testResult === 'correct' ? 'ok' : 'no'}">
            ${L.testResult === 'correct' ? '✓ Correct!' : `✗ Answer: <b>${escHtml(card.jp)}</b>${card.rd && card.rd !== card.jp ? `（${escHtml(card.rd)}）` : ''}`}
            <button class="speak-btn leech-speak" onclick="speakJapanese('${escJsAttr(card.rd || card.jp)}')" title="Listen">${IC.volume}</button>
            <div class="leech-test-reveal">
              ${(() => { const mn = (entry.mnemonics || [])[cueIdx]; return mn ? `<div class="leech-mnemo-exp">${mdBold(mn.hook || '')}${mn.explanation ? ' — ' + mdBold(mn.explanation) : ''}</div>` : ''; })()}
            </div>
          </div>
          <div class="leech-actions">
            ${L.testResult === 'wrong' ? `<button class="btn" onclick="relearnLeech()">${IC.bulb} Review again</button>` : ''}
            <button class="btn leech-next" onclick="leechTestNext()">${L.idx + 1 < L.queue.length ? 'Next →' : 'Finish →'}</button>
          </div>` : ''}
      </div>
    </div>`;
  markSplashReady();
  if (!answered) setTimeout(() => document.getElementById('leechInput')?.focus(), 50);
}

function renderLeechDone(m) {
  const L = S.leech;
  const correct = L.queue.filter(c => c._leechPassed).length;
  m.innerHTML = `
    <div class="row-between">
      <div>
        <div class="label">Leech Fixer · Done</div>
        <div style="color:var(--muted);font-size:11px;margin-top:2px">Session complete.</div>
      </div>
    </div>
    <div id="leechZone">
      <div class="leech-start-card">
        <div class="leech-start-kanji">${correct === L.queue.length ? '祝' : '虫'}</div>
        <div class="leech-start-title">${correct} / ${L.queue.length} recalled</div>
        <div class="leech-start-sub">${correct === L.queue.length ? 'Perfect round! Those leeches are on notice.' : 'Keep at it — the mnemonics get stickier with each pass.'}</div>
        <div class="leech-actions" style="justify-content:center">
          <button class="btn leech-start-btn" onclick="startLeechSession()">Another round →</button>
          <button class="btn" onclick="S.leech.phase='start';renderLeech()">Back to start</button>
        </div>
      </div>
    </div>`;
  markSplashReady();
}

// ── Leech data + session flow ─────────────────────────────────────────────────

async function loadLeeches() {
  const L = S.leech;
  L.loading = true;
  renderLeech();
  try {
    const df = document.getElementById('deckFilter')?.value.trim() || '';
    const pfx = df ? `deck:"${df}" ` : '';
    const ids = await anki('findCards', { query: `${pfx}tag:leech` });
    const cards = await fetchBatch(ids);
    L.cards = cards;
    L.phase = 'start';
  } catch (e) {
    L.loading = false;
    showToast('Could not load leeches: ' + e.message + ' (is Anki running?)', true);
    renderLeech();
    return;
  }
  L.loading = false;
  renderLeech();
}

function reloadLeeches() {
  S.leech.cards = [];
  loadLeeches();
}

function startLeechSession() {
  const L = S.leech;
  // Prioritise cards that don't yet have mnemonics, then fill with the rest.
  const without = L.cards.filter(c => !S.mnemonics[c.id]);
  const withM   = L.cards.filter(c => S.mnemonics[c.id]);
  L.queue = shuffle(without).concat(shuffle(withM)).slice(0, LEECH_SESSION_SIZE)
    .map(c => ({ ...c, _leechPassed: false }));
  L.idx = 0;
  L.phase = 'learn';
  L.testInput = '';
  L.testResult = null;
  renderLeech();
}

function quitLeechSession() {
  S.leech.phase = 'start';
  S.leech.queue = [];
  S.leech.idx = 0;
  renderLeech();
}

function leechLearnNext() {
  const L = S.leech;
  if (L.idx + 1 < L.queue.length) {
    L.idx++;
    renderLeech();
  } else {
    // Move to the test phase, starting from the first card.
    L.idx = 0;
    L.phase = 'test';
    L.testInput = '';
    L.testResult = null;
    renderLeech();
  }
}

// Split a meaning string like "pay (money, respect, attention, etc.)" into
// loose candidate phrases: "pay", "money", "respect", "attention", "etc" —
// so recalling any one core sense of the word counts as gist-correct.
function leechEnCandidates(en) {
  return String(en || '')
    .replace(/\(([^)]*)\)/g, ', $1') // fold parenthetical notes in as extra candidates
    .split(/[,;\/]/)
    .map(s => s.trim().toLowerCase().replace(/^(to|a|an|the)\s+/, '').replace(/\s*etc\.?$/, ''))
    .filter(s => s.length > 1);
}

// Japanese-side candidates for a leech card: the word itself, its reading, and
// either split on alternates (some cards store multiple readings).
function leechJpCandidates(card) {
  const base = [card.jp, card.rd].filter(Boolean);
  const extra = [];
  base.forEach(s => s.split(/[、,\/]/).forEach(x => { if (x.trim()) extra.push(x.trim()); }));
  return [...new Set([...base, ...extra])];
}

// Fuzzy "close enough" check — edit distance tolerance scales with word
// length so short words still need to be close, longer words forgive more.
function fuzzyClose(a, b) {
  if (!a || !b || a.length < 2 || b.length < 2) return false;
  if (a === b) return true;
  const maxLen = Math.max(a.length, b.length);
  const tol = Math.max(1, Math.round(maxLen * 0.34));
  return levenshtein(a, b) <= tol;
}

// Recall check: forgiving on BOTH sides of the translation. The prompt cues
// the English meaning and asks for the Japanese word, but we accept the exact
// word, its reading (kana or romaji), OR the gist of the English meaning —
// with fuzzy/partial matching throughout, since the goal is confirming the
// student has genuinely recalled the concept, not exact-string matching.
function checkLeech() {
  const L = S.leech;
  const card = L.queue[L.idx];
  if (!card || L.testResult !== null) return;
  const ansRaw = (L.testInput || '').trim();
  if (!ansRaw) return;
  const ansLow  = ansRaw.toLowerCase().replace(/[.,!?"'。、]/g, '').trim()
    .replace(/^(to|a|an|the)\s+/, '').replace(/\s*etc\.?$/, '');
  const ansHira = inputToHira(ansRaw);
  let ansRomaji = '';
  try { ansRomaji = readingToRomaji(ansHira || ansRaw).toLowerCase(); } catch (_) {}

  // Japanese side: kanji/kana candidates + their romaji forms.
  const jpCandidates = leechJpCandidates(card);
  const jpRomajiCandidates = jpCandidates
    .map(c => { try { return readingToRomaji(c).toLowerCase(); } catch (_) { return ''; } })
    .filter(Boolean);
  const jpMatch =
    jpCandidates.some(c => c === ansRaw || c === ansHira || fuzzyClose(ansHira, c)) ||
    jpRomajiCandidates.some(c => c === ansLow || fuzzyClose(ansLow, c) || (ansRomaji && (c === ansRomaji || fuzzyClose(ansRomaji, c))));

  // English side: any core sense of the meaning, matched loosely (fuzzy or
  // one phrase containing the other) so paraphrases still count.
  const enCandidates = leechEnCandidates(card.en);
  const enMatch = enCandidates.some(c =>
    c === ansLow ||
    fuzzyClose(ansLow, c) ||
    (c.length > 3 && ansLow.length > 3 && (ansLow.includes(c) || c.includes(ansLow)))
  );

  const ok = jpMatch || enMatch;
  L.testResult = ok ? 'correct' : 'wrong';
  card._leechPassed = ok;
  renderLeech();
  speakJapanese(card.rd || card.jp);
}

function revealLeech() {
  const L = S.leech;
  const card = L.queue[L.idx];
  if (!card) return;
  L.testResult = 'wrong';
  card._leechPassed = false;
  renderLeech();
}

function relearnLeech() {
  S.leech.phase = 'learn';
  renderLeech();
}

function leechTestNext() {
  const L = S.leech;
  L.testInput = '';
  L.testResult = null;
  if (L.idx + 1 < L.queue.length) {
    L.idx++;
    L.phase = 'test';
    renderLeech();
  } else {
    L.phase = 'done';
    renderLeech();
  }
}

// Generate (or fetch cached) mnemonics for one leech card.
async function genMnemonics(card) {
  const L = S.leech;
  if (S.mnemonics[card.id]) { renderLeech(); return; }
  L.loading = true;
  const sys = `You are a creative mnemonics coach for a Japanese learner. Given ONE Japanese word (with reading and meaning), invent 2–3 vivid, memorable mnemonics that link the SOUND of the reading and the MEANING so the learner stops forgetting it.
Good mnemonics use sound-alike English words, a silly vivid mental image, or a mini story. Keep each hook to one punchy sentence; the explanation adds one sentence of how it maps to sound + meaning.
Return ONLY strict JSON, no markdown fences:
{
  "mnemonics": [
    { "hook": "one vivid memory sentence", "explanation": "how it maps the reading's sound to the meaning" }
  ]
}`;
  const msg = `Word: ${card.jp}\nReading: ${card.rd || '(same as word)'}\nMeaning: ${card.en}`;
  try {
    const raw = await claude([{ role: 'user', content: msg }], sys, 500, 'claude-haiku-4-5-20251001');
    const parsed = parseLooseJSON(raw);
    const mnemonics = (Array.isArray(parsed.mnemonics) ? parsed.mnemonics : [])
      .filter(x => x && x.hook).slice(0, 3);
    if (!mnemonics.length) throw new Error('no mnemonics returned');
    S.mnemonics[card.id] = { jp: card.jp, en: card.en, rd: card.rd, mnemonics };
    localStorage.setItem('renshuu_mnemonics', JSON.stringify(S.mnemonics));
    gistPushFile(MNEMO_FILE, S.mnemonics); // fire-and-forget cloud sync
  } catch (e) {
    showToast('Mnemonic generation failed: ' + e.message, true);
  } finally {
    L.loading = false;
  }
  renderLeech();
}

// Pin one mnemonic to the current card so it's the cue reused in future lessons.
// Clicking the already-pinned one unpins it.
function pinMnemonic(i) {
  const L = S.leech;
  const card = L.queue[L.idx];
  if (!card) return;
  const entry = S.mnemonics[card.id];
  if (!entry || !entry.mnemonics || !entry.mnemonics[i]) return;
  entry.pinned = entry.pinned === i ? null : i;
  localStorage.setItem('renshuu_mnemonics', JSON.stringify(S.mnemonics));
  gistPushFile(MNEMO_FILE, S.mnemonics); // fire-and-forget cloud sync
  renderLeech();
}

// Force-regenerate mnemonics for the current learn card.
async function regenMnemonics() {
  const L = S.leech;
  const card = L.queue[L.idx];
  if (!card || L.loading) return;
  delete S.mnemonics[card.id];
  localStorage.setItem('renshuu_mnemonics', JSON.stringify(S.mnemonics));
  renderLeech();
  genMnemonics(card);
}

// Escape a string for safe embedding inside a single-quoted JS attribute handler.
function escJsAttr(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;').replace(/\n/g, ' ');
}

// Escape HTML, then render **bold** markdown as <b> (mnemonics often emphasise
// the sound-alike syllables with asterisks).
function mdBold(s) {
  return escHtml(String(s || '')).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
}

// ── COMPOSE MODE ──────────────────────────────────────────────────────────────
// Write full sentences expressing a given idea, then submit for AI review.
function renderCompose() {
  const m = document.getElementById('mainContent');
  m.innerHTML = `
    <div class="row-between compose-header">
      <div>
        <div class="label">Sentence Composition</div>
        <div style="color:var(--muted);font-size:11px;margin-top:2px">Write a sentence expressing each idea — your structure, your words. Romaji or kana. Submit for review.</div>
      </div>
      ${composeBatchSplit('genComposeBtn')}
    </div>
    <div id="composeZone"><div class="loading-row"><span class="spin"></span> building a batch from your vocab…</div></div>
  `;
  if (S.compose.prompts.length > 0) {
    paintCompose();
  } else {
    genComposeBatch();
  }
}

// "New batch" split button: main = auto theme, caret = custom-theme popover.
function composeBatchSplit(mainId) {
  const idAttr = mainId ? ` id="${mainId}"` : '';
  return `<div class="split-btn">
      <button class="btn btn-primary split-main"${idAttr} onclick="genComposeBatch()">${IC.sparkle} New batch</button>
      <button class="btn split-toggle" onclick="toggleBatchMenu(event, this)" aria-label="Use your own theme" title="Use your own theme">${IC.chevD}</button>
      <div class="split-menu" hidden>
        <button type="button" class="btn smart-batch-btn" onclick="smartBatch()">${IC.bulb} Smart batch — drill my weak points</button>
        <div class="split-menu-hint">Targets the recurring mistakes the AI has spotted in your writing &amp; roleplay.</div>
        <div class="split-menu-divider"></div>
        <div class="split-menu-row">
          <input class="compose-theme-input batch-theme-input" placeholder="your own theme — a subject or grammar point…" value="${escHtml(S.compose.pendingTheme || '')}">
          <button class="btn" onclick="applyComposeThemeFromMenu(this)">Generate →</button>
        </div>
      </div>
    </div>`;
}

function smartBatch() {
  document.querySelectorAll('.split-menu').forEach(m => m.setAttribute('hidden', ''));
  genComposeBatch('', true);
}

// Pick n distinct weak points to drill, weighted by severity so the worst gaps
// come up more often but the batch still varies across the whole pool (so Smart
// Batch doesn't fixate on the same top 3 every time).
function sampleWeakPoints(pool, n) {
  const rest = pool.slice();
  const out = [];
  while (out.length < n && rest.length) {
    const weights = rest.map(w => Math.max(1, w.severity || 1));
    const total = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * total, idx = 0;
    for (; idx < rest.length - 1; idx++) { r -= weights[idx]; if (r <= 0) break; }
    out.push(rest.splice(idx, 1)[0]);
  }
  return out;
}

async function reanalyzeWeak() {
  if (S.analyzing) return;
  S._uiAnalyzing = true;
  renderFocusSidebar();
  await analyzeWeakPoints(true);
  S._uiAnalyzing = false;
  renderFocusSidebar();
}

function toggleFocusPanel() {
  const collapsed = localStorage.getItem('renshuu_focus_collapsed') === '1';
  localStorage.setItem('renshuu_focus_collapsed', collapsed ? '0' : '1');
  renderFocusSidebar();
}

function toggleBatchMenu(e, btn) {
  e.stopPropagation();
  const menu = btn.parentElement.querySelector('.split-menu');
  const willOpen = menu.hasAttribute('hidden');
  document.querySelectorAll('.split-menu').forEach(m => m.setAttribute('hidden', ''));
  if (willOpen) {
    menu.removeAttribute('hidden');
    const inp = menu.querySelector('input');
    if (inp) setTimeout(() => inp.focus(), 0);
  }
}

function applyComposeThemeFromMenu(btn) {
  const inp = btn.parentElement.querySelector('input');
  const v = inp ? inp.value.trim() : '';
  S.compose.pendingTheme = v;
  document.querySelectorAll('.split-menu').forEach(m => m.setAttribute('hidden', ''));
  genComposeBatch(v);
}

// Tolerant JSON parse for Claude output: strips ```fences, isolates the
// outermost {...} or [...], and removes trailing commas before } or ].
function parseLooseJSON(raw) {
  let s = String(raw).replace(/```json|```/g, '').trim();
  const objStart = s.indexOf('{'), arrStart = s.indexOf('[');
  const start = arrStart !== -1 && (objStart === -1 || arrStart < objStart) ? arrStart : objStart;
  const end = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'));
  if (start !== -1 && end !== -1 && end > start) s = s.slice(start, end + 1);
  try { return JSON.parse(s); } catch (_) {}
  // Fix trailing commas
  const s2 = s.replace(/,(\s*[}\]])/g, '$1');
  try { return JSON.parse(s2); } catch (_) {}
  // Fix literal newlines/tabs inside string values (Claude sometimes emits these)
  try {
    const s3 = s2.replace(/"((?:[^"\\]|\\.)*)"/gs, (_, inner) =>
      '"' + inner.replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t') + '"'
    );
    return JSON.parse(s3);
  } catch (_) {}
  // Fix truncated JSON: find the last complete array element and close open brackets
  try {
    let braces = 0, brackets = 0, inStr = false, esc = false, lastGoodEnd = -1;
    for (let i = 0; i < s2.length; i++) {
      const c = s2[i];
      if (esc) { esc = false; continue; }
      if (c === '\\' && inStr) { esc = true; continue; }
      if (c === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (c === '{') braces++;
      else if (c === '}') { braces--; if (braces === 1 && brackets === 1) lastGoodEnd = i; }
      else if (c === '[') brackets++;
      else if (c === ']') brackets--;
    }
    if (lastGoodEnd > 0) {
      let t = s2.slice(0, lastGoodEnd + 1).replace(/,\s*$/, '');
      braces = 0; brackets = 0; inStr = false; esc = false;
      for (const c of t) {
        if (esc) { esc = false; continue; }
        if (c === '\\' && inStr) { esc = true; continue; }
        if (c === '"') { inStr = !inStr; continue; }
        if (inStr) continue;
        if (c === '{') braces++;
        else if (c === '}') braces--;
        else if (c === '[') brackets++;
        else if (c === ']') brackets--;
      }
      while (brackets > 0) { t += ']'; brackets--; }
      while (braces > 0) { t += '}'; braces--; }
      return JSON.parse(t);
    }
  } catch (_) {}
  throw new SyntaxError('Could not parse JSON response');
}

const COMPOSE_SCHEMA = {
  type: 'object',
  properties: {
    theme: { type: 'string' },
    theme_jp: { type: 'string' },
    prompts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          idea: { type: 'string' },
          constraint: { type: 'string' },
          hints: {
            type: 'array',
            items: {
              type: 'object',
              properties: { jp: { type: 'string' }, reading: { type: 'string' }, en: { type: 'string' } },
              required: ['jp', 'reading', 'en'],
              additionalProperties: false,
            },
          },
        },
        required: ['idea', 'constraint', 'hints'],
        additionalProperties: false,
      },
    },
  },
  required: ['theme', 'theme_jp', 'prompts'],
  additionalProperties: false,
};

async function genComposeBatch(override = '', smart = false) {
  const zone = document.getElementById('composeZone');
  const btn = document.getElementById('genComposeBtn');
  if (btn) btn.disabled = true;

  // Smart batch: refresh the weak-point profile, then target the top gaps.
  let focusDirective = '', focusLabels = [];
  if (smart) {
    if (zone) zone.innerHTML = '<div class="loading-row"><span class="spin"></span> analysing your weak points and building a targeted batch…</div>';
    await analyzeWeakPoints();
    // Draw a varied mix from the top ~15 gaps (weighted toward the worst) so
    // every Smart Batch hits different weak points, not just the same top 3.
    const pool = (S.weakPoints?.weakPoints || []).slice(0, 15);
    const tops = sampleWeakPoints(pool, 5);
    if (tops.length === 0) {
      showToast('Not enough corrections logged yet — keep practising to unlock Smart Batches');
      smart = false;
    } else {
      focusLabels = tops.map(w => w.label);
      focusDirective = `\n\nTARGETED REMEDIATION MODE — this batch must drill the student's specific recurring weak points (from a tutor's longitudinal error profile). Design the 5 prompts so the student is forced to confront these gaps: strongly prefer CONSTRAINED prompts whose required pattern is exactly the structure they get wrong, and spread the prompts ACROSS the listed weak points (ideally a different one per prompt) rather than fixating on one. Still escalate difficulty #1→#5.\nWEAK POINTS TO TARGET:\n${tops.map((w, i) => `${i + 1}. ${w.label} [${w.category}] — ${w.diagnosis}`).join('\n')}`;
    }
  }
  if (zone && !smart) zone.innerHTML = '<div class="loading-row"><span class="spin"></span> building a batch from your vocab…</div>';

  const words = pickWords(16);
  S.sessionWords = words;
  const wordBlock = words.map(w =>
    `${w.jp}${w.rd ? `（${w.rd}）` : ''} = ${w.en} [${w.tier === 'n' ? 'NEW' : w.tier === 'y' ? 'young' : 'mature'}]`
  ).join('\n');

  const sys = `You are a Japanese teacher designing a sentence-WRITING exercise (the student composes their own sentences from scratch).
Return ONLY valid JSON, no markdown fences, no preamble.

You are given the student's vocabulary list. Do two things:
1. Choose ONE theme that ties a batch of 5 prompts together — either a SUBJECT (e.g. "daily routine", "talking about the weather") or a GRAMMAR concept (e.g. "～たい to express wants", "comparing two things with より"). Pick something the supplied vocab supports well.
2. Write 5 prompts, STRICTLY ordered by gently escalating difficulty — prompt 1 is the easiest and each one is a little harder than the last. Keep them EASY overall: every prompt should be answerable in ONE short, everyday sentence. Use these levers to escalate mildly: a present/simple-tense single clause → past or negative → adding one extra detail (time, place, object) → a simple two-clause sentence (e.g. cause with から/ので). Roughly: #1 very short and concrete, #5 still a single everyday sentence — NOT multi-clause, abstract, or literary. When in doubt, make it simpler.
Also VARY how constrained the prompts are so the student can't always route around weak grammar. Constrained prompts tend to be harder, so lean them toward the later positions:
   - 2–3 OPEN prompts: describe the meaning/situation only, no "constraint" (omit the field or leave it ""). The student picks any structure.
   - 2–3 CONSTRAINED prompts: set "constraint" to a specific grammar pattern the answer MUST use (e.g. "～てから (after doing X)", "～なければならない (must)", "より to compare", "～たほうがいい"). Still describe only the idea in "idea" — do not write the sentence for them. Tie constrained patterns to the theme, especially if the theme is a grammar concept.

For each prompt, include 2–3 "hints": content words (nouns, verbs, adjectives) drawn ONLY from the supplied vocabulary list that would actually APPEAR in a natural answer sentence. These are optional suggestions, not requirements. Use the exact jp/reading/meaning from the list.
- Do NOT hint interrogatives or framing words that belong to the English instruction but not the answer (e.g. if the idea is "say WHEN you arrive", do not hint いつ "when" — the answer states a time, it doesn't ask one).
- A hint must be a word the student would plausibly type into their sentence; if it wouldn't, leave it out.

Schema:
{
  "theme": "short English label for the theme",
  "theme_jp": "short Japanese label for the theme",
  "prompts": [
    {
      "idea": "English instruction, e.g. 'Tell a friend you want to go to the new café this weekend.'",
      "constraint": "" or "the grammar pattern the answer must use, e.g. '～てから (after doing X)'",
      "hints": [ { "jp": "週末", "reading": "しゅうまつ", "en": "weekend" } ]
    }
  ]
}
Rules:
- Exactly 5 prompts, ordered easiest (#1) to hardest (#5) — this ordering is required, not optional.
- Target N5–N4 (beginner) level; every idea must be expressible in one short, everyday sentence.
- Hints must come from the supplied list (exact forms); 2–3 per prompt.
- Vary the prompts so they don't all share the same grammar.`;

  const themeLine = smart
    ? `Focus the entire batch on the student's weak points listed below — ignore generic themes.`
    : override
      ? `Use this theme (a subject or grammar concept): "${override}".`
      : `Choose a fitting theme yourself.`;

  try {
    const raw = await claude(
      [{ role: 'user', content: `${themeLine}${focusDirective}\n\nStudent's vocabulary:\n\n${wordBlock}` }],
      sys,
      4096, null, { jsonSchema: COMPOSE_SCHEMA }
    );
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.prompts) || parsed.prompts.length !== 5) throw new Error('Claude did not return five prompts. Please try again.');
    S.compose.smart = smart;
    S.compose.focusLabels = focusLabels;
    S.compose.theme = smart ? (parsed.theme || 'Targeted practice') : (parsed.theme || (override || 'Free composition'));
    S.compose.themeJp = parsed.theme_jp || '';
    S.compose.pendingTheme = '';
    S.compose.prompts = (parsed.prompts || []).slice(0, 5).map((p, i) => ({
      i,
      idea: p.idea || '',
      constraint: (p.constraint || '').trim(),
      hints: Array.isArray(p.hints) ? p.hints : [],
      showHints: false,
      input: '',
      submitted: false,
      loading: false,
      review: null,
      revisions: [],
      draft: '',
    }));
    paintCompose();
  } catch (e) {
    if (zone) zone.innerHTML = `<div style="color:var(--red);font-size:12px">Error: ${escHtml(e.message)}</div>`;
    markSplashReady();
  }
  if (btn) btn.disabled = false;
}

// Preserve in-progress text from all textareas back into state before any repaint
function syncComposeInputs() {
  document.querySelectorAll('.compose-input[data-ci]').forEach(el => {
    const p = S.compose.prompts[parseInt(el.dataset.ci, 10)];
    if (p) p.input = el.value;
  });
  document.querySelectorAll('.compose-revision-textarea[data-cri]').forEach(el => {
    const p = S.compose.prompts[parseInt(el.dataset.cri, 10)];
    if (p) p.draft = el.value;
  });
}

function paintCompose() {
  const zone = document.getElementById('composeZone');
  if (!zone) return;
  const c = S.compose;
  const done = c.prompts.filter(p => p.submitted);
  const ok = done.filter(p => p.review && p.review.verdict === 'correct').length;
  const minor = done.filter(p => p.review && p.review.verdict === 'minor').length;
  const wrong = done.filter(p => p.review && p.review.verdict === 'wrong').length;

  const themeBar = `
    <div class="compose-theme-bar${c.smart ? ' smart' : ''}">
      <span class="theme-prefix">${c.smart ? '✨ focus' : 'theme'}</span>
      <span class="theme-name">${escHtml(c.theme)}</span>
      ${c.themeJp ? `<span class="theme-jp">${escHtml(c.themeJp)}</span>` : ''}
      ${c.smart && c.focusLabels?.length ? `<span class="theme-focus">${c.focusLabels.map(escHtml).join(' · ')}</span>` : ''}
    </div>`;

  const scoreHTML = done.length > 0 ? `
    <div class="drill-score-row">
      <span class="score-chip score-correct">✓ ${ok}</span>
      <span class="score-chip score-close">△ ${minor}</span>
      <span class="score-chip score-wrong">✗ ${wrong}</span>
      <span class="score-total">${done.length} / ${c.prompts.length} reviewed</span>
    </div>` : '';

  const bottomBtn = `
    <div style="text-align:center;margin-top:16px">
      ${composeBatchSplit('')}
    </div>`;

  zone.innerHTML = themeBar + c.prompts.map(p => composeCardHTML(p)).join('') + scoreHTML + bottomBtn;
  markSplashReady();
}

// "Teacher's notes" — the AI-distilled weak-point profile, shown above the batch.
// Render the weak-point "Focus areas" panel into the sidebar.
function renderFocusSidebar() {
  const el = document.getElementById('focusSidebar');
  if (el) el.innerHTML = focusPanelHTML();
}

function focusPanelHTML() {
  const wp = S.weakPoints;
  const busy = S.analyzing || S._uiAnalyzing;
  const total = S.mistakes.length;
  if (!wp || !wp.weakPoints || wp.weakPoints.length === 0) {
    if (total === 0) return '';
    return `<div class="focus-panel empty">
      <span class="focus-title">${IC.bulb} Focus areas</span>
      ${busy ? `<div class="focus-sub">analysing…</div>` : ''}
    </div>`;
  }
  const collapsed = localStorage.getItem('renshuu_focus_collapsed') === '1';
  const items = wp.weakPoints.slice(0, 5).map(w => `
    <li class="focus-item">
      <div class="fi-top">
        <span class="fi-sev" title="severity ${w.severity || 1}/5">${Array.from({ length: 5 }, (_, k) => `<span class="sev${k < (w.severity || 1) ? ' sev-5' : ''}"></span>`).join('')}</span>
        ${w.trend ? `<span class="fi-trend tr-${escHtml(w.trend)}">${escHtml(w.trend)}</span>` : ''}
      </div>
      <div class="fi-label">${escHtml(w.label || '')}</div>
      ${w.diagnosis ? `<div class="fi-diag">${escHtml(w.diagnosis)}</div>` : ''}
    </li>`).join('');

  return `<div class="focus-panel">
    <div class="focus-head">
      <span class="focus-title">${IC.bulb} Focus areas</span>
      <button class="focus-toggle" onclick="toggleFocusPanel()" aria-label="Toggle focus areas">${collapsed ? IC.chevD : IC.chevD.replace('m6 9 6 6 6-6', 'm18 15-6-6-6 6')}</button>
    </div>
    ${collapsed ? '' : `
      ${wp.summary ? `<div class="focus-summary">${escHtml(wp.summary)}</div>` : ''}
      <ul class="focus-list">${items}</ul>`}
    <button class="btn focus-refresh w100" onclick="reanalyzeWeak()" ${busy ? 'disabled' : ''}>${busy ? 'analysing…' : 're-analyse'}</button>
  </div>`;
}

function composeCardHTML(p) {
  const hints = (p.hints || []).map(h => {
    const romaji = h.reading ? readingToRomaji(h.reading) : '';
    const rd = [h.reading, romaji].filter(Boolean).join(' · ');
    return `<span class="hint-chip"><span class="hc-jp">${escHtml(h.jp || '')}</span>${rd ? `<span class="hc-rd">${escHtml(rd)}</span>` : ''}<span class="hc-en">${escHtml(h.en || '')}</span></span>`;
  }).join('');

  const hasHints = (p.hints || []).length > 0;
  const hintBlock = !hasHints ? '' : p.showHints
    ? `<div class="compose-hints">${hints}<button class="btn hint-reveal-btn hint-hide-btn" onclick="toggleComposeHint(${p.i})">${IC.x} hide</button></div>`
    : `<button class="btn hint-reveal-btn" onclick="toggleComposeHint(${p.i})">${IC.bulb} Hint</button>`;
  const constraintBlock = p.constraint
    ? `<div class="compose-constraint">${IC.star} <b>${escHtml(p.constraint)}</b></div>`
    : '';

  const verdictClass = p.submitted && p.review
    ? (p.review.verdict === 'correct' ? ' correct-card' : p.review.verdict === 'minor' ? ' partial-card' : ' wrong-card')
    : '';

  return `
    <div class="drill-card compose-card${verdictClass}" id="cc-${p.i}">
      <div class="compose-top">
        <div class="compose-idea">${escHtml(p.idea)}</div>
        <span class="num">${p.i + 1} / ${S.compose.prompts.length}</span>
      </div>
      <div class="compose-pre">${constraintBlock}${hintBlock}</div>
      <div class="answer-row">
        <textarea
          class="answer-input compose-input"
          id="ci-${p.i}"
          data-ci="${p.i}"
          autocomplete="off"
        >${escHtml(p.input)}</textarea>
        ${micButtonHTML(`ci-${p.i}`)}
        <button class="btn compose-submit" data-ci="${p.i}">${IC.send}</button>
      </div>
      ${p.submitted ? `<div class="feedback ${p.review ? (p.review.verdict === 'correct' ? 'ok' : p.review.verdict === 'minor' ? 'partial' : 'no') : ''}" id="cfb-${p.i}">${composeReviewHTML(p)}</div>` : ''}
      ${composeRevisionsHTML(p)}
    </div>
  `;
}

// Chain of revision attempts shown below the first correction. Each entry the
// student submits gets its own correction; while the latest verdict is not
// "correct", a fresh input is offered so the card grows entry→correction→…
function composeRevisionsHTML(p) {
  if (!p.submitted || !p.review) return '';
  const revs = p.revisions || [];
  // The most recent verdict decides whether we keep offering another attempt.
  const lastReview = revs.length ? revs[revs.length - 1].review : p.review;
  const lastLoading = revs.length ? revs[revs.length - 1].loading : p.loading;
  const solved = lastReview && lastReview.verdict === 'correct';

  const attempts = revs.map((rev, ri) => `
    <div class="compose-revision">
      <div class="compose-revision-entry"><span class="crev-arrow">↳</span> ${escHtml(rev.input)}</div>
      <div class="feedback ${rev.review ? (rev.review.verdict === 'correct' ? 'ok' : rev.review.verdict === 'minor' ? 'partial' : 'no') : ''}" id="crfb-${p.i}-${ri}">${composeReviewHTML(rev)}</div>
    </div>`).join('');

  // Offer a fresh input only when nothing is mid-review and it isn't solved yet.
  const openInput = (!solved && !lastLoading) ? `
    <div class="compose-revision-open">
      <div class="compose-revision-label">Revise and try again</div>
      <div class="answer-row">
        <textarea
          class="answer-input compose-input compose-revision-textarea"
          id="cri-${p.i}"
          data-cri="${p.i}"
          placeholder="type your revised sentence…"
          autocomplete="off"
        >${escHtml(p.draft || '')}</textarea>
        ${micButtonHTML(`cri-${p.i}`)}
        <button class="btn compose-revise-submit" data-cri="${p.i}">${IC.send}</button>
      </div>
    </div>` : '';

  if (!attempts && !openInput) return '';
  return `<div class="compose-revisions">${attempts}${openInput}</div>`;
}

function composeReviewHTML(p) {
  if (p.loading || !p.review) return '<span class="spin"></span> reviewing…';
  const r = p.review;
  const mark = r.verdict === 'correct' ? '✓ Looks good' : r.verdict === 'minor' ? '△ Minor fixes' : '✗ Needs work';
  const annotated = safeAnnotated(buildAnnotated(r.annotated || r.correction || ''));
  const speak = r.correction
    ? `<button class="speak-btn drill-speak" data-sentence="${escHtml(stripMarkers(r.correction))}" title="Listen">${IC.volume}</button>`
    : '';
  return `
    <div>${mark}</div>
    ${r.correction ? `<div class="compose-correction">${annotated} ${speak}</div>` : ''}
    ${r.translation ? `<div class="tl">${escHtml(r.translation)}</div>` : ''}
    ${r.note ? `<div style="margin-top:6px">${escHtml(r.note)}</div>` : ''}
  `;
}

async function submitCompose(i) {
  const p = S.compose.prompts[i];
  if (!p || p.loading) return;
  const inputEl = document.getElementById(`ci-${i}`);
  const ans = (inputEl ? inputEl.value : p.input).trim();
  if (!ans) return;
  syncComposeInputs();
  p.input = ans;
  p.submitted = true;
  p.loading = true;
  p.review = null;
  paintCompose();

  try {
    p.review = await reviewCompose(p, ans);
    // Record corrected mistakes for weak-point analysis
    if (p.review.verdict !== 'correct' && p.review.correction) {
      logMistake({ src: 'c', wrote: ans, fix: stripMarkers(p.review.correction), note: p.review.note, idea: p.idea, constraint: p.constraint });
    }
  } catch (e) {
    p.review = { verdict: 'minor', correction: '', annotated: '', translation: '', note: `Couldn't load review: ${e.message}` };
  }
  p.loading = false;

  // Full repaint so the card state, feedback, and score row all refresh together.
  // syncComposeInputs preserves anything typed in other cards during the await.
  syncComposeInputs();
  paintCompose();
  if (p.review && p.review.correction) speakJapanese(stripMarkers(p.review.correction));
}

// Submit a revised attempt for prompt i. Appends a new entry→correction pair
// to the card, reviewed exactly like the first try (same idea/constraint/hints).
async function submitRevision(i) {
  const p = S.compose.prompts[i];
  if (!p || !p.submitted) return;
  const revs = p.revisions || (p.revisions = []);
  if (revs.some(r => r.loading)) return; // one revision in flight at a time
  const el = document.getElementById(`cri-${i}`);
  const ans = (el ? el.value : (p.draft || '')).trim();
  if (!ans) return;
  syncComposeInputs();

  const rev = { input: ans, loading: true, review: null };
  revs.push(rev);
  p.draft = '';
  paintCompose();

  // Build the feedback history (first attempt + every prior revision) so the
  // reviewer stays consistent and credits fixes it already asked for.
  const priorRevs = revs.slice(0, -1);
  const history = [
    { wrote: p.input, correction: stripMarkers(p.review.correction || ''), note: p.review.note },
    ...priorRevs.map(r => ({ wrote: r.input, correction: stripMarkers(r.review?.correction || ''), note: r.review?.note })),
  ].filter(h => h.correction);

  try {
    rev.review = await reviewCompose(p, ans, history);
    if (rev.review.verdict !== 'correct' && rev.review.correction) {
      logMistake({ src: 'c', wrote: ans, fix: stripMarkers(rev.review.correction), note: rev.review.note, idea: p.idea, constraint: p.constraint });
    }
  } catch (e) {
    rev.review = { verdict: 'minor', correction: '', annotated: '', translation: '', note: `Couldn't load review: ${e.message}` };
  }
  rev.loading = false;

  syncComposeInputs();
  paintCompose();
  if (rev.review && rev.review.correction) speakJapanese(stripMarkers(rev.review.correction));
}

// Ask Claude to review one composed sentence against a prompt's idea/constraint.
// Shared by the first submission and every subsequent revision so corrections
// are graded identically. `history` carries earlier attempts + the corrections
// already shown, so revisions stay consistent with prior feedback instead of
// inventing a fresh "ideal" sentence each round. Returns a normalised review
// object (may throw).
async function reviewCompose(p, ans, history = []) {
  const hintBlock = (p.hints || []).map(h => `${h.jp}（${h.reading}）= ${h.en}`).join('; ');
  const sys = `You are a warm but precise Japanese tutor. A student was asked to write ONE Japanese sentence expressing a given idea.
The student may write in romaji, kana, or kanji — these are ALL equally acceptable. Script and orthography are NOT graded:
- NEVER treat a romaji-spelled particle (o for を, wa for は, e for へ) as an error.
- NEVER flag "use kanji" or "kana should be kanji" (or vice versa) as a correction.
- Do not let script/orthography choice affect the verdict at all.
TRANSCRIPTION / HOMOPHONES: The student may be dictating with speech-to-text, which frequently mis-hears a word as a HOMOPHONE — a different word with the same (or nearly the same) reading, e.g. 番/晩 (ban), 貴社/帰社/記者 (kisha), 橋/箸/端 (hashi), 雨/飴 (ame). Treat these as transcription artifacts, NOT vocabulary mistakes:
- If a wrong word is CLEARLY a same-reading homophone of the word the sentence obviously intends, do NOT count it as a word-choice error and do NOT lower the verdict for it.
- Put the intended word in "correction", and in "note" gently flag that it looks like a voice-transcription slip (e.g. "番 was likely mis-transcribed by voice input from 晩 (ban)"), rather than calling it wrong.
- This ONLY covers genuine same-sound homophones. Real grammar errors, wrong particles, wrong conjugation, missing words, or non-homophone wrong words are still graded normally and still affect the verdict.
Judge ONLY the actual Japanese: grammar, particle choice, conjugation, word choice, and whether it naturally expresses the intended meaning. Do not penalise valid alternative phrasings.
Return ONLY a JSON object, no markdown fences:
{
  "verdict": "correct" | "minor" | "wrong",
  "correction": "the natural Japanese sentence in normal orthography (kanji + kana), plain text",
  "annotated": "the SAME corrected sentence with [[word|reading|english]] markers on every word — kanji compounds, katakana, and hiragana words (2+ chars); reading in hiragana",
  "translation": "English translation of the corrected sentence",
  "note": "1–2 short sentences: if correct, brief praise; otherwise what you actually changed (grammar/word choice only) and why"
}
If the exercise specifies a REQUIRED grammar pattern, the answer must use it: if the Japanese is otherwise fine but does not use the required pattern, the verdict is "minor" and the note should nudge them toward it (rewrite the correction to use it). Wrong/unnatural Japanese is still "wrong".
Whenever the note mentions a Japanese word or phrase as a suggestion or example, append its romaji in parentheses, e.g. 洗濯をしなければならない (sentaku o shinakereba naranai).
verdict guide: "correct" = grammatical and natural meaning (correction may equal their sentence, just written in normal orthography); "minor" = small grammar fixes (particle, conjugation, word choice); "wrong" = wrong meaning, ungrammatical, not Japanese, or empty. Choosing romaji or kana is never a reason to drop below "correct". A pure homophone/voice-transcription slip alone (the intended word is obvious and the sentence is otherwise fine) does NOT drop the verdict below "correct" — just note the likely mis-transcription.
CONSISTENCY (when earlier attempts are shown): This is a multi-attempt exercise. You MUST stay consistent with feedback you already gave for the SAME prompt:
- Keep the SAME target/"correction" sentence you established earlier. Do NOT switch to a different equally-valid phrasing or re-word the ideal answer between attempts.
- If the student has now correctly applied a fix you previously asked for, that issue is RESOLVED — do not raise it again.
- If the student's new sentence matches (or is grammatically equivalent to) the correction you previously gave, the verdict MUST be "correct".
- Only report errors that genuinely REMAIN unfixed or are NEWLY introduced in the latest attempt; grade against the guidance you already gave.`;

  const historyBlock = history.length ? `Earlier attempts at THIS SAME prompt (oldest first) with the feedback you already gave:
${history.map((h, i) => `${i + 1}. Student wrote: "${h.wrote}"
   You corrected it to: "${h.correction}"${h.note ? `\n   You explained: ${h.note}` : ''}`).join('\n')}

` : '';

  const msg = `Idea to express (in English): ${p.idea}
${p.constraint ? `REQUIRED grammar pattern the answer must use: ${p.constraint}\n` : ''}${hintBlock ? `Suggested vocab (optional): ${hintBlock}\n` : ''}${historyBlock}Student wrote: "${ans}"`;

  const raw = await claude([{ role: 'user', content: msg }], sys, 600, 'claude-haiku-4-5-20251001');
  const r = parseLooseJSON(raw);
  return {
    verdict: ['correct', 'minor', 'wrong'].includes(r.verdict) ? r.verdict : 'minor',
    correction: r.correction || '',
    annotated: r.annotated || r.correction || '',
    translation: r.translation || '',
    note: r.note || '',
  };
}

function toggleComposeHint(i) {
  const p = S.compose.prompts[i];
  if (!p) return;
  p.showHints = !p.showHints;
  syncComposeInputs();
  paintCompose();
}

// ── ROLEPLAY MODE ─────────────────────────────────────────────────────────────
// Azure Japanese voices: NanamiNeural (young F), KeitaNeural (young M), DaichiNeural (mature M),
// AoiNeural (child F), MayuNeural (adult F), NaokiNeural (adult M), ShioriNeural (soft F)
const SCENARIO_POOL = [
  { id: 'sento',      jp: '銭湯',         en: 'Neighborhood bathhouse',    icon: '♨️',  char: 'Tanaka-san, a retired postman in his 70s',              voice: 'ja-JP-DaichiNeural', ctx: 'You\'re soaking in the local bathhouse. Tanaka-san, who\'s lived nearby for 40 years, settles in beside you and starts narrating the neighborhood\'s gossip — whether you asked or not.' },
  { id: 'ramen_ichi', jp: '深夜ラーメン', en: 'Late-night ramen stall',    icon: '🍜',  char: 'Goto-san, a taciturn chef who decides to talk tonight',  voice: 'ja-JP-NaokiNeural',  ctx: 'It\'s 1am and you\'re the only customer at a tiny counter. Chef Goto-san is famous for refusing to say more than three sentences to anyone — but tonight he seems to want to talk.' },
  { id: 'taxi',       jp: 'タクシー',     en: 'Opinionated taxi ride',     icon: '🚕',  char: 'Mori-san, a driver with strong opinions on everything',  voice: 'ja-JP-DaichiNeural', ctx: 'You\'ve hailed a taxi for a 20-minute ride. Mori-san immediately shares his views on Japanese society, the weather, and — unprompted — your hairstyle.' },
  { id: 'koban',      jp: '交番',         en: 'Lost at the police box',    icon: '🚔',  char: 'Yamamoto-kun, a very earnest young officer',            voice: 'ja-JP-KeitaNeural',  ctx: 'You\'ve come to report a lost umbrella — your third this month. Officer Yamamoto-kun is deeply serious about filling out the paperwork correctly.' },
  { id: 'hanami',     jp: '花見',         en: 'Cherry blossom party',      icon: '🌸',  char: 'Sato-san, who brought way too much food',               voice: 'ja-JP-MayuNeural',   ctx: 'You\'ve been invited to a hanami. Sato-san has set up an enormous spread and is anxiously making sure everyone eats enough. There is no escape from the rice balls.' },
  { id: 'kissa',      jp: '喫茶店',       en: 'Old-school coffee shop',    icon: '☕',  char: 'The Master, who opened this kissaten in 1972',          voice: 'ja-JP-DaichiNeural', ctx: 'You\'ve wandered into a tiny kissaten unchanged since the 70s. The Master makes your coffee with extreme deliberate slowness, then asks — in detail — where you\'re from.' },
  { id: 'furuhon',    jp: '古本屋',       en: 'Dusty old bookshop',        icon: '📚',  char: 'Ikeda-san, who knows where every single book is',      voice: 'ja-JP-NaokiNeural',  ctx: 'Floor-to-ceiling shelves. No apparent system. Yet Ikeda-san can find any book in under 10 seconds and is very curious what you\'re looking for today.' },
  { id: 'izakaya',    jp: '居酒屋',       en: 'After-work confession',     icon: '🍺',  char: 'Nakamura-san, a coworker hiding a secret',             voice: 'ja-JP-KeitaNeural',  ctx: 'Two beers in at an izakaya, Nakamura-san leans across the table and says there\'s something they\'ve been wanting to tell you for months.' },
  { id: 'onsen',      jp: '露天風呂',     en: 'Outdoor hot spring',        icon: '🛁',  char: 'An innkeeper who thinks you need life advice',         voice: 'ja-JP-DaichiNeural', ctx: 'You\'re soaking in an outdoor hot spring at a mountain inn. The elderly innkeeper joins you and, unprompted, begins sharing wisdom about life, marriage, and the importance of breakfast.' },
  { id: 'shogi',      jp: '公園将棋',     en: 'Park shogi match',          icon: '♟️',  char: 'Oyaji-san, a retired salaryman who plays every day',   voice: 'ja-JP-DaichiNeural', ctx: 'You\'ve sat at a public shogi board in the park. The old man immediately challenges you. He\'s played here every day for 15 years and has a story for every single move.' },
  { id: 'tachigui',   jp: '立ち食いそば', en: 'Standing soba bar',         icon: '🍱',  char: 'A salaryman who finishes his meal in 90 seconds',      voice: 'ja-JP-NaokiNeural',  ctx: 'Lunchtime standing soba. The man next to you demolishes his bowl in 90 seconds then — inexplicably — stays to discuss the regional differences in soba culture.' },
  { id: 'ufo',        jp: 'UFOキャッチャー', en: 'Crane game at the arcade', icon: '🕹️', char: 'A teenager who considers themselves an expert',        voice: 'ja-JP-KeitaNeural',  ctx: 'You\'re at a crane machine in a game center when a teenager materializes beside you. They have very specific opinions about your technique and insist on demonstrating the correct approach.' },
  { id: 'konbini3',   jp: 'コンビニ深夜', en: 'Konbini at 3am',            icon: '🏪',  char: 'A fellow night owl with a mysterious purchase',        voice: 'ja-JP-ShioriNeural', ctx: 'It\'s 3am. You and another customer keep reaching for the same thing on the shelf. They explain what they\'re buying and it raises far more questions than it answers.' },
  { id: 'temple',     jp: '寺の掃除',     en: 'Temple cleanup duty',       icon: '⛩️',  char: 'A young monk who is bad at being serene',              voice: 'ja-JP-KeitaNeural',  ctx: 'You\'ve volunteered to sweep a temple. The young monk assigned to work with you keeps interrupting the silence to ask for advice about completely non-spiritual problems.' },
  { id: 'recycle',    jp: 'リサイクル',   en: 'Recycle shop appraisal',    icon: '♻️',  char: 'Fujii-san, a brutally honest appraiser',               voice: 'ja-JP-NaokiNeural',  ctx: 'You\'ve brought items to sell. Fujii-san gives a long, detailed, and very candid assessment of everything you\'ve brought — including what it says about your taste.' },
  { id: 'ekiben',     jp: '駅弁選び',     en: 'Choosing a station bento',  icon: '🚂',  char: 'A vendor with fierce regional pride',                  voice: 'ja-JP-MayuNeural',   ctx: 'You\'re at a shinkansen station staring at bento options. The vendor — originally from a different prefecture — passionately explains why their regional box is superior to everything else.' },
  { id: 'vet',        jp: '動物病院',     en: 'Waiting at the vet',        icon: '🐱',  char: 'An owner treating a minor issue as a full crisis',     voice: 'ja-JP-NanamiNeural', ctx: 'You\'re in the waiting room. The person next to you has brought their cat for what turns out to be an extremely minor thing, but they are treating it as a medical emergency.' },
  { id: 'karaoke',    jp: 'カラオケ',     en: 'Karaoke box showdown',      icon: '🎤',  char: 'A friend who takes karaoke far too seriously',         voice: 'ja-JP-NanamiNeural', ctx: 'Your friend is warm and relaxed in everyday life — but inside a karaoke box they become intensely strategic about song selection. The queue is filling up and tensions are rising.' },
  { id: 'tofu',       jp: '豆腐屋',       en: 'Early morning tofu shop',   icon: '🌅',  char: 'A tofu maker who\'s been at it since 4am',            voice: 'ja-JP-DaichiNeural', ctx: 'You\'ve come to buy fresh tofu at 6am. The maker, up since 4am, is in a philosophical mood and wants to discuss the parallels between making good tofu and living a good life.' },
  { id: 'rakugo',     jp: '落語の後',     en: 'After the rakugo show',     icon: '🎭',  char: 'A young apprentice who just did their debut',          voice: 'ja-JP-KeitaNeural',  ctx: 'You\'re backstage after a rakugo performance. The apprentice is still in full costume, visibly anxious — it was their debut tonight and they desperately want honest feedback.' },
  { id: 'tsuri',      jp: '釣り',         en: 'Fishing off the pier',      icon: '🎣',  char: 'An old fisherman who measures time differently',       voice: 'ja-JP-DaichiNeural', ctx: 'You\'ve rented a rod at the pier. The old man next to you has fished this exact spot every morning for 30 years. He has a deeply unusual relationship with the concept of urgency.' },
  { id: 'curry',      jp: 'カレーの行列', en: 'Queuing for famous curry',  icon: '🍛',  char: 'A curry devotee who\'s been here 47 times',            voice: 'ja-JP-NaokiNeural',  ctx: 'You\'re in a long queue outside a legendary curry shop. The person in front has eaten here 47 times and will explain — in full — what makes the 90-minute wait worthwhile.' },
  { id: 'taiko',      jp: '太鼓',         en: 'Taiko drum trial lesson',   icon: '🥁',  char: 'A sensei who believes in one strike, one soul',        voice: 'ja-JP-DaichiNeural', ctx: 'You\'ve signed up for a trial taiko lesson. The sensei is warm but utterly exacting — your first 45 minutes involve only one drumstroke, repeated, until it is correct.' },
  { id: 'machiya',    jp: '町屋カフェ',   en: 'Converted machiya café',    icon: '🏮',  char: 'The owner who turned their ancestral home into a café', voice: 'ja-JP-ShioriNeural', ctx: 'You\'re in a beautiful old townhouse turned café. The owner explains the provenance of every object in the room. Some of it is 200 years old. More tea is poured than requested.' },
  { id: 'parrot',     jp: 'ペットカフェ', en: 'Pet café with a parrot',    icon: '🦜',  char: 'Jiro the parrot, who has opinions',                    voice: 'ja-JP-AoiNeural',    ctx: 'A large grey parrot named Jiro has memorized phrases from past customers. He keeps interrupting your conversation with the staff in ways that are confusing but contextually relevant.' },
  { id: 'gokon',      jp: '合コン',       en: 'Group date (gokon)',        icon: '🥂',  char: 'Someone who was also dragged here against their will', voice: 'ja-JP-ShioriNeural', ctx: 'You\'ve been brought to a gokon by a friend. The person next to you leans over and whispers that they were also dragged here against their will. You have found each other.' },
  { id: 'dojo',       jp: '道場',         en: 'After training at the dojo', icon: '🥋', char: 'A training partner who gets very philosophical post-session', voice: 'ja-JP-KeitaNeural', ctx: 'Training is over and you\'re stretching. Your training partner seems relaxed and happy — and wants to talk about what martial arts is actually for.' },
  { id: 'omiyage',    jp: 'お土産選び',   en: 'Choosing souvenirs',        icon: '🎁',  char: 'A shop assistant who knows everyone\'s preferences',   voice: 'ja-JP-NanamiNeural', ctx: 'You\'re at a souvenir shop trying to find the right gifts. The assistant remembers what previous customers liked and starts confidently directing you toward things you didn\'t know you needed.' },
  { id: 'yakkyoku',   jp: '薬局',         en: 'At the pharmacy',           icon: '💊',  char: 'A pharmacist who needs to know everything first',      voice: 'ja-JP-MayuNeural',   ctx: 'You\'ve come in for basic cold medicine. The pharmacist wants your full medical history, sleeping patterns, and diet before recommending anything. She is thorough. Very thorough.' },
  { id: 'sentou_furo',jp: 'ジム更衣室',  en: 'Gym changing room chat',    icon: '🏋️',  char: 'A gym regular who gives unsolicited training advice',  voice: 'ja-JP-NaokiNeural',  ctx: 'You\'re getting changed after a workout. A regular who\'s been coming here for years sizes you up immediately and starts offering very specific advice about your fitness routine.' },
  // ── Seasonal & festival ──
  { id: 'matsuri',    jp: '夏祭り',     en: 'Summer festival goldfish scoop', icon: '🎆', char: 'A festival vendor who bets you can\'t catch one',       voice: 'ja-JP-NaokiNeural',  ctx: 'The summer festival is packed. A goldfish scooping vendor watches you fail three times, then starts coaching you with dead-serious intensity — like a martial arts master, but for paper scoops.' },
  { id: 'hatsumode',  jp: '初詣',       en: 'New Year shrine visit',         icon: '⛩️', char: 'An elderly woman who reads fortunes dramatically',      voice: 'ja-JP-MayuNeural',   ctx: 'January 1st, and the shrine line stretches forever. The woman behind you has already read her fortune and is narrating it like a movie trailer. She insists on interpreting yours too.' },
  { id: 'obon',       jp: 'お盆',       en: 'Obon family gathering',         icon: '🏮', char: 'A cousin you\'ve never met who knows everything about you', voice: 'ja-JP-NanamiNeural', ctx: 'You\'re at a relative\'s house for Obon. A cousin you\'ve never met appears to know your entire life history and is eager to catch up on years of missed gossip.' },
  { id: 'setsubun',   jp: '節分',       en: 'Bean-throwing at the temple',   icon: '👹', char: 'A child who takes demon-chasing very seriously',        voice: 'ja-JP-AoiNeural',    ctx: 'It\'s Setsubun and a child at the temple hands you a bag of beans with military precision. They have a tactical plan for maximum demon expulsion and need your cooperation.' },
  { id: 'tanabata',   jp: '七夕',       en: 'Writing wishes at Tanabata',    icon: '🎋', char: 'A stranger who asks what you\'ll wish for',             voice: 'ja-JP-ShioriNeural', ctx: 'You\'re tying a wish to a bamboo branch at a Tanabata display. The person next to you wants to compare wishes and gets unexpectedly philosophical about what people really want.' },
  // ── Work & office ──
  { id: 'elevator',   jp: 'エレベーター', en: 'Awkward elevator small talk',  icon: '🛗', char: 'A department head you\'ve never spoken to',             voice: 'ja-JP-DaichiNeural', ctx: 'You step into the elevator and it\'s just you and the intimidating department head. 30 floors to go. They suddenly ask you a surprisingly personal question.' },
  { id: 'nomikai',    jp: '飲み会',     en: 'Office drinking party',         icon: '🍶', char: 'Suzuki-buchou, who becomes a different person after beer', voice: 'ja-JP-DaichiNeural', ctx: 'At the office nomikai, your normally stern boss Suzuki-buchou is three beers in and telling stories about his failed dreams of becoming a rock musician. He wants to know your secret ambitions.' },
  { id: 'shinsotsu',  jp: '新卒研修',   en: 'New employee training day',     icon: '👔', char: 'A fellow new hire who is hilariously over-prepared',    voice: 'ja-JP-KeitaNeural',  ctx: 'It\'s your first day of company training. The person next to you has color-coded notes, three pens, and has already memorized the company song. They want to form a study group.' },
  { id: 'copying',    jp: 'コピー室',   en: 'Copier room confession',        icon: '🖨️', char: 'A senpai who only shares real talk by the copier',      voice: 'ja-JP-MayuNeural',   ctx: 'You\'re making copies and a senpai appears. Something about the copier room makes people honest — they start telling you things about the company they\'d never say at their desk.' },
  // ── Transport & travel ──
  { id: 'shinkansen', jp: '新幹線',     en: 'Shinkansen seatmate chat',      icon: '🚄', char: 'A businesswoman heading home after a long week',        voice: 'ja-JP-MayuNeural',   ctx: 'Three hours on the Shinkansen. The woman in the next seat has cracked open an ekiben and a beer at 2pm on a Friday. She\'s in a reflective mood and starts telling you about her week.' },
  { id: 'ferry',      jp: 'フェリー',   en: 'Overnight ferry to an island',  icon: '⛴️', char: 'A fisherman returning home after selling his catch',    voice: 'ja-JP-DaichiNeural', ctx: 'You\'re on the overnight ferry. A weathered fisherman shares the deck with you, watching the stars. He talks about the sea like it\'s a person he\'s known his whole life.' },
  { id: 'bus_rural',  jp: '路線バス',   en: 'Last bus in the countryside',   icon: '🚌', char: 'The only other passenger, a grandmother with a huge bag', voice: 'ja-JP-MayuNeural',   ctx: 'You\'re on the last bus through the mountains. The only other passenger is a grandmother with an enormous bag of vegetables. She insists on sharing them and telling you how to cook each one.' },
  { id: 'bicycle',    jp: 'レンタサイクル', en: 'Lost on a rental bike tour', icon: '🚲', char: 'A local student who rescues lost cyclists regularly',   voice: 'ja-JP-NanamiNeural', ctx: 'You\'re hopelessly lost on a rental bike in a small town. A high school student pulls up alongside you — apparently this happens so often they\'ve become an unofficial guide.' },
  // ── Food & drink deep cuts ──
  { id: 'wagashi',    jp: '和菓子屋',   en: 'Traditional sweets workshop',   icon: '🍡', char: 'A 4th-generation wagashi artisan',                     voice: 'ja-JP-ShioriNeural', ctx: 'You\'ve signed up for a wagashi-making class. The artisan watches your hands like a hawk and has a story for every shape. She says the bean paste knows when you\'re anxious.' },
  { id: 'sake',       jp: '酒蔵',       en: 'Sake brewery tour tasting',     icon: '🍶', char: 'A young toji who broke family tradition to innovate',   voice: 'ja-JP-KeitaNeural',  ctx: 'You\'re on a sake brewery tour. The young head brewer went against his father\'s recipes to create something new. He\'s pouring samples and explaining each one like introducing a friend.' },
  { id: 'yatai',      jp: '屋台',       en: 'Fukuoka yatai food stall',      icon: '🍢', char: 'A yatai owner who seats strangers together on purpose',  voice: 'ja-JP-NaokiNeural',  ctx: 'You\'re squeezed onto a bench at a Fukuoka yatai. The owner has a talent for making strangers talk to each other. Tonight it\'s you and a salary man who just quit his job.' },
  { id: 'kissaten2',  jp: '純喫茶',     en: 'Retro kissaten cream soda',     icon: '🍈', char: 'A university student writing a novel here every day',    voice: 'ja-JP-NanamiNeural', ctx: 'You ordered a cream soda at a retro kissaten. The student at the next table looks up from their manuscript and asks your opinion on a plot point, as if you\'ve been following along.' },
  { id: 'depachika',  jp: 'デパ地下',   en: 'Department store food hall',     icon: '🎀', char: 'A sample lady with a PhD in persuasion',                voice: 'ja-JP-MayuNeural',   ctx: 'You\'re in the depachika just browsing. A sample lady intercepts you with a toothpick of wagyu. Before you know it, you\'re hearing the cow\'s life story and reaching for your wallet.' },
  // ── Nature & outdoors ──
  { id: 'hiking',     jp: '登山',       en: 'Mountain trail encounter',      icon: '⛰️', char: 'A 78-year-old hiker who summits weekly',                voice: 'ja-JP-DaichiNeural', ctx: 'You\'re struggling up a mountain trail when a 78-year-old passes you at twice your speed. They pause to wait for you and share trail wisdom accumulated over hundreds of climbs.' },
  { id: 'hanabi',     jp: '花火大会',   en: 'Fireworks festival blanket',    icon: '🎇', char: 'A family who insists you share their spot and snacks',   voice: 'ja-JP-MayuNeural',   ctx: 'You\'re looking for a spot at the fireworks festival. A family waves you over to share their blanket. Within minutes you have a beer, edamame, and a seat. They want to know everything.' },
  { id: 'neko_jima',  jp: '猫島',       en: 'Cat island ferry dock',         icon: '🐈', char: 'The island\'s self-appointed cat historian',             voice: 'ja-JP-ShioriNeural', ctx: 'You\'ve arrived at a cat island. An elderly resident appears and begins introducing you to specific cats by name, explaining their family trees and political alliances.' },
  { id: 'onsen_town', jp: '温泉街',     en: 'Strolling an onsen town',       icon: '🌙', char: 'A ryokan worker on their break, in yukata and geta',    voice: 'ja-JP-NanamiNeural', ctx: 'You\'re strolling through an onsen town at dusk. A ryokan worker on break falls into step beside you, pointing out hidden spots that only locals know — a free foot bath, the best view.' },
  // ── Culture & craft ──
  { id: 'pottery',    jp: '陶芸教室',   en: 'Pottery wheel lesson',          icon: '🏺', char: 'A sensei who communicates mostly through sighs',        voice: 'ja-JP-DaichiNeural', ctx: 'Your clay is a disaster. The pottery sensei says nothing, sighs deeply, then gently reshapes it with one hand. Eventually words come — spare, precise, and oddly profound.' },
  { id: 'manga_cafe', jp: '漫画喫茶',   en: 'Manga café late night',         icon: '📖', char: 'A regular who\'s read everything in here — literally',   voice: 'ja-JP-KeitaNeural',  ctx: 'It\'s 2am at a manga café. The person in the next booth leans over and asks what you\'re reading. They have frighteningly specific opinions about every series on the shelf.' },
  { id: 'shodou',     jp: '書道',       en: 'Calligraphy class',             icon: '✒️', char: 'A sensei who reads personality from brushstrokes',       voice: 'ja-JP-MayuNeural',   ctx: 'You\'re in a calligraphy class. The sensei watches you write one character, then calmly explains what it reveals about your personality. It\'s uncomfortably accurate.' },
  { id: 'kimono',     jp: '着物レンタル', en: 'Kimono rental fitting',        icon: '👘', char: 'A dresser with encyclopedic pattern knowledge',         voice: 'ja-JP-ShioriNeural', ctx: 'You\'re getting fitted for a rental kimono. The dresser holds up each option and explains the symbolism of every pattern — seasons, wishes, hidden messages woven into silk.' },
  // ── Everyday quirky ──
  { id: 'laundry',    jp: 'コインランドリー', en: 'Midnight laundromat',      icon: '🧺', char: 'A night-shift worker doing laundry and life reflection', voice: 'ja-JP-NaokiNeural',  ctx: 'Midnight at a coin laundry. The only other person is staring at the dryer like it contains the meaning of life. They start talking about their job, their dreams, and fabric softener preferences.' },
  { id: 'jihanki',    jp: '自販機',     en: 'Vending machine in the mountains', icon: '🥤', char: 'A hiker amazed the machine exists here',               voice: 'ja-JP-KeitaNeural',  ctx: 'There\'s a vending machine on a mountain road in the middle of nowhere. Another hiker is standing in front of it in disbelief. This shared miracle becomes the basis for a long conversation.' },
  { id: 'post_office',jp: '郵便局',     en: 'Sending a package home',        icon: '📮', char: 'A postal worker who treats every package like treasure', voice: 'ja-JP-MayuNeural',   ctx: 'You\'re sending a package overseas. The postal worker wants to know exactly what\'s inside — not for customs, but because they\'re genuinely curious. They have opinions about wrapping technique.' },
  { id: 'barber',     jp: '床屋',       en: 'Old-school barber shop',        icon: '💈', char: 'A barber who\'s been cutting hair since the 60s',        voice: 'ja-JP-DaichiNeural', ctx: 'You\'ve walked into a barber shop that hasn\'t changed since 1965. The barber moves slowly, talks about how hairstyles reflect the era, and has a story for every decade on the wall.' },
  { id: 'flea',       jp: '蚤の市',     en: 'Sunday flea market haggle',     icon: '🪙', char: 'A seller who prices things based on the story behind them', voice: 'ja-JP-NaokiNeural', ctx: 'At a Sunday flea market, a vendor has priced a chipped teacup at ¥5000 and a gold watch at ¥200. Every item has a story, and the price depends entirely on how good the story is.' },
  { id: 'dentist',    jp: '歯医者',     en: 'Chatty dental hygienist',       icon: '🦷', char: 'A hygienist who asks questions while your mouth is full', voice: 'ja-JP-NanamiNeural', ctx: 'You\'re at the dentist. The hygienist asks you detailed questions about your life while both hands are in your mouth. She somehow understands your garbled responses perfectly.' },
  // ── Night life & entertainment ──
  { id: 'jazz_bar',   jp: 'ジャズバー', en: 'Tiny basement jazz bar',        icon: '🎷', char: 'A bartender who only speaks during song breaks',        voice: 'ja-JP-NaokiNeural',  ctx: 'A basement bar with eight seats. The bartender times all conversation to the gaps between songs. During music, silence is absolute. Between sets, he\'s surprisingly chatty.' },
  { id: 'batting',    jp: 'バッティングセンター', en: 'Batting center rivalry', icon: '⚾', char: 'A salaryman who visits every night to de-stress',       voice: 'ja-JP-NaokiNeural',  ctx: 'You\'re at a batting center. The salaryman in the next cage has clearly been here every night this week. He notices your swing, offers tips, and eventually confesses this is his therapy.' },
  { id: 'pachinko',   jp: 'パチンコ',   en: 'Outside the pachinko parlor',   icon: '🎰', char: 'A retiree who treats it as a social club',              voice: 'ja-JP-DaichiNeural', ctx: 'You\'re outside a pachinko parlor when a retiree exits triumphantly. He doesn\'t care about winning — he comes for the community. He explains the unwritten social rules of the regulars.' },
  { id: 'escape_rm',  jp: '脱出ゲーム', en: 'Escape room with a stranger',   icon: '🔐', char: 'A stranger paired with you who is very competitive',    voice: 'ja-JP-NanamiNeural', ctx: 'You\'ve been paired with a stranger for a two-person escape room. They are treating it like a life-or-death mission and expect total cooperation. The clock is ticking.' },
  // ── Neighborhood & community ──
  { id: 'chounaikai',jp: '町内会',     en: 'Neighborhood association meeting', icon: '🏘️', char: 'The neighborhood chief who runs meetings like a general', voice: 'ja-JP-DaichiNeural', ctx: 'You\'ve been asked to attend the neighborhood association meeting. The chief has a 15-item agenda, strong opinions about garbage sorting, and a surprising amount of power over local parking.' },
  { id: 'dagashi',    jp: '駄菓子屋',   en: 'Retro candy shop after school', icon: '🍬', char: 'The shop owner who\'s watched kids grow up for 40 years', voice: 'ja-JP-MayuNeural',   ctx: 'You\'ve wandered into a tiny dagashiya. The owner knows every child in the neighborhood by name and remembers what candy they bought 20 years ago. She gives you the newcomer treatment.' },
  { id: 'shotengai',  jp: '商店街',     en: 'Dying shopping street revival',  icon: '🏪', char: 'A young shop owner trying to save the street',           voice: 'ja-JP-KeitaNeural',  ctx: 'Half the shops on this shotengai are shuttered. But one young owner has big plans to revive it. They rope you into taste-testing their new product and want your honest foreign perspective.' },
];

const AZURE_VOICES = ['ja-JP-NanamiNeural','ja-JP-KeitaNeural','ja-JP-DaichiNeural','ja-JP-AoiNeural','ja-JP-MayuNeural','ja-JP-NaokiNeural','ja-JP-ShioriNeural'];

function fallbackScenarios() {
  const favIds = S.favorites.map(f => f.id);
  const pool = SCENARIO_POOL.filter(s => !favIds.includes(s.id));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 6);
}

const JP_SCENARIO_THEMES = [
  'seasonal festivals & traditions', 'workplace & office culture', 'trains, buses & travel mishaps',
  'food artisans & hidden restaurants', 'nature, mountains & the sea', 'traditional arts & crafts',
  'late-night encounters & nightlife', 'neighborhood life & community', 'medical & everyday errands',
  'school & university life', 'sports & hobbies', 'family gatherings & relationships',
  'rural Japan & countryside', 'temples, shrines & spirituality', 'shopping & markets',
  'technology & modern life', 'music, art & performance', 'animals & pets',
  'housing & moving', 'childhood nostalgia & memories',
  'convenience stores & vending-machine culture', 'onsen & bathhouse etiquette',
  'anime, manga & otaku subculture', 'idol & fan culture', 'retro arcades & video games',
  'weather, earthquakes & disaster preparedness', 'superstitions, fortune-telling & omens',
  'ghosts, yokai & urban legends', 'love, dating & awkward confessions', 'breakups & heartbreak',
  'aging, retirement & elderly life', 'startups, side hustles & big ambitions',
  'gardening, bonsai & houseplants', 'cars, motorcycles & road trips',
  'fashion, thrift shops & street style', 'baseball & die-hard sports fandom',
  'martial arts & discipline', 'cooking disasters & home kitchens',
  'cleaning, minimalism & decluttering', 'money troubles & extreme frugality',
  'lost & found situations', 'rush-hour commuting chaos', 'part-time jobs (arubaito)',
  'exam stress & cram schools', 'moving to the big city', 'homesickness & living far away',
  'unexpected reunions with old friends', 'mistaken identity & misunderstandings',
  'small kindnesses from strangers', 'rivalry, competition & one-upmanship',
  'sake, craft beer & bar-counter confessions', 'street performers & buskers',
  'photography & chasing the perfect shot', 'obsessive collectors & niche hobbies',
  'DIY, repairs & fixing broken things', 'birthdays, anniversaries & gift-giving mishaps',
  'snow country & deep-winter life', 'sweltering summer & cicada nights',
  'convenience & modern gadgets breaking down', 'secondhand shops & buried treasure',
];

// A fully-open theme, injected occasionally for maximum unpredictability.
const WILDCARD_JP_THEME = 'anything goes — completely unexpected, surreal, or wildly varied settings anywhere in Japan (surprise the learner, avoid the obvious)';

function pickJpTheme() {
  // ~30% of the time, go fully random for variety.
  if (Math.random() < 0.3) return WILDCARD_JP_THEME;
  const used = JSON.parse(sessionStorage.getItem('renshuu_used_jp_themes') || '[]');
  const available = JP_SCENARIO_THEMES.filter(t => !used.includes(t));
  const pool = available.length > 0 ? available : JP_SCENARIO_THEMES;
  const theme = pool[Math.floor(Math.random() * pool.length)];
  const next = available.length > 1 ? [...used, theme] : [theme];
  sessionStorage.setItem('renshuu_used_jp_themes', JSON.stringify(next));
  return theme;
}

async function generateScenarios() {
  // Try to load cached AI-generated scenarios first
  const cached = sessionStorage.getItem('renshuu_scenarios_cache');
  if (cached) {
    try {
      const arr = JSON.parse(cached);
      if (Array.isArray(arr) && arr.length >= 6) {
        S.scenarios = arr.slice(0, 6);
        sessionStorage.removeItem('renshuu_scenarios_cache');
        sessionStorage.setItem('renshuu_scenarios', JSON.stringify(S.scenarios));
        // Pre-generate next batch in background
        generateAndCacheJpScenarios();
        return;
      }
    } catch (_) {}
  }

  const theme = pickJpTheme();
  const maxRetries = 2;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const reply = await claude([{ role: 'user', content: `Generate 6 unique, creative Japanese roleplay scenarios for a language learner.

THEME FOCUS for this batch: "${theme}"
At least 4 of the 6 scenarios should relate to this theme. The other 2 can be wildcard — any setting.

Each should have a vivid, memorable character and an interesting situation set in Japan. Vary the character ages, genders, and personality types. Include a mix of: funny, serious, heartwarming, and awkward situations. Avoid clichés like "helpful shopkeeper" or "friendly old man" — give characters specific quirks, secrets, or obsessions.

Return ONLY a JSON array (no markdown, no explanation) where each object has:
- "id": short kebab-case identifier
- "jp": location/situation name in Japanese (2-4 characters)
- "en": short English description (3-6 words)
- "icon": a single emoji that fits the scene
- "char": one-line character description (name + personality quirk — be specific!)
- "ctx": 2-3 sentence scene setup, written in second person, vivid and cinematic
- "gender": "male_old", "male_young", "male_adult", "female_young", "female_adult", "female_soft", or "child"

Think: the opening of a short film. Surprise me.` }],
      'You are a creative scenario designer for a Japanese language learning app. You specialize in creating vivid, culturally authentic scenarios with memorable characters. Output valid JSON only.',
      2000, 'claude-haiku-4-5-20251001');

      const parsed = JSON.parse(reply.replace(/```json?\n?/g, '').replace(/```/g, '').trim());
      if (!Array.isArray(parsed) || parsed.length < 1) throw new Error('Bad format');

      const voiceMap = {
        male_old: 'ja-JP-DaichiNeural', male_young: 'ja-JP-KeitaNeural', male_adult: 'ja-JP-NaokiNeural',
        female_young: 'ja-JP-NanamiNeural', female_adult: 'ja-JP-MayuNeural', female_soft: 'ja-JP-ShioriNeural',
        child: 'ja-JP-AoiNeural',
      };
      S.scenarios = parsed.map(s => ({
        id: s.id || ('gen_' + Math.random().toString(36).slice(2, 8)),
        jp: s.jp, en: s.en, icon: s.icon || '🎭',
        char: s.char, ctx: s.ctx,
        voice: voiceMap[s.gender] || AZURE_VOICES[Math.floor(Math.random() * AZURE_VOICES.length)],
      }));
      sessionStorage.setItem('renshuu_scenarios', JSON.stringify(S.scenarios));
      // Pre-generate next batch in background
      generateAndCacheJpScenarios();
      return;
    } catch (e) {
      console.warn(`Scenario generation attempt ${attempt + 1} failed:`, e);
      if (attempt === maxRetries) {
        console.warn('All retries exhausted, using fallback pool');
        S.scenarios = fallbackScenarios();
      }
    }
  }
}

async function generateAndCacheJpScenarios() {
  try {
    const theme = pickJpTheme();
    const reply = await claude([{ role: 'user', content: `Generate 6 unique, creative Japanese roleplay scenarios for a language learner.

THEME FOCUS for this batch: "${theme}"
At least 4 of the 6 scenarios should relate to this theme. The other 2 can be wildcard — any setting.

Each should have a vivid, memorable character and an interesting situation set in Japan. Vary the character ages, genders, and personality types. Include a mix of: funny, serious, heartwarming, and awkward situations. Avoid clichés like "helpful shopkeeper" or "friendly old man" — give characters specific quirks, secrets, or obsessions.

Return ONLY a JSON array (no markdown, no explanation) where each object has:
- "id": short kebab-case identifier
- "jp": location/situation name in Japanese (2-4 characters)
- "en": short English description (3-6 words)
- "icon": a single emoji that fits the scene
- "char": one-line character description (name + personality quirk — be specific!)
- "ctx": 2-3 sentence scene setup, written in second person, vivid and cinematic
- "gender": "male_old", "male_young", "male_adult", "female_young", "female_adult", "female_soft", or "child"

Think: the opening of a short film. Surprise me.` }],
    'You are a creative scenario designer for a Japanese language learning app. You specialize in creating vivid, culturally authentic scenarios with memorable characters. Output valid JSON only.',
    2000, 'claude-haiku-4-5-20251001');

    const parsed = JSON.parse(reply.replace(/```json?\n?/g, '').replace(/```/g, '').trim());
    if (Array.isArray(parsed) && parsed.length >= 1) {
      const voiceMap = {
        male_old: 'ja-JP-DaichiNeural', male_young: 'ja-JP-KeitaNeural', male_adult: 'ja-JP-NaokiNeural',
        female_young: 'ja-JP-NanamiNeural', female_adult: 'ja-JP-MayuNeural', female_soft: 'ja-JP-ShioriNeural',
        child: 'ja-JP-AoiNeural',
      };
      const cached = parsed.map(s => ({
        id: s.id || ('gen_' + Math.random().toString(36).slice(2, 8)),
        jp: s.jp, en: s.en, icon: s.icon || '🎭',
        char: s.char, ctx: s.ctx,
        voice: voiceMap[s.gender] || AZURE_VOICES[Math.floor(Math.random() * AZURE_VOICES.length)],
      }));
      sessionStorage.setItem('renshuu_scenarios_cache', JSON.stringify(cached));
    }
  } catch (e) {
    console.warn('Background scenario cache generation failed:', e);
  }
}

async function refreshScenarios() {
  // Show loading state
  const grid = document.querySelector('.scenario-grid:last-of-type');
  if (grid) grid.innerHTML = '<div style="color:var(--muted);font-size:12px;padding:20px;text-align:center">Generating fresh scenarios…</div>';
  await generateScenarios();
  if (S.scenario && !S.scenarios.find(s => s.id === S.scenario.id) && !S.favorites.find(f => f.id === S.scenario.id)) {
    S.scenario = null;
    S.convo = [];
  }
  renderRoleplay();
}

function toggleFavorite(id) {
  const idx = S.favorites.findIndex(f => f.id === id);
  if (idx === -1) {
    // Find the full scenario object from current scenarios or pool
    const sc = S.scenarios.find(s => s.id === id) || SCENARIO_POOL.find(s => s.id === id);
    if (sc) {
      const fav = { ...sc };
      // Save conversation if this is the active scenario
      if (S.scenario?.id === id && S.convo.length) {
        fav.convo = S.convo.map(m => ({ role: m.role, content: m.content, correction: m.correction || undefined }));
      }
      S.favorites.push(fav);
    }
  } else {
    S.favorites.splice(idx, 1);
  }
  saveFavorites();
  renderRoleplay();
  if (S.scenario) scrollChat();
}


function saveFavorites() {
  localStorage.setItem('renshuu_favorites', JSON.stringify(S.favorites));
  // Sync to gist in background
  gistPushAll();
}

// ── Pixel-art character sprites ──────────────────────────────────────────
const CHAR_SPRITES = {
  mature_male: {
    hair: '#8C8C8C', hairHl: '#B4B4B4',
    shirt: '#2E4A6A', shirtHl: '#4A6A8A',
    pixels: [
      '....HHHHHHHH....',
      '...HHSSSSSSHHH..',
      '..HSSSSSSSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HSEESSSSEESH..',
      '..HS..SSSS..SH..',
      '..HSSSSnSSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HSSSSmmSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HHSSSSSSSSSH..',
      '....ssssssss....',
      '....BBBBBBBB....',
      '....BBbbbbBB....',
      '....BBBBBBBB....',
    ]
  },
  adult_male: {
    hair: '#1A0800', hairHl: '#3A2010',
    shirt: '#1A3A6A', shirtHl: '#2A5A90',
    pixels: [
      '..HHHHHHHHHHHH..',
      '..HHHSSSSSSHHH..',
      '..HSSSSSSSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HSEESSSSEESH..',
      '..HS..SSSS..SH..',
      '..HSSSSnSSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HSSSSmmSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HHSSSSSSSSSH..',
      '....ssssssss....',
      '....BBBBBBBB....',
      '....BBbbbbBB....',
      '....BBBBBBBB....',
    ]
  },
  young_male: {
    hair: '#1A0800', hairHl: '#4A2010',
    shirt: '#1A6030', shirtHl: '#2A8050',
    pixels: [
      '..HHHhHHHHhHHH..',
      '..HHHSSSSSSHHH..',
      '..HSSSSSSSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HSEESSSSEESH..',
      '..HS..SSSS..SH..',
      '..HSSSSnSSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HSSSSmmSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HHSSSSSSSSSH..',
      '....ssssssss....',
      '....BBBBBBBB....',
      '....BBbbbbBB....',
      '....BBBBBBBB....',
    ]
  },
  adult_female: {
    hair: '#1A0800', hairHl: '#3A2010',
    shirt: '#8A2050', shirtHl: '#AA4070',
    pixels: [
      '..HHHHHHHHHHHH..',
      '..HHHhhhhhHHHH..',
      '..HSSSSSSSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HSEESSSSEESH..',
      '..HS..SSSS..SH..',
      '..HSSSSnSSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HSSSSmmSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HHSSSSSSSSSH..',
      '..HHHhhhhhHHHH..',
      '.HHhBBBBBBBBhHH.',
      '.HHhBBbbbbBBhHH.',
      '.HHhBBBBBBBBhHH.',
    ]
  },
  young_female: {
    hair: '#1A0800', hairHl: '#3A2010',
    shirt: '#6030A0', shirtHl: '#8050C0',
    pixels: [
      '..HHHHHHHHHHHH..',
      '..HHHhhhhhHHHH..',
      '..HSSSSSSSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HSEESSSSEESH..',
      '..HS..SSSS..SH..',
      '..HSSSSnSSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HSSSSmmSSSSH..',
      '..HSSSSSSSSSSH..',
      '..HHSSSSSSSSSH..',
      '..HHHhhhhhHHHH..',
      '.HHhBBBBBBBBhHH.',
      '.HHhBBbbbbBBhHH.',
      '.HHhBBBBBBBBhHH.',
    ]
  },
};

const VOICE_SPRITE_MAP = {
  'ja-JP-DaichiNeural': 'exec_man',
  'ja-JP-NaokiNeural':  'salaryman',
  'ja-JP-KeitaNeural':  'student_boy',
  'ja-JP-NanamiNeural': 'office_woman',
  'ja-JP-MayuNeural':   'cool_woman',
  'ja-JP-ShioriNeural': 'student_girl',
  'ja-JP-AoiNeural':    'child',
  // English voices (for reverse roleplay)
  'en-US-GuyNeural':      'burly_man',
  'en-US-DavisNeural':    'student_boy',
  'en-US-JennyNeural':    'office_woman',
  'en-US-AriaNeural':     'cool_woman',
  'en-GB-RyanNeural':     'elder_man',
  'en-GB-SoniaNeural':    'elder_woman',
  'en-AU-WilliamNeural':  'salaryman',
  'en-AU-NatashaNeural':  'student_girl',
};

// Maps the HD archetypes to the legacy 16×16 overworld sprites (canvas NPCs).
const HD_TO_LEGACY = {
  exec_man:'mature_male', salaryman:'adult_male', student_boy:'young_male',
  office_woman:'adult_female', student_girl:'young_female', elder_man:'mature_male',
  elder_woman:'adult_female', burly_man:'adult_male', cool_woman:'adult_female',
  child:'young_female',
};

function renderSprite(type, px) {
  px = px || 2;
  const sp = CHAR_SPRITES[type] || CHAR_SPRITES.adult_male;
  const size = 16 * px;
  const cm = {
    '.': null, 'S': '#EFC090', 's': '#C89060',
    'H': sp.hair, 'h': sp.hairHl,
    'E': '#1A0800', 'W': '#F8F8F8',
    'm': '#8B3030', 'n': '#D09060',
    'B': sp.shirt, 'b': sp.shirtHl,
  };
  let rects = '';
  sp.pixels.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const c = cm[ch];
      if (c) rects += `<rect x="${x*px}" y="${y*px}" width="${px}" height="${px}" fill="${c}"/>`;
    });
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">${rects}</svg>`;
}

function getSprite(voice, px) {
  return renderSprite(VOICE_SPRITE_MAP[voice] || 'adult_male', px);
}

// ── Scenario-specific sprite modifications ───────────────────────────────
// hatRows: replaces pixel rows 0–1 (hair top). Use K=hatColor, k=hatHl, S=skin
// overlay: array of {x,y,c} drawn on top of the base sprite
// ── Accessory kit: named parts that can be applied to any sprite ─────────
// hatRows replace pixel rows 0-1. K=hatColor, k=hatHl, S=skin.
// overlay: [{x,y,c}] drawn on top.
const ACCESSORY_KIT = {
  // ── Shoulder companions ──────────────────────────────────────────────
  parrot: {
    overlay:[
      {x:13,y:8, c:'#22AA22'},{x:14,y:8, c:'#FF6600'},
      {x:13,y:9, c:'#22AA22'},{x:14,y:9, c:'#22AA22'},
      {x:13,y:10,c:'#FFCC00'},{x:14,y:10,c:'#22AA22'},
      {x:13,y:11,c:'#157715'},{x:14,y:11,c:'#157715'},
    ]
  },
  cat: {
    overlay:[
      {x:13,y:7,c:'#E08830'},{x:15,y:7,c:'#E08830'},
      {x:13,y:8,c:'#E08830'},{x:14,y:8,c:'#E08830'},{x:15,y:8,c:'#E08830'},
      {x:13,y:9,c:'#E08830'},{x:14,y:9,c:'#EEEECC'},{x:15,y:9,c:'#E08830'},
      {x:13,y:10,c:'#CC7720'},{x:14,y:10,c:'#CC7720'},{x:15,y:10,c:'#CC7720'},
      {x:12,y:11,c:'#CC7720'},{x:13,y:11,c:'#CC7720'},
    ]
  },
  // ── Hats ─────────────────────────────────────────────────────────────
  police_cap: {
    hatRows:['..KKKKKKKKKKKK..','..kKKKKKKKKKKk..'],
    hatColor:'#1A2A6A', hatHl:'#2A3A7A',
    overlay:[{x:7,y:1,c:'#C8A020'},{x:8,y:1,c:'#C8A020'}]
  },
  // chef_hat is computed dynamically (mature vs adult/young base)
  tonsure: {
    hatRows:['..KKKKKKKKKKKK..','..KKKKKKKKKKKK..'],
    hatColor:'#EFC090', hatHl:'#EFC090',
  },
  fishing_hat: {
    hatRows:['....kKkKkKkK....', '.KKKKKKKKKKKKKK.'],
    hatColor:'#8B7355', hatHl:'#A68B60',
  },
  taxi_cap: {
    hatRows:['....KKKKKKKK....','..kKKKKKKKKKKk..'],
    hatColor:'#1A1A1A', hatHl:'#2A2A2A',
  },
  wide_hat: {
    hatRows:['....KKKKKKKK....', '.kKKKKKKKKKKKKk.'],
    hatColor:'#7A8C40', hatHl:'#9AAA55',
  },
  baseball_cap: {
    hatRows:['..KKKKKKKKKKKK..', '.kKKKKKKKKKKKKk.'],
    hatColor:'#CC2222', hatHl:'#AA1111',
  },
  beanie: {
    hatRows:['..KkKkKkKkKkKk..','..KKKKKKKKKKKK..'],
    hatColor:'#446688', hatHl:'#335577',
  },
  beret: {
    hatRows:['..KKKKKKKKKKkK..','...KKKKKKKKk....'],
    hatColor:'#2A2A4A', hatHl:'#3A3A6A',
  },
  hard_hat: {
    hatRows:['..KKKKKKKKKKKK..', '.kKKKKKKKKKKKKk.'],
    hatColor:'#FFCC00', hatHl:'#E6B800',
  },
  top_hat: {
    hatRows:['....KKKKKKKK....', '.kKKKKKKKKKKKKk.'],
    hatColor:'#111111', hatHl:'#333333',
  },
  // ── Face accessories ─────────────────────────────────────────────────
  glasses: {
    overlay:[
      {x:3,y:5,c:'#444444'},{x:6,y:5,c:'#444444'},
      {x:9,y:5,c:'#444444'},{x:12,y:5,c:'#444444'},
      {x:4,y:6,c:'#444444'},{x:5,y:6,c:'#444444'},
      {x:7,y:6,c:'#666666'},{x:8,y:6,c:'#666666'},
      {x:10,y:6,c:'#444444'},{x:11,y:6,c:'#444444'},
    ]
  },
  sunglasses: {
    overlay:[
      {x:3,y:5,c:'#1A1A2A'},{x:4,y:5,c:'#223355'},{x:5,y:5,c:'#223355'},
      {x:6,y:5,c:'#1A1A2A'},{x:7,y:5,c:'#222222'},{x:8,y:5,c:'#222222'},
      {x:9,y:5,c:'#1A1A2A'},{x:10,y:5,c:'#223355'},{x:11,y:5,c:'#223355'},
      {x:12,y:5,c:'#1A1A2A'},
    ]
  },
  surgical_mask: {
    overlay:[
      {x:3,y:8,c:'#E8E8E8'},{x:4,y:8,c:'#E8E8E8'},{x:5,y:8,c:'#E8E8E8'},
      {x:6,y:8,c:'#E8E8E8'},{x:7,y:8,c:'#E8E8E8'},{x:8,y:8,c:'#E8E8E8'},
      {x:9,y:8,c:'#E8E8E8'},{x:10,y:8,c:'#E8E8E8'},{x:11,y:8,c:'#E8E8E8'},{x:12,y:8,c:'#E8E8E8'},
      {x:3,y:9,c:'#D8D8D8'},{x:4,y:9,c:'#D8D8D8'},{x:5,y:9,c:'#D8D8D8'},
      {x:6,y:9,c:'#D8D8D8'},{x:7,y:9,c:'#D8D8D8'},{x:8,y:9,c:'#D8D8D8'},
      {x:9,y:9,c:'#D8D8D8'},{x:10,y:9,c:'#D8D8D8'},{x:11,y:9,c:'#D8D8D8'},{x:12,y:9,c:'#D8D8D8'},
      {x:3,y:10,c:'#E8E8E8'},{x:4,y:10,c:'#E8E8E8'},{x:5,y:10,c:'#E8E8E8'},
      {x:6,y:10,c:'#E8E8E8'},{x:7,y:10,c:'#E8E8E8'},{x:8,y:10,c:'#E8E8E8'},
      {x:9,y:10,c:'#E8E8E8'},{x:10,y:10,c:'#E8E8E8'},{x:11,y:10,c:'#E8E8E8'},{x:12,y:10,c:'#E8E8E8'},
    ]
  },
  // ── Clothing details ─────────────────────────────────────────────────
  tie: {
    overlay:[
      {x:7,y:12,c:'#AA1111'},{x:8,y:12,c:'#AA1111'},
      {x:7,y:13,c:'#CC1111'},{x:8,y:13,c:'#CC1111'},
      {x:7,y:14,c:'#CC1111'},{x:8,y:14,c:'#CC1111'},
      {x:8,y:15,c:'#AA0000'},
    ]
  },
  bow_tie: {
    overlay:[
      {x:5,y:12,c:'#550088'},{x:6,y:12,c:'#6600AA'},
      {x:7,y:12,c:'#7700AA'},{x:8,y:12,c:'#7700AA'},
      {x:9,y:12,c:'#6600AA'},{x:10,y:12,c:'#550088'},
    ]
  },
  medical: {
    overlay:[
      {x:7,y:13,c:'#CC2222'},{x:7,y:14,c:'#CC2222'},{x:7,y:15,c:'#CC2222'},
      {x:6,y:14,c:'#CC2222'},{x:8,y:14,c:'#CC2222'},
    ]
  },
  // ── Held items / corner icons ─────────────────────────────────────────
  sake_cup: {
    overlay:[
      {x:13,y:9, c:'#F0F0F0'},{x:14,y:9, c:'#F0F0F0'},
      {x:12,y:10,c:'#F0F0F0'},{x:13,y:10,c:'#E0E0E0'},{x:14,y:10,c:'#F0F0F0'},
      {x:13,y:11,c:'#F0F0F0'},{x:14,y:11,c:'#F0F0F0'},
    ]
  },
  fan: {
    overlay:[
      {x:14,y:7,c:'#FFCC44'},{x:15,y:7,c:'#FFCC44'},
      {x:13,y:8,c:'#FFCC44'},{x:14,y:8,c:'#FF8844'},{x:15,y:8,c:'#FFCC44'},
      {x:13,y:9,c:'#FFCC44'},{x:14,y:9,c:'#FFCC44'},{x:15,y:9,c:'#FF8844'},
      {x:13,y:10,c:'#884400'},{x:13,y:11,c:'#884400'},
    ]
  },
  hachimaki: {
    overlay:[
      {x:3,y:2,c:'#F5F5F5'},{x:4,y:2,c:'#F5F5F5'},{x:5,y:2,c:'#F5F5F5'},
      {x:6,y:2,c:'#F5F5F5'},{x:7,y:2,c:'#CC2222'},{x:8,y:2,c:'#CC2222'},
      {x:9,y:2,c:'#F5F5F5'},{x:10,y:2,c:'#F5F5F5'},{x:11,y:2,c:'#F5F5F5'},
      {x:12,y:2,c:'#F5F5F5'},
    ]
  },
  headband: {
    overlay:[
      {x:3,y:2,c:'#3355CC'},{x:4,y:2,c:'#3355CC'},{x:5,y:2,c:'#3355CC'},
      {x:6,y:2,c:'#3355CC'},{x:7,y:2,c:'#3355CC'},{x:8,y:2,c:'#3355CC'},
      {x:9,y:2,c:'#3355CC'},{x:10,y:2,c:'#3355CC'},{x:11,y:2,c:'#3355CC'},
      {x:12,y:2,c:'#3355CC'},
    ]
  },
  music_note: {
    overlay:[
      {x:14,y:0,c:'#CC8800'},{x:15,y:0,c:'#CC8800'},
      {x:15,y:1,c:'#CC8800'},
      {x:14,y:2,c:'#CC8800'},{x:15,y:2,c:'#CC8800'},
    ]
  },
  // ── New accessories for expanded scenarios ──
  apron: {
    overlay:[
      {x:5,y:13,c:'#F0F0F0'},{x:6,y:13,c:'#F0F0F0'},{x:7,y:13,c:'#F0F0F0'},
      {x:8,y:13,c:'#F0F0F0'},{x:9,y:13,c:'#F0F0F0'},{x:10,y:13,c:'#F0F0F0'},
      {x:5,y:14,c:'#E8E8E8'},{x:6,y:14,c:'#F0F0F0'},{x:7,y:14,c:'#F0F0F0'},
      {x:8,y:14,c:'#F0F0F0'},{x:9,y:14,c:'#F0F0F0'},{x:10,y:14,c:'#E8E8E8'},
      {x:6,y:15,c:'#E8E8E8'},{x:7,y:15,c:'#F0F0F0'},{x:8,y:15,c:'#F0F0F0'},{x:9,y:15,c:'#E8E8E8'},
    ]
  },
  straw_hat: {
    hatRows:['.KKKKKKKKKKKKKK.','KkKkKkKkKkKkKkKK'],
    hatColor:'#D4B06A', hatHl:'#C09850',
  },
  yukata: {
    overlay:[
      {x:6,y:13,c:'#3A5A8A'},{x:7,y:13,c:'#4A6A9A'},{x:8,y:13,c:'#4A6A9A'},{x:9,y:13,c:'#3A5A8A'},
      {x:6,y:14,c:'#3A5A8A'},{x:7,y:14,c:'#4A6A9A'},{x:8,y:14,c:'#4A6A9A'},{x:9,y:14,c:'#3A5A8A'},
      {x:7,y:12,c:'#C8A850'},{x:8,y:12,c:'#C8A850'},  // obi
    ]
  },
  hair_ribbon: {
    overlay:[
      {x:12,y:1,c:'#CC3355'},{x:13,y:1,c:'#CC3355'},
      {x:13,y:0,c:'#EE4466'},{x:14,y:0,c:'#CC3355'},
      {x:12,y:2,c:'#EE4466'},{x:13,y:2,c:'#CC3355'},
    ]
  },
  backpack: {
    overlay:[
      {x:1,y:12,c:'#2A6A2A'},{x:2,y:12,c:'#2A6A2A'},
      {x:1,y:13,c:'#358035'},{x:2,y:13,c:'#358035'},
      {x:1,y:14,c:'#358035'},{x:2,y:14,c:'#358035'},
      {x:1,y:15,c:'#2A6A2A'},{x:2,y:15,c:'#2A6A2A'},
    ]
  },
  headphones: {
    overlay:[
      {x:2,y:2,c:'#333333'},{x:3,y:2,c:'#333333'},
      {x:12,y:2,c:'#333333'},{x:13,y:2,c:'#333333'},
      {x:2,y:3,c:'#555555'},{x:3,y:3,c:'#555555'},
      {x:12,y:3,c:'#555555'},{x:13,y:3,c:'#555555'},
      {x:3,y:1,c:'#333333'},{x:4,y:0,c:'#333333'},{x:5,y:0,c:'#333333'},
      {x:6,y:0,c:'#333333'},{x:7,y:0,c:'#333333'},{x:8,y:0,c:'#333333'},
      {x:9,y:0,c:'#333333'},{x:10,y:0,c:'#333333'},{x:11,y:0,c:'#333333'},
      {x:12,y:1,c:'#333333'},
    ]
  },
  brush: {
    overlay:[
      {x:14,y:7,c:'#884400'},{x:14,y:8,c:'#884400'},
      {x:14,y:9,c:'#884400'},{x:14,y:10,c:'#884400'},
      {x:14,y:11,c:'#222222'},{x:14,y:12,c:'#222222'},
    ]
  },
  lantern: {
    overlay:[
      {x:14,y:6,c:'#CC2222'},{x:15,y:6,c:'#CC2222'},
      {x:13,y:7,c:'#CC2222'},{x:14,y:7,c:'#FF6644'},{x:15,y:7,c:'#CC2222'},
      {x:13,y:8,c:'#CC2222'},{x:14,y:8,c:'#FF6644'},{x:15,y:8,c:'#CC2222'},
      {x:14,y:9,c:'#CC2222'},{x:15,y:9,c:'#CC2222'},
      {x:14,y:10,c:'#888844'},
    ]
  },
  camera: {
    overlay:[
      {x:13,y:8,c:'#222222'},{x:14,y:8,c:'#222222'},{x:15,y:8,c:'#222222'},
      {x:13,y:9,c:'#222222'},{x:14,y:9,c:'#4488CC'},{x:15,y:9,c:'#222222'},
      {x:13,y:10,c:'#222222'},{x:14,y:10,c:'#222222'},{x:15,y:10,c:'#222222'},
    ]
  },
  candy: {
    overlay:[
      {x:14,y:8,c:'#FF66AA'},{x:15,y:8,c:'#FFFFFF'},
      {x:14,y:9,c:'#FFFFFF'},{x:15,y:9,c:'#FF66AA'},
      {x:14,y:10,c:'#884400'},
    ]
  },
};

// ── HD (64×64) parametric character system ──────────────────────────────
// Sierra / semi-realistic. A character = skin × hair colour × hairstyle ×
// eyes × outfit × features × body. Rect format: [x, y, width, height, color].
// `head` rects (hair/hat) are swapped by accessory hats; `body` holds the
// face + features + shirt; accessory `overlay` rects draw on top.
const SKIN = {
  fair:   {b:'#EFC79A', s:'#D6A575', h:'#F8DCB4'},
  light:  {b:'#F3D0A6', s:'#DBAE80', h:'#FCE6C4'},
  medium: {b:'#E0A870', s:'#BE854A', h:'#EEC496'},
  tan:    {b:'#C88A5A', s:'#A46A3C', h:'#DCA878'},
  deep:   {b:'#9E6842', s:'#7A4E30', h:'#BC885C'},
};
const HAIR = {
  black:      {b:'#20161C', h:'#3E2E36', s:'#100A0E'},
  darkbrown:  {b:'#33200F', h:'#54371C', s:'#1E1208'},
  brown:      {b:'#5E3E20', h:'#835733', s:'#3E2814'},
  auburn:     {b:'#6E2E1A', h:'#9A4526', s:'#4A1D0F'},
  blonde:     {b:'#C9A44E', h:'#EACB7C', s:'#997731'},
  grey:       {b:'#8E8E90', h:'#B8B8BA', s:'#69696B'},
  white:      {b:'#DCDCDE', h:'#F3F3F4', s:'#B1B1B3'},
  saltpepper: {b:'#6F6A66', h:'#948E88', s:'#4C4844'},
};
const OUTFIT = {
  navy:         {b:'#28374E', s:'#18233A'},
  blue:         {b:'#2E5CA2', s:'#1F3F72'},
  hoodie_green: {b:'#2F6E3A', s:'#1E4A26'},
  maroon:       {b:'#7E2246', s:'#561530'},
  purple:       {b:'#573A8A', s:'#3A265E'},
  cardigan_tan: {b:'#9A7B4A', s:'#6E5732'},
  kimono_teal:  {b:'#2A6E68', s:'#194A46'},
  work_orange:  {b:'#C06A24', s:'#8A4A16'},
  teal:         {b:'#1F7A72', s:'#155450'},
  tee_orange:   {b:'#E08030', s:'#B05E1E'},
};

// ── Face + features (geometry kept constant across everyone) ──────────────
function face(sk){
  return [
    [14,11,36,2, sk.s],
    [13,13,38,24, sk.b],                    // main face y13-36
    // full jaw, only the bottom corners rounded off
    [13,37,38,1, sk.b],
    [14,38,36,1, sk.b],
    [16,39,32,1, sk.b],
    [19,40,26,1, sk.b],                     // chin (kept wide)
    [20,14,14,3, sk.h],                     // forehead highlight
    [11,22,3,7, sk.s],[50,22,3,7, sk.s],    // ears
    [12,24,1,3, sk.b],[51,24,1,3, sk.b],
    // soft jaw shading — faint corner hints + a single subtle under-chin line
    [16,39,2,1, sk.s],[46,39,2,1, sk.s],
    [21,40,22,1, sk.s],                     // gentle under-chin
    // neck
    [28,41,8,3, sk.s],
    [29,41,6,2, sk.b],
  ];
}
function eyesStd(iris){
  return [
    [18,23,8,5,'#F3F3F0'],[38,23,8,5,'#F3F3F0'],
    [18,23,8,1,'#20161C'],[38,23,8,1,'#20161C'],
    [20,24,4,4, iris],[40,24,4,4, iris],
    [21,25,2,3,'#120A08'],[41,25,2,3,'#120A08'],
    [21,24,1,1,'#FFFFFF'],[41,24,1,1,'#FFFFFF'],
    [18,28,8,1, iris],[38,28,8,1, iris],
  ];
}
function eyesBig(iris){
  return [
    [18,22,8,6,'#F5F5F2'],[38,22,8,6,'#F5F5F2'],
    [18,22,8,1,'#20161C'],[38,22,8,1,'#20161C'],
    [20,23,5,5, iris],[39,23,5,5, iris],
    [21,24,3,3,'#120A08'],[40,24,3,3,'#120A08'],
    [21,23,1,1,'#FFFFFF'],[40,23,1,1,'#FFFFFF'],
    [22,26,1,1,'#FFFFFF'],[41,26,1,1,'#FFFFFF'],
  ];
}
function eyesNarrow(iris){
  return [
    [18,24,8,3,'#EDEDEA'],[38,24,8,3,'#EDEDEA'],
    [18,24,8,1,'#20161C'],[38,24,8,1,'#20161C'],
    [20,24,4,3, iris],[40,24,4,3, iris],
    [21,25,2,2,'#120A08'],[41,25,2,2,'#120A08'],
  ];
}
function eyesFem(iris){
  return [
    [18,23,8,5,'#F5F5F2'],[38,23,8,5,'#F5F5F2'],
    [17,22,10,1,'#20161C'],[37,22,10,1,'#20161C'],  // liner + wing
    [20,24,4,4, iris],[40,24,4,4, iris],
    [21,25,2,3,'#120A08'],[41,25,2,3,'#120A08'],
    [21,24,1,1,'#FFFFFF'],[41,24,1,1,'#FFFFFF'],
    [26,22,1,1,'#20161C'],[37,22,1,1,'#20161C'],     // outer lash
    [18,28,8,1, iris],[38,28,8,1, iris],
  ];
}
const EYESFN = { std:eyesStd, big:eyesBig, narrow:eyesNarrow, fem:eyesFem };

function brows(col, style){
  if (style === 'big') return [[19,20,7,1,col],[38,20,7,1,col]];
  if (style === 'narrow') return [[18,21,8,1,col],[38,21,8,1,col]];
  return [[18,20,8,1,col],[38,20,8,1,col]];
}
function nose(sk){
  return [[31,29,2,5, sk.s],[30,33,4,1, sk.s],[33,30,1,3, sk.s],[31,28,1,1, sk.h]];
}
function mouth(sk){
  return [[27,37,10,1,'#9A5850'],[28,38,8,1,'#B5695E'],[29,39,6,1, sk.s]];
}
function shirt(oc, sk, body){
  if (body === 'broad') return [
    [28,42,8,2, sk.b],[26,44,12,1, sk.s],
    [20,44,24,1, oc.b],
    [14,45,36,1, oc.b],
    [9,46,46,1, oc.b],
    [5,47,54,1, oc.b],
    [2,48,60,1, oc.b],
    [0,49,64,15, oc.b],
    [0,49,3,15, oc.s],[61,49,3,15, oc.s],
    [26,45,12,2, oc.s],
  ];
  if (body === 'small') return [
    [28,45,8,2, sk.b],[27,46,10,1, sk.s],
    [22,47,20,1, oc.b],
    [17,48,30,1, oc.b],
    [13,49,38,1, oc.b],
    [11,50,42,1, oc.b],
    [11,51,42,13, oc.b],
    [11,51,2,13, oc.s],[51,51,2,13, oc.s],
    [26,47,12,2, oc.s],
  ];
  return [
    [28,43,8,2, sk.b],[27,44,10,1, sk.s],
    [23,45,18,1, oc.b],
    [18,46,28,1, oc.b],
    [13,47,38,1, oc.b],
    [9,48,46,1, oc.b],
    [6,49,52,1, oc.b],
    [4,50,56,1, oc.b],
    [3,51,58,13, oc.b],
    [3,51,3,13, oc.s],[58,51,3,13, oc.s],
    [27,45,10,2, oc.s],
  ];
}

const FEATURE = {
  mustache: (hp)=>[[27,35,10,1, hp.b],[28,36,8,1, hp.s]],
  mustache_white: ()=>[[27,35,10,1, HAIR.white.b],[28,36,8,1, HAIR.white.s]],
  beard: (hp)=>[
    [14,33,4,11, hp.b],[46,33,4,11, hp.b],
    [16,40,32,4, hp.b],[18,44,28,3, hp.b],
    [15,37,3,4, hp.s],[46,37,3,4, hp.s],
    [27,35,10,1, hp.b],
  ],
  wrinkles: (hp, sk)=>[
    [17,16,10,1, sk.s],[30,16,13,1, sk.s],
    [16,31,4,1, sk.s],[44,31,4,1, sk.s],
    [14,34,2,4, sk.s],[48,34,2,4, sk.s],
  ],
  glasses: ()=>[
    [17,22,10,1,'#3A3A42'],[37,22,10,1,'#3A3A42'],
    [17,22,1,6,'#3A3A42'],[26,22,1,6,'#3A3A42'],
    [37,22,1,6,'#3A3A42'],[46,22,1,6,'#3A3A42'],
    [17,28,10,1,'#3A3A42'],[37,28,10,1,'#3A3A42'],
    [27,24,10,1,'#3A3A42'],
  ],
};

// ── Hair styles (silhouette drivers) — return head rects ───────────────────
const HAIRFN = {
  short: (hp)=>[
    [12,4,40,3, hp.b],[10,7,44,3, hp.b],[9,10,46,3, hp.b],
    [9,13,3,13, hp.b],[52,13,3,13, hp.b],
    [12,13,10,4, hp.b],[42,13,10,4, hp.b],
    [22,12,20,2, hp.b],
    [14,5,11,3, hp.h],[35,6,10,2, hp.h],
    [10,8,44,1, hp.s],
  ],
  sidepart: (hp)=>[
    [12,4,40,3, hp.b],[10,7,44,3, hp.b],[9,10,46,3, hp.b],
    [9,13,3,12, hp.b],[52,13,3,12, hp.b],
    [12,13,9,4, hp.b],[43,13,9,4, hp.b],
    [26,12,18,2, hp.b],
    [15,5,8,11, hp.h],
    [25,6,1,7, hp.s],
    [10,8,42,1, hp.s],
  ],
  messy: (hp)=>[
    [13,3,4,4, hp.b],[18,1,4,6, hp.b],[24,3,4,4, hp.b],[30,0,5,6, hp.b],
    [37,3,4,4, hp.b],[43,1,4,6, hp.b],[48,3,3,4, hp.b],
    [11,7,42,3, hp.b],[9,10,46,3, hp.b],
    [9,13,3,9, hp.b],[52,13,3,9, hp.b],
    [12,13,9,3, hp.b],[43,13,9,3, hp.b],[20,12,24,2, hp.b],
    [19,3,3,4, hp.h],[31,2,3,4, hp.h],[43,3,3,4, hp.h],
  ],
  buzz: (hp)=>[
    [13,7,38,2, hp.b],[11,9,42,3, hp.b],[10,12,44,2, hp.b],
    [10,14,3,7, hp.b],[51,14,3,7, hp.b],
    [14,13,8,2, hp.b],[42,13,8,2, hp.b],[20,12,24,1, hp.b],
    [16,9,5,1, hp.h],[30,8,6,1, hp.h],[40,9,5,1, hp.h],
    [18,11,1,1, hp.h],[26,10,1,1, hp.h],[36,11,1,1, hp.h],[44,10,1,1, hp.h],
  ],
  bald: (hp, sk)=>[
    [17,4,30,3, sk.b],[13,7,38,3, sk.b],[11,10,42,3, sk.b],
    [18,5,16,2, sk.h],[15,8,10,1, sk.h],
    [10,14,3,12, hp.b],[51,14,3,12, hp.b],
    [11,22,4,5, hp.b],[49,22,4,5, hp.b],
    [12,13,4,2, hp.b],[48,13,4,2, hp.b],
  ],
  bun: (hp)=>[
    [26,1,12,7, hp.b],[28,0,8,2, hp.h],[27,2,3,3, hp.h],
    [12,7,40,3, hp.b],[10,10,44,3, hp.b],
    [9,13,4,14, hp.b],[51,13,4,14, hp.b],
    [12,13,9,3, hp.b],[43,13,9,3, hp.b],[20,12,24,2, hp.b],
    [14,8,10,2, hp.h],
  ],
  twintails: (hp)=>[
    [12,5,40,3, hp.b],[10,8,44,3, hp.b],[9,11,46,3, hp.b],
    [9,14,3,7, hp.b],[52,14,3,7, hp.b],
    [12,13,9,3, hp.b],[43,13,9,3, hp.b],[22,12,20,2, hp.b],
    [3,18,6,20, hp.b],[2,22,3,12, hp.s],
    [55,18,6,20, hp.b],[59,22,3,12, hp.s],
    [7,17,5,2,'#D8425C'],[52,17,5,2,'#D8425C'],
    [14,5,9,3, hp.h],[34,6,9,2, hp.h],
  ],
  bob: (hp)=>[
    [12,4,40,3, hp.b],[9,7,46,3, hp.b],[8,10,48,4, hp.b],
    [8,14,5,25, hp.b],[51,14,5,25, hp.b],
    [12,13,10,3, hp.b],[42,13,10,3, hp.b],[22,12,20,2, hp.b],
    [14,5,11,3, hp.h],[34,6,10,2, hp.h],
    [8,36,5,3, hp.s],[51,36,5,3, hp.s],
  ],
  long: (hp)=>[
    [5,19,4,44, hp.b],[55,19,4,44, hp.b],
    [4,26,2,36, hp.s],[58,26,2,36, hp.s],
    [9,15,5,30, hp.b],[50,15,5,30, hp.b],
    [12,4,40,3, hp.b],[10,7,44,3, hp.b],[9,10,46,3, hp.b],
    [12,13,9,3, hp.b],[43,13,9,3, hp.b],[22,12,20,2, hp.b],
    [14,5,9,3, hp.h],[34,6,9,2, hp.h],
  ],
  bowl: (hp)=>[
    [12,5,40,3, hp.b],[10,8,44,3, hp.b],[9,11,46,4, hp.b],
    [10,14,44,2, hp.b],
    [9,15,4,9, hp.b],[51,15,4,9, hp.b],
    [14,6,13,3, hp.h],
    [10,13,44,1, hp.s],
  ],
};

// ── Assemble a character ───────────────────────────────────────────────────
function buildCharSpec(spec){
  const sk = SKIN[spec.skin];
  const hp = HAIR[spec.hair];
  const oc = OUTFIT[spec.outfit];
  const iris = spec.iris || '#3A2A1A';
  const head = HAIRFN[spec.style](hp, sk);
  const feats = [];
  (spec.feature ? spec.feature.split(',') : []).forEach(f => feats.push(...FEATURE[f](hp, sk)));
  const body = [
    ...face(sk),
    ...shirt(oc, sk, spec.body),
    ...EYESFN[spec.eyes || 'std'](iris),
    ...brows(hp.s, spec.eyes),
    ...nose(sk),
    ...mouth(sk),
    ...feats,
  ];
  const tb = { broad:{x:0,w:64}, small:{x:11,w:42} }[spec.body] || {x:3,w:58};
  return { head, body, sk, torso:{ x:tb.x, w:tb.w, ocb:oc.b, ocs:oc.s } };
}

const CHAR_SPRITES_HD = {
  exec_man:    buildCharSpec({skin:'fair',   hair:'grey',      style:'sidepart', iris:'#3A2A1A', outfit:'navy',         feature:'mustache'}),
  salaryman:   buildCharSpec({skin:'medium', hair:'black',     style:'short',    iris:'#2A1A12', outfit:'blue'}),
  student_boy: buildCharSpec({skin:'light',  hair:'darkbrown', style:'messy',    iris:'#3A2A1A', outfit:'hoodie_green'}),
  office_woman:buildCharSpec({skin:'fair',   hair:'black',     style:'long',     iris:'#3A2A1A', outfit:'maroon',       eyes:'fem'}),
  student_girl:buildCharSpec({skin:'light',  hair:'brown',     style:'twintails',iris:'#5A3A1A', outfit:'purple',       eyes:'big'}),
  elder_man:   buildCharSpec({skin:'tan',    hair:'white',     style:'bald',     iris:'#464040', outfit:'cardigan_tan', feature:'mustache_white,wrinkles,glasses', eyes:'narrow'}),
  elder_woman: buildCharSpec({skin:'fair',   hair:'grey',      style:'bun',      iris:'#464040', outfit:'kimono_teal',  feature:'wrinkles',                        eyes:'narrow'}),
  burly_man:   buildCharSpec({skin:'deep',   hair:'black',     style:'buzz',     iris:'#2A1A12', outfit:'work_orange',  feature:'beard',                           body:'broad'}),
  cool_woman:  buildCharSpec({skin:'tan',    hair:'blonde',    style:'bob',      iris:'#3A5A8A', outfit:'teal',         eyes:'fem'}),
  child:       buildCharSpec({skin:'light',  hair:'brown',     style:'bowl',     iris:'#5A3A1A', outfit:'tee_orange',   eyes:'big',  body:'small'}),
};

const CHAR_LABELS = {
  exec_man:'Executive', salaryman:'Salaryman', student_boy:'Student (m)', office_woman:'Office worker',
  student_girl:'Student (f)', elder_man:'Elderly man', elder_woman:'Elderly woman', burly_man:'Tradesman',
  cool_woman:'Stylist', child:'Child',
};

// ── Expression + blink overlays (skin-correct, geometry-aligned) ───────────
function _hdRects(list){
  return list.map(r=>`<rect x="${r[0]}" y="${r[1]}" width="${r[2]}" height="${r[3]}" fill="${r[4]}"/>`).join('');
}
function buildExpr(expr, sk){
  if (expr === 'talking') return [
    [28,36,8,4,'#5A2A2A'],[30,37,4,3,'#3A1414'],[29,40,6,1, sk.s],
  ];
  if (expr === 'happy') return [
    [16,22,11,6, sk.b],[37,22,11,6, sk.b],           // cover eyes w/ skin
    [18,25,3,1,'#20161C'],[21,24,3,1,'#20161C'],[24,25,3,1,'#20161C'],
    [38,25,3,1,'#20161C'],[41,24,3,1,'#20161C'],[44,25,3,1,'#20161C'],
    [25,37,14,1,'#9A4050'],[24,36,2,1,'#9A4050'],[38,36,2,1,'#9A4050'],
    [27,38,10,1,'#D87080'],
    [15,31,4,2,'rgba(224,120,120,0.38)'],[45,31,4,2,'rgba(224,120,120,0.38)'],
  ];
  if (expr === 'surprised') return [
    [18,17,8,1,'#20161C'],[38,17,8,1,'#20161C'],
    [21,24,2,2,'#120A08'],[41,24,2,2,'#120A08'],
    [29,36,6,6,'#3A1414'],[30,37,4,4,'#5A2020'],[31,41,2,1, sk.s],
  ];
  return [];
}
function blinkGroup(sk, seed){
  const lids = _hdRects([
    [16,22,11,6, sk.b],[37,22,11,6, sk.b],
    [16,27,11,1, sk.s],[37,27,11,1, sk.s],
  ]);
  const begin = (0.3 + (seed % 5) * 0.7).toFixed(2);
  return `<g opacity="0">${lids}<animate attributeName="opacity" values="0;0;1;0;0" keyTimes="0;0.90;0.94;0.97;1" dur="4.2s" begin="${begin}s" repeatCount="indefinite"/></g>`;
}
let _hdFxSeed = 0;
// Build the inner rects for a character + accessory + expression (no <svg>).
function buildCharInner(type, mod, expr){
  const c = CHAR_SPRITES_HD[type] || CHAR_SPRITES_HD.salaryman;
  const head = (mod && mod.head) || c.head;
  const overlay = (mod && mod.overlay) || [];
  return _hdRects([...head, ...c.body, ...overlay, ...buildExpr(expr, c.sk)]);
}

// HD accessories — match keys with ACCESSORY_KIT. `head` rects replace
// the character's `head` rects (used for hats); `overlay` rects draw on top.
const ACCESSORY_KIT_HD = {
  parrot: {
    overlay: [
      [50,30,8,2,'#22AA22'],
      [50,32,4,4,'#22AA22'],[54,32,4,4,'#FF6600'],
      [50,36,8,2,'#FFCC00'],
      [50,38,8,4,'#157715'],
      [56,30,2,2,'#1A0800'],
    ],
  },
  cat: {
    overlay: [
      [50,28,3,3,'#E08830'],[58,28,3,3,'#E08830'],
      [50,31,12,4,'#E08830'],
      [54,33,4,2,'#EEEECC'],
      [50,35,12,3,'#CC7720'],
      [48,38,12,4,'#CC7720'],
      [52,32,1,1,'#1A0800'],[58,32,1,1,'#1A0800'],
    ],
  },
  police_cap: {
    head: [
      [10,12,44,8,'#1A2A6A'],
      [12,8,40,4,'#1A2A6A'],
      [10,18,44,2,'#0A1A4A'],
      [8,20,48,3,'#0A1A4A'],
      [12,10,40,1,'#3A4A8A'],
      [26,12,12,4,'#C8A020'],
      [28,13,8,2,'#FFE060'],
    ],
  },
  tonsure: {
    head: [
      [14,6,36,4,'#EFC090'],
      [12,10,40,4,'#EFC090'],
      [14,8,8,2,'#D8A878'],[42,8,8,2,'#D8A878'],
      [10,14,3,18,'#8C8C8C'],[51,14,3,18,'#8C8C8C'],
    ],
  },
  fishing_hat: {
    head: [
      [10,4,44,8,'#8B7355'],
      [4,10,56,4,'#A68B60'],
      [4,14,56,2,'#6B5335'],
      [12,4,4,4,'#A68B60'],[28,4,4,4,'#A68B60'],[44,4,4,4,'#A68B60'],
    ],
  },
  taxi_cap: {
    head: [
      [14,6,36,12,'#1A1A1A'],
      [10,16,44,4,'#2A2A2A'],
      [16,8,32,2,'#3A3A3A'],
      [26,12,12,3,'#FFCC00'],
    ],
  },
  wide_hat: {
    head: [
      [14,4,36,10,'#7A8C40'],
      [2,12,60,4,'#9AAA55'],
      [2,16,60,2,'#5A6C30'],
      [16,6,32,2,'#9AAA55'],
    ],
  },
  baseball_cap: {
    head: [
      [12,8,40,12,'#CC2222'],
      [10,16,44,4,'#AA1111'],
      [4,18,52,4,'#AA1111'],
      [14,10,32,2,'#EE3333'],
      [28,12,8,4,'#FFFFFF'],
    ],
  },
  beanie: {
    head: [
      [12,2,40,18,'#446688'],
      [12,4,40,2,'#335577'],
      [12,8,40,2,'#335577'],
      [12,12,40,2,'#335577'],
      [12,16,40,2,'#335577'],
      [10,18,44,4,'#446688'],
      [28,0,8,4,'#335577'],
    ],
  },
  beret: {
    head: [
      [12,4,36,12,'#2A2A4A'],
      [44,2,8,8,'#3A3A6A'],
      [10,14,40,4,'#2A2A4A'],
      [16,8,24,3,'#3A3A6A'],
    ],
  },
  hard_hat: {
    head: [
      [12,8,40,12,'#FFCC00'],
      [10,18,44,4,'#E6B800'],
      [4,20,56,2,'#E6B800'],
      [14,6,32,4,'#FFCC00'],
      [30,8,4,12,'#CC9900'],
    ],
  },
  top_hat: {
    head: [
      [16,0,32,16,'#111111'],
      [10,16,44,2,'#111111'],
      [4,18,56,4,'#111111'],
      [4,22,56,2,'#000000'],
      [16,12,32,2,'#333333'],
    ],
  },
  glasses: {
    overlay: [
      [12,21,18,1,'#444444'],
      [12,28,18,1,'#444444'],
      [12,21,1,8,'#444444'],
      [29,21,1,8,'#444444'],
      [34,21,18,1,'#444444'],
      [34,28,18,1,'#444444'],
      [34,21,1,8,'#444444'],
      [51,21,1,8,'#444444'],
      [30,24,4,1,'#444444'],
    ],
  },
  sunglasses: {
    overlay: [
      [12,21,18,7,'#1A1A2A'],
      [13,22,16,2,'#223355'],
      [34,21,18,7,'#1A1A2A'],
      [35,22,16,2,'#223355'],
      [30,24,4,2,'#1A1A2A'],
      [13,26,4,1,'#446688'],
      [35,26,4,1,'#446688'],
    ],
  },
  surgical_mask: {
    overlay: [
      [12,32,40,12,'#E8E8E8'],
      [12,34,40,2,'#D8D8D8'],
      [12,38,40,2,'#D8D8D8'],
      [12,42,40,2,'#D8D8D8'],
      [10,33,2,10,'#C8C8C8'],[52,33,2,10,'#C8C8C8'],
      [10,33,2,2,'#888888'],[52,33,2,2,'#888888'],
    ],
  },
  tie: {
    overlay: [
      [29,46,6,3,'#AA1111'],
      [28,49,8,4,'#CC1111'],
      [27,53,10,9,'#CC1111'],
      [30,55,4,5,'#AA0000'],
      [29,49,1,11,'#EE3333'],
    ],
  },
  bow_tie: {
    overlay: [
      [20,46,8,8,'#550088'],
      [36,46,8,8,'#550088'],
      [22,48,4,4,'#7700AA'],
      [38,48,4,4,'#7700AA'],
      [28,48,8,4,'#6600AA'],
    ],
  },
  medical: {
    overlay: [
      [29,52,6,2,'#CC2222'],
      [31,50,2,6,'#CC2222'],
    ],
  },
  sake_cup: {
    overlay: [
      [50,32,10,2,'#F0F0F0'],
      [48,34,14,4,'#F0F0F0'],
      [50,38,10,2,'#E0E0E0'],
      [52,34,8,3,'#FFFFFF'],
      [50,40,10,1,'#888888'],
    ],
  },
  fan: {
    overlay: [
      [54,28,8,12,'#FFCC44'],
      [56,30,4,8,'#FF8844'],
      [50,40,4,8,'#884400'],
      [52,28,2,2,'#FFCC44'],
    ],
  },
  hachimaki: {
    overlay: [
      [10,8,44,4,'#F5F5F5'],
      [28,8,8,4,'#CC2222'],
      [10,8,44,1,'#CCCCCC'],
      [54,8,4,8,'#F5F5F5'],
    ],
  },
  headband: {
    overlay: [
      [10,8,44,4,'#3355CC'],
      [10,9,44,1,'#5577EE'],
      [54,9,4,6,'#3355CC'],
    ],
  },
  music_note: {
    overlay: [
      [54,2,8,8,'#CC8800'],
      [60,2,2,12,'#CC8800'],
      [54,12,4,2,'#CC8800'],
    ],
  },
  apron: {
    overlay: [
      [16,46,32,18,'#F0F0F0'],
      [16,46,32,2,'#D8D8D8'],
      [22,46,20,4,'#E8E8E8'],
      [18,52,4,2,'#D8D8D8'],[42,52,4,2,'#D8D8D8'],
      [30,54,4,4,'#E0E0E0'],
    ],
  },
  straw_hat: {
    head: [
      [4,8,56,8,'#D4B06A'],
      [0,14,64,4,'#C09850'],
      [0,18,64,2,'#A88030'],
      [4,8,56,1,'#E8C880'],
      [8,12,4,2,'#A88030'],[24,12,4,2,'#A88030'],[40,12,4,2,'#A88030'],[52,12,4,2,'#A88030'],
    ],
  },
  yukata: {
    overlay: [
      [4,46,56,18,'#3A5A8A'],
      [4,46,56,2,'#2A4A7A'],
      [22,46,20,5,'#2A4A7A'],
      [4,52,56,4,'#C8A850'],
      [8,52,2,4,'#8A6840'],[20,52,2,4,'#8A6840'],[42,52,2,4,'#8A6840'],[54,52,2,4,'#8A6840'],
      [10,58,4,2,'#4A6A9A'],[50,58,4,2,'#4A6A9A'],
    ],
  },
  hair_ribbon: {
    overlay: [
      [44,4,12,8,'#CC3355'],
      [42,6,2,4,'#CC3355'],[56,6,2,4,'#CC3355'],
      [46,2,4,4,'#EE4466'],
      [50,2,4,4,'#EE4466'],
      [48,4,4,4,'#FFFFFF'],
    ],
  },
  backpack: {
    overlay: [
      [0,46,8,18,'#2A6A2A'],
      [0,46,8,2,'#358035'],
      [2,48,4,12,'#358035'],
      [0,60,8,4,'#1A4A1A'],
    ],
  },
  headphones: {
    overlay: [
      [8,8,4,12,'#333333'],
      [52,8,4,12,'#333333'],
      [8,8,4,2,'#555555'],[52,8,4,2,'#555555'],
      [8,18,4,2,'#222222'],[52,18,4,2,'#222222'],
      [12,2,40,4,'#333333'],
      [12,4,40,2,'#555555'],
    ],
  },
  brush: {
    overlay: [
      [56,28,4,16,'#884400'],
      [56,44,4,8,'#222222'],
      [56,52,4,4,'#000000'],
      [57,28,2,16,'#A06600'],
    ],
  },
  lantern: {
    overlay: [
      [54,24,8,4,'#444444'],
      [50,28,12,16,'#CC2222'],
      [50,32,12,2,'#FF6644'],
      [50,38,12,2,'#FF6644'],
      [50,28,12,1,'#AA0000'],
      [50,43,12,1,'#AA0000'],
      [54,44,4,4,'#888844'],
      [55,46,2,2,'#FFCC44'],
    ],
  },
  camera: {
    overlay: [
      [50,32,12,8,'#222222'],
      [50,32,12,1,'#444444'],
      [54,34,4,4,'#4488CC'],
      [55,35,2,2,'#88BBEE'],
      [54,30,4,2,'#444444'],
      [60,33,2,1,'#FF0000'],
    ],
  },
  candy: {
    overlay: [
      [54,32,4,4,'#FF66AA'],
      [58,32,4,4,'#FFFFFF'],
      [54,36,4,4,'#FFFFFF'],
      [58,36,4,4,'#FF66AA'],
      [56,40,2,8,'#884400'],
    ],
  },
};

// Build the rect SVG markup for a character + accessory + expression at HD.
function buildHdRects(baseType, mod, expr) {
  return buildCharInner(baseType, mod, expr || 'neutral');
}

// Resolve the HD accessory mod for a scenario (incl. dynamic chef_hat).
function resolveHdMod(sc, baseType) {
  const acc = inferAccessory(sc);
  if (!acc) return null;
  if (acc === 'chef_hat') {
    return {
      head: [
        [12,0,40,16,'#F0F0F0'],
        [10,12,44,8,'#F0F0F0'],
        [10,18,44,2,'#D8D8D8'],
        [16,2,8,10,'#FFFFFF'],
        [28,4,8,8,'#FFFFFF'],
        [40,2,8,10,'#FFFFFF'],
        [16,12,32,2,'#D8D8D8'],
      ],
    };
  }
  return ACCESSORY_KIT_HD[acc] || null;
}

// ── Infer accessory from scenario text ───────────────────────────────────
// Reads sc.id + sc.en + sc.char, so works for any scenario including
// procedurally generated ones — no hardcoded IDs needed.
function inferAccessory(sc) {
  const t = `${sc.id||''} ${sc.en||''} ${sc.char||''}`.toLowerCase();
  // companions (cat before parrot so cat-café doesn't match pet-café → parrot)
  if (/cat.caf|neko.caf|kitten.*sit|kitty.*perch/.test(t))          return 'cat';
  if (/parrot|bird.*caf|pet.caf/.test(t))                           return 'parrot';
  // hats
  if (/police|officer|koban/.test(t))                               return 'police_cap';
  if (/chef|ramen|soba|cook|tofu|noodle|yakitori|izakaya.*chef/.test(t)) return 'chef_hat';
  if (/monk|temple|priest|zen|buddh/.test(t))                       return 'tonsure';
  if (/fish|pier|angl|fisherman/.test(t))                           return 'fishing_hat';
  if (/taxi|cab driver|chauffeur/.test(t))                          return 'taxi_cap';
  if (/magic|magician|illusionist|trick/.test(t))                   return 'top_hat';
  if (/hard.hat|construct|builder|work.site|renovation/.test(t))    return 'hard_hat';
  if (/artist|paint.*studio|art class|gallery|atelier/.test(t))     return 'beret';
  if (/winter|cold.*weather|snow|ski|knit hat/.test(t))             return 'beanie';
  if (/baseball|sport.*casual|ufo.catcher|crane.game|arcade/.test(t)) return 'baseball_cap';
  if (/garden|florist|flower.market|farm|outdoor.stall/.test(t))    return 'wide_hat';
  // face
  if (/surgical.mask|wear.*mask|cold.*sneez|hay fever/.test(t))     return 'surgical_mask';
  if (/sunglasses|fashion.*cool|trendy|influencer/.test(t))         return 'sunglasses';
  if (/book.?shop|second.hand book|librari|used book/.test(t))      return 'glasses';
  if (/professor|scholar|researcher|scientist/.test(t))             return 'glasses';
  // clothing
  if (/wedding|formal dinner|black tie|gala|ceremony/.test(t))      return 'bow_tie';
  if (/business|salaryman|office worker|company.*meeting|suit/.test(t)) return 'tie';
  if (/doctor|pharmacist|vet|clinic|hospital|nurse/.test(t))        return 'medical';
  // held / icons
  if (/izakaya|sake bar|pub|drinking party|beer garden/.test(t))    return 'sake_cup';
  if (/festival|matsuri|bon.odori|traditional dance|summer.event/.test(t)) return 'fan';
  if (/taiko|drum.*lesson|one stroke|one soul/.test(t))             return 'hachimaki';
  if (/karaoke|karaoke box|sing.*song/.test(t))                     return 'music_note';
  if (/gym|workout|fitness|dojo|martial art|kendo|judo/.test(t))    return 'headband';
  // New scenario accessories
  if (/wagashi|sweet.*shop|confection|dagashi|candy|駄菓子/.test(t))  return 'candy';
  if (/sake.*brew|toji|brewery|酒蔵/.test(t))                       return 'apron';
  if (/pottery|ceramic|陶芸|clay/.test(t))                          return 'apron';
  if (/calligraph|書道|brush.*stroke/.test(t))                      return 'brush';
  if (/kimono|着物|yukata|浴衣|ryokan|onsen.*town|温泉街/.test(t))   return 'yukata';
  if (/festival|matsuri|夏祭り|goldfish|bon.odori|tanabata|七夕|obon|盆/.test(t)) return 'lantern';
  if (/hik|mountain|trail|登山|climb/.test(t))                      return 'backpack';
  if (/manga.*caf|漫画|comic|concert|jazz|music|バンド/.test(t))     return 'headphones';
  if (/hair.*ribbon|school.*girl|dagashi.*owner|ribbon/.test(t))    return 'hair_ribbon';
  if (/farm|rice.*field|rural|田舎|countryside|straw/.test(t))      return 'straw_hat';
  if (/tourist|camera|photo|sightsee|travel/.test(t))               return 'camera';
  if (/elevator|office|nomikai|shinsotsu|新卒|copying|copier/.test(t)) return 'tie';
  if (/barber|床屋|hair.*cut|salon/.test(t))                        return 'glasses';
  if (/dentist|歯|dental|hygienist/.test(t))                        return 'surgical_mask';
  if (/escape.*room|脱出|batting|バッティング/.test(t))               return 'headband';
  if (/flea.*market|蚤の市|market|商店街|shotengai/.test(t))         return 'straw_hat';
  if (/laundry|コインランドリー|post.*office|郵便/.test(t))           return 'glasses';
  if (/ferry|boat|フェリー|ship|sailor/.test(t))                    return 'fishing_hat';
  if (/surf|サーフ|beach|ビーチ/.test(t))                           return 'sunglasses';
  return null;
}

// ── Scene backgrounds (layered rects in 80×50 viewBox) ──────────────────
// Each rect: [x, y, width, height, fill]
// charX/charY = where to place the 2×-scaled character sprite in the scene
const SCENE_BACKGROUNDS = {
  bathhouse: {
    charX: 24, charY: 12,
    r: [
      [0,0,80,50,'#1a1008'],
      [0,0,80,10,'#3a2814'],
      [0,2,80,1,'#4a3824'],[0,5,80,1,'#4a3824'],[0,8,80,1,'#4a3824'],
      [0,9,80,2,'#5a4830'],
      [18,0,3,10,'#5a4830'],[58,0,3,10,'#5a4830'],
      [38,2,4,5,'#aa6620'],[39,3,2,2,'#ddaa40'],
      [0,11,80,14,'#5a7a88'],
      [0,14,80,1,'#4a6a78'],[0,18,80,1,'#4a6a78'],[0,22,80,1,'#4a6a78'],
      [10,11,1,14,'#4a6a78'],[20,11,1,14,'#4a6a78'],[30,11,1,14,'#4a6a78'],
      [40,11,1,14,'#4a6a78'],[50,11,1,14,'#4a6a78'],[60,11,1,14,'#4a6a78'],
      [70,11,1,14,'#4a6a78'],
      [0,25,80,25,'#2a5a78'],
      [0,25,80,2,'#3a6a88'],
      [5,26,15,1,'#4a7a98'],[35,25,10,1,'#4a7a98'],[58,26,16,1,'#4a7a98'],
      [0,38,80,12,'#1a4a68'],
      [14,17,4,3,'rgba(180,200,220,0.12)'],[48,15,5,4,'rgba(180,200,220,0.12)'],
      [28,19,3,2,'rgba(180,200,220,0.08)'],
      [6,20,6,5,'#5a4020'],[6,20,6,1,'#7a6040'],
      [70,16,5,7,'#e0d8c0'],[70,16,5,1,'#f0e8d0'],
    ]
  },
  restaurant: {
    charX: 26, charY: 10,
    r: [
      [0,0,80,50,'#1a1008'],
      [0,0,80,8,'#2a1a0a'],
      [12,2,4,5,'#cc4420'],[13,3,2,2,'#ff8844'],
      [35,1,4,5,'#cc4420'],[36,2,2,2,'#ff8844'],
      [60,2,4,5,'#cc4420'],[61,3,2,2,'#ff8844'],
      [0,8,80,16,'#3a2a1a'],
      [2,9,76,1,'#5a4830'],
      [5,10,3,4,'#446688'],[10,10,2,4,'#88aa44'],[14,10,3,4,'#884422'],
      [20,10,2,4,'#446688'],[25,10,3,4,'#aa6622'],[30,10,2,4,'#446688'],
      [2,14,76,1,'#5a4830'],
      [5,15,3,3,'#664422'],[10,15,2,3,'#88aa44'],[14,15,3,3,'#446688'],
      [20,15,2,3,'#aa4422'],[25,15,3,3,'#664422'],
      [55,9,20,8,'#f0e0c0'],[56,10,18,6,'#e8d8b0'],
      [0,24,80,4,'#5a4020'],[0,24,80,1,'#7a6040'],
      [0,28,80,6,'#4a3018'],[0,28,80,1,'#5a4020'],
      [0,34,80,16,'#2a1a0a'],
      [0,40,80,1,'#1a0a00'],[0,45,80,1,'#1a0a00'],
      [15,34,5,3,'#5a4830'],[17,37,1,5,'#4a3820'],
      [40,34,5,3,'#5a4830'],[42,37,1,5,'#4a3820'],
      [65,34,5,3,'#5a4830'],[67,37,1,5,'#4a3820'],
      [30,10,6,5,'rgba(200,180,160,0.1)'],[45,8,4,6,'rgba(200,180,160,0.08)'],
    ]
  },
  park: {
    charX: 26, charY: 16,
    r: [
      [0,0,80,22,'#4a88cc'],
      [0,0,80,4,'#3a78bb'],[0,18,80,4,'#5a98dd'],
      [8,3,12,3,'#d0e0f0'],[10,2,8,2,'#e0eeff'],
      [55,5,10,3,'#d0e0f0'],[57,4,6,2,'#e0eeff'],
      [2,8,16,14,'#dd88aa'],[4,6,12,4,'#ee99bb'],
      [6,10,8,4,'#cc7799'],[3,12,14,6,'#dd88aa'],
      [8,20,4,12,'#5a3a20'],[9,20,2,12,'#6a4a30'],
      [60,6,18,14,'#dd88aa'],[62,4,14,4,'#ee99bb'],
      [64,8,10,4,'#cc7799'],[61,10,16,6,'#dd88aa'],
      [68,18,4,14,'#5a3a20'],[69,18,2,14,'#6a4a30'],
      [25,8,2,1,'#ffaacc'],[42,12,1,1,'#ffaacc'],[35,5,1,1,'#ffaacc'],
      [50,10,2,1,'#ffaacc'],[18,14,1,1,'#ffaacc'],
      [0,22,80,28,'#4a8838'],
      [0,22,80,3,'#5a9848'],
      [20,24,40,26,'#c8b898'],
      [22,24,36,2,'#d8c8a8'],
      [20,24,2,26,'#a89878'],[58,24,2,26,'#a89878'],
      [62,26,12,2,'#6a4a30'],[63,28,2,6,'#5a3a20'],[72,28,2,6,'#5a3a20'],
      [62,26,12,1,'#7a5a40'],
      [24,28,14,8,'#3366aa'],[24,28,14,1,'#4477bb'],
    ]
  },
  shop: {
    charX: 26, charY: 16,
    r: [
      [0,0,80,50,'#2a2018'],
      [0,0,80,6,'#3a2a18'],
      [15,1,50,2,'#e8e8dd'],[16,2,48,1,'#f8f8f0'],
      [0,6,80,20,'#d8c8a8'],
      [0,7,30,2,'#6a5030'],[0,12,30,2,'#6a5030'],[0,17,30,2,'#6a5030'],
      [2,9,4,3,'#cc4444'],[7,9,3,3,'#4488aa'],[12,9,4,3,'#88aa44'],
      [18,9,3,3,'#ddaa44'],[22,9,4,3,'#aa4488'],
      [2,14,3,3,'#4488aa'],[7,14,4,3,'#cc8844'],[13,14,3,3,'#44aa88'],
      [18,14,4,3,'#aa4444'],[23,14,3,3,'#8844aa'],
      [50,7,30,2,'#6a5030'],[50,12,30,2,'#6a5030'],[50,17,30,2,'#6a5030'],
      [52,9,4,3,'#ddaa44'],[58,9,3,3,'#cc4444'],[63,9,4,3,'#4488aa'],
      [52,14,3,3,'#88aa44'],[57,14,4,3,'#aa4488'],[63,14,3,3,'#cc8844'],
      [32,7,16,12,'#88bbdd'],
      [32,7,16,1,'#6a5030'],[32,18,16,1,'#6a5030'],
      [32,7,1,12,'#6a5030'],[47,7,1,12,'#6a5030'],[39,7,1,12,'#6a5030'],
      [0,26,80,4,'#7a5a38'],[0,26,80,1,'#8a6a48'],
      [60,22,8,4,'#3a3a3a'],[60,22,8,1,'#5a5a5a'],
      [0,30,80,20,'#8a7860'],
      [0,35,80,1,'#7a6850'],[0,42,80,1,'#7a6850'],
    ]
  },
  cafe: {
    charX: 28, charY: 16,
    r: [
      [0,0,80,50,'#2a1a10'],
      [0,0,80,6,'#3a2a18'],
      [38,1,4,4,'#ffcc66'],[39,1,2,1,'#ffdd88'],
      [36,5,8,2,'rgba(255,204,102,0.15)'],
      [0,6,80,22,'#6a5038'],
      [0,8,80,1,'#7a6048'],[0,14,80,1,'#7a6048'],[0,20,80,1,'#7a6048'],
      [4,8,28,14,'#6088aa'],
      [4,8,28,1,'#4a3828'],[4,21,28,1,'#4a3828'],
      [4,8,1,14,'#4a3828'],[31,8,1,14,'#4a3828'],[17,8,1,14,'#4a3828'],
      [5,8,4,14,'#cc8844'],[28,8,4,14,'#cc8844'],
      [9,9,8,5,'#88bbdd'],[9,14,8,7,'#8a7a6a'],
      [18,9,9,5,'#88bbdd'],[18,14,9,7,'#9a8a7a'],
      [55,8,20,10,'#5a4028'],
      [57,9,4,3,'#cc8844'],[63,9,3,3,'#88aa44'],[68,9,4,3,'#4488aa'],
      [45,9,6,6,'#4a3020'],[46,10,4,4,'#88aa88'],
      [20,28,30,3,'#5a4028'],
      [22,31,2,8,'#4a3018'],[46,31,2,8,'#4a3018'],
      [28,26,3,2,'#e8e0d0'],[38,26,3,2,'#e8e0d0'],
      [29,25,1,1,'#8a6a4a'],[39,25,1,1,'#8a6a4a'],
      [0,28,80,22,'#3a2a18'],
      [0,34,80,1,'#2a1a08'],[0,42,80,1,'#2a1a08'],
      [72,18,5,10,'#4a8838'],[73,16,3,4,'#5a9848'],[74,28,1,5,'#5a3a20'],
    ]
  },
  night: {
    charX: 26, charY: 14,
    r: [
      [0,0,80,20,'#0a0a2a'],
      [0,16,80,4,'#1a1a3a'],
      [5,2,1,1,'#f8f8ff'],[18,4,1,1,'#f8f8ff'],[62,3,1,1,'#f8f8ff'],
      [45,1,1,1,'#f8f8ff'],[72,5,1,1,'#f8f8ff'],[30,2,1,1,'#d8d8ff'],
      [70,2,4,4,'#e8e8cc'],[71,1,2,1,'#f0f0dd'],
      [0,8,18,12,'#1a1a28'],[0,6,14,2,'#1a1a28'],
      [62,6,18,14,'#1a1a28'],[66,4,10,2,'#1a1a28'],
      [3,9,3,2,'#aa8844'],[8,9,3,2,'#8888aa'],[3,13,3,2,'#aa8844'],
      [65,8,3,2,'#aa8844'],[70,8,3,2,'#8888aa'],[75,10,3,2,'#aa8844'],
      [20,8,12,4,'#ff4466'],[21,9,10,2,'#ff6688'],
      [45,10,14,3,'#44aaff'],[46,11,12,1,'#66ccff'],
      [35,7,6,3,'#44ff88'],[36,8,4,1,'#66ffaa'],
      [0,20,80,30,'#1a1a1a'],
      [0,20,80,2,'#2a2a2a'],
      [22,28,10,2,'rgba(255,68,102,0.12)'],
      [47,30,12,2,'rgba(68,170,255,0.12)'],
      [36,32,5,1,'rgba(68,255,136,0.08)'],
      [25,34,8,1,'#3a3a3a'],[45,34,8,1,'#3a3a3a'],
      [4,20,6,10,'#2a4a6a'],
      [5,21,4,4,'#88aacc'],[5,26,4,3,'#aa6644'],
      [5,21,4,1,'#aaccee'],
      [20,14,30,6,'#e8e0d0'],
      [21,15,28,4,'#aaccee'],
      [20,14,30,1,'#44aa66'],
      [0,6,80,1,'#2a2a3a'],
    ]
  },
  temple: {
    charX: 26, charY: 14,
    r: [
      [0,0,80,16,'#6a9ab8'],
      [0,0,80,4,'#5a8aa8'],[0,12,80,4,'#7aaac8'],
      [0,4,20,12,'#2a6a2a'],[60,2,20,14,'#2a6a2a'],
      [2,6,16,8,'#3a7a3a'],[64,4,14,10,'#3a7a3a'],
      [15,6,50,3,'#4a3a2a'],
      [12,9,56,2,'#5a4a38'],
      [10,11,60,1,'#6a5a48'],
      [14,6,1,3,'#6a5a48'],[64,6,1,3,'#6a5a48'],
      [16,7,48,1,'#6a5a48'],
      [14,12,52,14,'#d8c8a0'],
      [20,14,14,10,'#c0b890'],[20,14,14,1,'#6a5a48'],
      [26,14,1,10,'#a09870'],
      [40,14,14,10,'#c0b890'],[40,14,14,1,'#6a5a48'],
      [46,14,1,10,'#a09870'],
      [19,12,1,14,'#5a4a38'],[34,12,1,14,'#5a4a38'],
      [39,12,1,14,'#5a4a38'],[55,12,1,14,'#5a4a38'],
      [10,26,60,4,'#7a6a50'],[10,26,60,1,'#8a7a60'],
      [30,30,20,20,'#a0a098'],
      [32,31,4,3,'#909088'],[40,32,5,3,'#909088'],[35,36,4,3,'#909088'],
      [42,38,4,3,'#909088'],[33,40,5,3,'#909088'],
      [0,16,14,34,'#c8c0b0'],[66,16,14,34,'#c8c0b0'],
      [2,20,10,1,'#b8b0a0'],[2,24,10,1,'#b8b0a0'],[2,28,10,1,'#b8b0a0'],
      [68,22,10,1,'#b8b0a0'],[68,26,10,1,'#b8b0a0'],
      [5,26,4,3,'#8a8a80'],[71,24,3,3,'#8a8a80'],
      [14,30,52,20,'#6a8a48'],
    ]
  },
  street: {
    charX: 26, charY: 16,
    r: [
      [0,0,80,18,'#5a98cc'],
      [0,0,80,5,'#4a88bb'],[0,14,80,4,'#6aa8dd'],
      [15,3,14,3,'#d8e8f8'],[17,2,10,2,'#e8f0ff'],
      [55,5,12,3,'#d8e8f8'],[57,4,8,2,'#e8f0ff'],
      [0,6,22,12,'#c8b898'],[0,4,18,4,'#b8a888'],
      [3,7,4,3,'#6088aa'],[10,7,4,3,'#6088aa'],
      [3,12,4,3,'#6088aa'],[10,12,4,3,'#6088aa'],
      [5,15,8,3,'#cc4444'],[6,16,6,1,'#e8d8c0'],
      [58,4,22,14,'#d8c8a8'],[62,2,14,4,'#c8b898'],
      [62,6,4,3,'#6088aa'],[70,6,4,3,'#6088aa'],
      [62,12,4,3,'#6088aa'],[70,12,4,3,'#6088aa'],
      [64,15,10,3,'#4466aa'],[65,16,8,1,'#e8d8c0'],
      [22,14,36,4,'#cc6644'],[22,14,36,1,'#dd7755'],
      [22,8,36,6,'#e8d8c0'],
      [26,9,12,4,'#88bbdd'],[42,9,12,4,'#88bbdd'],
      [0,18,80,32,'#a09888'],
      [0,18,80,2,'#b0a898'],
      [0,20,80,2,'#c0b8a0'],
      [0,30,80,1,'#908878'],[0,38,80,1,'#908878'],
      [0,3,80,1,'#4a4a4a'],[38,0,1,4,'#5a5a5a'],
      [8,22,5,4,'#4a4a4a'],[9,22,1,2,'#888888'],[12,22,1,2,'#888888'],
      [56,20,3,4,'#4a8838'],[57,24,1,2,'#6a5a4a'],
    ]
  },
  taxi: {
    charX: 26, charY: 12,
    r: [
      [0,0,80,50,'#444444'],
      [0,0,80,8,'#888888'],
      [0,7,80,2,'#666666'],
      [0,9,80,18,'#4a78aa'],
      [2,10,14,8,'#7a8a9a'],[18,12,10,6,'#6a7a8a'],[30,9,12,9,'#8a9aaa'],
      [44,11,8,7,'#7a8a9a'],[54,10,12,8,'#6a7a8a'],[68,12,10,6,'#8a9aaa'],
      [38,9,4,18,'#555555'],
      [0,9,80,1,'#555555'],[0,26,80,1,'#555555'],
      [5,12,2,2,'#ccaa66'],[10,13,2,2,'#ccaa66'],
      [22,13,2,2,'#ccaa66'],[35,11,2,2,'#ccaa66'],
      [48,12,2,2,'#ccaa66'],[58,13,2,2,'#ccaa66'],
      [72,13,2,2,'#ccaa66'],
      [0,27,80,6,'#3a3a3a'],[0,27,80,1,'#4a4a4a'],
      [55,28,12,4,'#1a1a1a'],[56,29,10,2,'#44aa44'],
      [0,33,80,17,'#6a5a4a'],[0,33,80,2,'#7a6a5a'],
      [0,38,80,1,'#5a4a3a'],[0,43,80,1,'#5a4a3a'],
      [5,28,14,5,'#7a6a5a'],[6,27,12,2,'#8a7a6a'],
      [75,28,3,2,'#888888'],
    ]
  },
  dojo: {
    charX: 26, charY: 14,
    r: [
      [0,0,80,50,'#2a1a10'],
      [0,0,80,6,'#3a2a18'],
      [0,5,80,2,'#5a4830'],
      [15,0,3,6,'#5a4830'],[40,0,3,6,'#5a4830'],[65,0,3,6,'#5a4830'],
      [0,7,80,20,'#d8d0c0'],
      [30,8,20,2,'#5a4830'],[32,10,16,3,'#d0c8b8'],
      [38,10,4,3,'#cc4444'],
      [8,9,8,12,'#f0e8d8'],[9,10,6,10,'#e8e0d0'],
      [64,9,8,12,'#f0e8d8'],[65,10,6,10,'#e8e0d0'],
      [11,11,2,1,'#2a2a2a'],[11,13,2,1,'#2a2a2a'],[11,15,2,1,'#2a2a2a'],
      [67,11,2,1,'#2a2a2a'],[67,13,2,1,'#2a2a2a'],[67,15,2,1,'#2a2a2a'],
      [72,14,6,12,'#5a4830'],
      [73,15,1,10,'#888888'],[76,15,1,10,'#888888'],[74,16,1,8,'#aa8844'],
      [0,27,80,23,'#8a7a58'],[0,27,80,1,'#9a8a68'],
      [0,32,80,1,'#7a6a48'],[0,38,80,1,'#7a6a48'],[0,44,80,1,'#7a6a48'],
      [20,28,40,1,'#a09a78'],
      [15,30,50,18,'#9a8a68'],[15,30,50,1,'#a09a78'],
    ]
  },
  festival: {
    charX: 24, charY: 16,
    r: [
      [0,0,80,50,'#0a0820'],  // night sky
      [2,2,2,1,'#FFFFCC'],[18,1,1,1,'#FFFFCC'],[35,3,1,1,'#FFFFCC'],[55,1,2,1,'#FFFFCC'],[70,2,1,1,'#FFFFCC'],
      // lantern strings
      [5,6,3,4,'#CC2222'],[6,7,1,2,'#FF6644'],
      [18,5,3,4,'#CC2222'],[19,6,1,2,'#FF6644'],
      [33,6,3,4,'#CC2222'],[34,7,1,2,'#FF6644'],
      [48,5,3,4,'#CC2222'],[49,6,1,2,'#FF6644'],
      [63,6,3,4,'#CC2222'],[64,7,1,2,'#FF6644'],
      [5,5,60,1,'#444444'],  // string
      // stall frame left
      [0,12,18,3,'#6A4020'],[0,15,18,35,'#3A2010'],
      [2,16,14,2,'#5A3820'],[2,19,14,1,'#5A3820'],
      [3,17,3,1,'#FFCC44'],[7,17,3,1,'#88CC44'],[11,17,3,1,'#FF8844'],
      // stall frame right
      [58,12,22,3,'#6A4020'],[58,15,22,35,'#3A2010'],
      [60,16,18,2,'#5A3820'],[60,19,18,1,'#5A3820'],
      [61,17,3,1,'#FF8844'],[65,17,3,1,'#4488FF'],[69,17,3,1,'#FFCC44'],
      // ground
      [0,45,80,5,'#3A2A1A'],[0,45,80,1,'#4A3A2A'],
      // crowd silhouettes
      [3,40,4,5,'#1A1020'],[10,41,3,4,'#1A1020'],[50,40,4,5,'#1A1020'],[60,41,3,4,'#1A1020'],
      [70,40,5,5,'#1A1020'],
    ]
  },
  office: {
    charX: 24, charY: 14,
    r: [
      [0,0,80,50,'#E8E4DC'],  // beige walls
      [0,0,80,4,'#D0CCC4'],   // ceiling
      // fluorescent lights
      [10,2,20,1,'#F8F8F0'],[50,2,20,1,'#F8F8F0'],
      // window
      [30,5,20,14,'#88AACC'],[30,5,20,1,'#666666'],[30,18,20,1,'#666666'],
      [30,5,1,14,'#666666'],[49,5,1,14,'#666666'],[39,5,1,14,'#666666'],
      // desks
      [2,30,25,3,'#8A7A60'],[2,30,25,1,'#9A8A70'],
      [53,30,25,3,'#8A7A60'],[53,30,25,1,'#9A8A70'],
      // monitors on desks
      [8,26,5,4,'#222222'],[9,27,3,2,'#4488AA'],
      [60,26,5,4,'#222222'],[61,27,3,2,'#4488AA'],
      // chairs
      [10,33,4,6,'#333333'],[62,33,4,6,'#333333'],
      // floor
      [0,40,80,10,'#9A9080'],[0,40,80,1,'#AAA090'],
      [0,45,80,1,'#8A8070'],
      // potted plant
      [74,24,4,6,'#228833'],[75,30,2,3,'#8A6A40'],
    ]
  },
  train: {
    charX: 24, charY: 12,
    r: [
      [0,0,80,50,'#D8D0C8'],  // interior ceiling
      // overhead rack
      [0,4,80,2,'#888888'],[0,4,80,1,'#999999'],
      // window
      [8,8,26,14,'#6688AA'],[38,8,26,14,'#6688AA'],
      [8,8,26,1,'#555555'],[8,21,26,1,'#555555'],
      [38,8,26,1,'#555555'],[38,21,26,1,'#555555'],
      // scenery through windows
      [12,12,8,4,'#558844'],[18,10,6,6,'#448833'],
      [42,11,10,5,'#558844'],[50,13,8,3,'#448833'],
      // seats
      [0,26,16,8,'#2A5A8A'],[0,26,16,1,'#3A6A9A'],
      [64,26,16,8,'#2A5A8A'],[64,26,16,1,'#3A6A9A'],
      // floor
      [0,38,80,12,'#8A8078'],[0,38,80,1,'#9A9088'],
      [0,44,80,1,'#7A7068'],
      // handles
      [20,0,2,8,'#AAAAAA'],[40,0,2,8,'#AAAAAA'],[60,0,2,8,'#AAAAAA'],
      [19,7,4,2,'#CCCCCC'],[39,7,4,2,'#CCCCCC'],[59,7,4,2,'#CCCCCC'],
    ]
  },
  mountain: {
    charX: 24, charY: 18,
    r: [
      [0,0,80,50,'#88AACC'],  // sky
      // distant mountains
      [0,10,20,15,'#6A8A6A'],[15,8,25,17,'#5A7A5A'],[35,12,20,13,'#7A9A7A'],
      [50,9,30,16,'#5A7A5A'],
      // snow caps
      [22,8,6,3,'#E8E8E8'],[58,9,8,3,'#E8E8E8'],
      // treeline
      [0,22,80,4,'#3A6A3A'],
      [5,20,4,4,'#2A5A2A'],[15,19,5,5,'#2A5A2A'],[28,20,4,4,'#3A6A3A'],
      [45,19,5,5,'#2A5A2A'],[60,20,4,4,'#2A5A2A'],[72,19,5,5,'#3A6A3A'],
      // trail / ground
      [0,26,80,24,'#8A7A5A'],
      [0,26,80,2,'#9A8A6A'],
      [25,28,30,1,'#AA9A7A'],  // trail
      [20,32,40,1,'#AA9A7A'],
      [15,36,50,1,'#AA9A7A'],
      // rocks
      [5,30,4,3,'#7A7A6A'],[65,28,5,4,'#6A6A5A'],[45,34,3,2,'#7A7A6A'],
      // small flowers
      [10,27,1,1,'#FFCC44'],[35,29,1,1,'#FF88AA'],[55,27,1,1,'#FFCC44'],[70,30,1,1,'#FF88AA'],
    ]
  },
  waterfront: {
    charX: 22, charY: 14,
    r: [
      [0,0,80,50,'#CC8844'],  // sunset sky
      [0,0,80,8,'#DD9955'],
      [0,8,80,4,'#CC7733'],
      // sun
      [60,2,8,8,'#FFCC44'],[61,3,6,6,'#FFDD66'],
      // water
      [0,22,80,28,'#2A5A8A'],
      [0,22,80,2,'#3A6A9A'],
      [5,26,12,1,'#4A7AAA'],[30,28,15,1,'#4A7AAA'],[55,25,18,1,'#4A7AAA'],
      [10,32,10,1,'#1A4A7A'],[40,34,12,1,'#1A4A7A'],[60,30,14,1,'#1A4A7A'],
      // pier/dock
      [0,20,55,3,'#6A5030'],[0,20,55,1,'#7A6040'],
      // pier posts
      [8,22,2,8,'#5A4020'],[25,22,2,8,'#5A4020'],[42,22,2,8,'#5A4020'],
      // distant boats
      [62,18,6,2,'#EEEEEE'],[64,16,2,2,'#AA3333'],
      // railing
      [0,18,50,1,'#5A4020'],[5,15,1,4,'#5A4020'],[15,15,1,4,'#5A4020'],
      [25,15,1,4,'#5A4020'],[35,15,1,4,'#5A4020'],[45,15,1,4,'#5A4020'],
    ]
  },
};

function inferBackground(sc) {
  const t = `${sc.id||''} ${sc.en||''} ${sc.ctx||''}`.toLowerCase();
  if (/bath|sento|onsen|hot.spring|soaking/.test(t)) return 'bathhouse';
  if (/ramen|soba|curry|tofu|noodle|stall|counter|bento|ekiben|yatai/.test(t)) return 'restaurant';
  if (/festival|matsuri|goldfish|firework|hanabi|tanabata|setsubun|obon|bon.odori|lantern/.test(t)) return 'festival';
  if (/mountain|hik|trail|登山|climb|summit/.test(t)) return 'mountain';
  if (/ferry|pier|fish|waterfront|harbour|harbor|dock|boat|island|cat.*island/.test(t)) return 'waterfront';
  if (/shinkansen|train|railway|ferry|bus.*countryside|bus.*rural/.test(t)) return 'train';
  if (/office|elevator|nomikai|shinsotsu|copier|copying|salaryman|cowork/.test(t)) return 'office';
  if (/park|cherry|hanami|blossom|shogi|bench/.test(t)) return 'park';
  if (/book|pharmacy|recycle|souvenir|apprais|shop(?!.*coff)|barber|dentist|post.office|flea.*market/.test(t)) return 'shop';
  if (/caf[eé]|coffee|kissaten|machiya|tea.?house|cream.soda|onsen.*town/.test(t)) return 'cafe';
  if (/night|3am|konbini|arcade|karaoke|crane|ufo|neon|jazz|pachinko|batting|escape.room|laundro|midnight/.test(t)) return 'night';
  if (/temple|monk|rakugo|taiko|drum|shrine|hatsumode|calligraph|書道|pottery|陶芸/.test(t)) return 'temple';
  if (/taxi|cab.driv|chauffeur|ride|uber|rideshare/.test(t)) return 'taxi';
  if (/gym|workout|fitness|dojo|martial|kendo|judo|changing|surf/.test(t)) return 'dojo';
  if (/izakaya|bar|pub|gokon|drink|beer|sake.*brew|nomikai/.test(t)) return 'restaurant';
  if (/vet|clinic|hospital|doctor|emergency/.test(t)) return 'shop';
  if (/dagashi|wagashi|sweet|kimono|manga.*caf|depachika|shotengai|corner.shop/.test(t)) return 'shop';
  if (/bicycle|rental.*bike|vending|自販機|neighborhood|chounaikai/.test(t)) return 'street';
  // Broader patterns for English roleplay scenarios
  if (/diner|breakfast|brunch|thanksgiving|food.truck|cooking|class|lesson/.test(t)) return 'restaurant';
  if (/hotel|hostel|airbnb|lobby|reception|check.?in/.test(t)) return 'cafe';
  if (/beach|bbq|barbecue|wildlife|campus|university|national.park|outback|farm/.test(t)) return 'park';
  if (/concert|gig|stadium|baseball|game|quiz.night/.test(t)) return 'night';
  if (/interview|office|corporate|cowork/.test(t)) return 'office';
  if (/bookshop|library|duty.free|shopping|garage.sale|thrift|market|spice/.test(t)) return 'shop';
  if (/subway|underground|station|train|bus/.test(t)) return 'street';
  if (/museum|gallery/.test(t)) return 'shop';
  if (/canal|boat|sydney.*bus/.test(t)) return 'waterfront';
  if (/rain|bus.stop|neighbor|laundromat/.test(t)) return 'street';
  return 'street';
}

// Returns SVG rect markup for a scenario's character sprite at HD (64×64 grid).
function getScenarioSpriteRects(sc) {
  if (!sc?.voice) return '';
  const baseType = VOICE_SPRITE_MAP[sc.voice] || 'salaryman';
  const mod = resolveHdMod(sc, baseType);
  return buildHdRects(baseType, mod);
}

// Vertical travel of the character's idle sway, in HD sprite units (halved once
// the sprite is scaled into the scene). The torso extension overshoots the
// floor by this much so the lift never exposes a gap beneath the figure.
const IDLE_SWAY_HD = 1.2;

// Full scene SVG: background + character positioned in the scene
function renderScene(sc) {
  if (!sc) return '';
  const bgType = inferBackground(sc);
  const bg = SCENE_BACKGROUNDS[bgType] || SCENE_BACKGROUNDS.street;

  // Character sprite (HD 64×64) scaled 0.5 into the scene.
  const charRects = getScenarioSpriteRects(sc);
  let charX = bg.charX;
  let charGroup = '';
  if (charRects) {
    // Extend the torso down to the scene floor so the figure stands in the
    // scene rather than floating as a bust. sceneBottom(50) -> localY (50-charY)*2.
    const baseType = VOICE_SPRITE_MAP[sc.voice] || 'salaryman';
    const c = CHAR_SPRITES_HD[baseType] || CHAR_SPRITES_HD.salaryman;
    const localBottom = (50 - bg.charY) * 2;
    // Nudge the figure slightly off-center so it doesn't feel posed dead-centre.
    // Deterministic per scene: stable left/right lean of 6–9 units. The sprite is
    // 32 wide in an 80-wide scene, so keep charX within [2, 46] to stay in frame.
    const key = String(sc.id || sc.jp || sc.en || sc.voice || '');
    let hash = 0;
    for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) & 0x7fffffff;
    const offset = (hash & 1 ? 1 : -1) * (6 + (hash % 4));
    charX = Math.max(2, Math.min(46, bg.charX + offset));
    let ext = '';
    // Extend when the sprite would otherwise stop at or just above the floor —
    // scenes whose sprite lands exactly on it (localBottom 64) still need the
    // overshoot, or the sway would lift the feet clear of the ground.
    if (c.torso && localBottom + IDLE_SWAY_HD + 1 > 64) {
      // Overshoot the floor by the sway amplitude (plus a rounding margin) so
      // lifting the figure never opens a gap under its feet.
      const t = c.torso, eh = Math.ceil(localBottom) - 62 + Math.ceil(IDLE_SWAY_HD) + 1;
      ext = _hdRects([
        [t.x, 62, t.w, eh, t.ocb],
        [t.x, 62, 3, eh, t.ocs],
        [t.x + t.w - 3, 62, 3, eh, t.ocs],
      ]);
    }
    // Blink + a slow idle sway so the figure reads as alive rather than a still
    // image. Both are SMIL so they survive the innerHTML re-render that every
    // new message triggers, and the sway lives on an inner group so it can't
    // clash with the positioning transform on the outer one.
    const blink = c.sk ? blinkGroup(c.sk, _hdFxSeed++) : '';
    const idle = `<animateTransform attributeName="transform" type="translate" values="0 0;0 -${IDLE_SWAY_HD};0 0" keyTimes="0;0.5;1" calcMode="spline" keySplines="0.4 0 0.6 1;0.4 0 0.6 1" dur="4.6s" repeatCount="indefinite"/>`;
    charGroup = `<g transform="translate(${charX},${bg.charY}) scale(0.5)"><g>${ext}${charRects}${blink}${idle}</g></g>`;
  }

  // Keep the character's face horizontally centred in the visible frame even as
  // the container's aspect ratio changes (e.g. the breakdown drawer narrowing
  // the scene panel). "xMidYMid slice" crops evenly around the viewBox's own
  // midpoint, which is normally the scene's fixed x=40 — that used to push
  // off-center characters toward (or past) the edge when the panel narrowed.
  // Shifting the viewBox's x-origin so the sprite's horizontal center sits at
  // the midpoint instead means the crop always stays centred on the face.
  const shiftX = charRects ? (charX + 16) - 40 : 0; // sprite is 32 wide (64 HD scaled 0.5)
  const baseFill = (bg.r[0] && bg.r[0][4]) || '#08080f';

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${shiftX} 0 80 50" shape-rendering="crispEdges" preserveAspectRatio="xMidYMid slice">`;
  // Oversized underlay so re-centering the viewBox never exposes a transparent gap at the edges.
  svg += `<rect x="${shiftX - 40}" y="0" width="160" height="50" fill="${baseFill}"/>`;
  // Background layers
  svg += bg.r.map(([x,y,w,h,c]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`).join('');
  svg += charGroup;
  svg += '</svg>';
  return svg;
}

// Portrait: cropped head view of the character sprite (HD viewBox 4× of legacy 1 0 14 12).
function renderPortrait(sc) {
  if (!sc?.voice) return '';
  const rects = getScenarioSpriteRects(sc);
  const baseType = VOICE_SPRITE_MAP[sc.voice] || 'salaryman';
  const c = CHAR_SPRITES_HD[baseType] || CHAR_SPRITES_HD.salaryman;
  const blink = c.sk ? blinkGroup(c.sk, _hdFxSeed++) : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 0 56 48" shape-rendering="crispEdges" preserveAspectRatio="xMidYMin meet">${rects}${blink}</svg>`;
}

function getScenarioSprite(sc, px) {
  if (!sc?.voice) return '';
  px = px || 2;
  const size = 16 * px; // preserve previous on-screen size; HD content uses 64×64 viewBox
  const rects = getScenarioSpriteRects(sc);
  const baseType = VOICE_SPRITE_MAP[sc.voice] || 'salaryman';
  const c = CHAR_SPRITES_HD[baseType] || CHAR_SPRITES_HD.salaryman;
  const blink = c.sk ? blinkGroup(c.sk, _hdFxSeed++) : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" shape-rendering="crispEdges">${rects}${blink}</svg>`;
}

function favAvatar(sc) {
  const name = sc.char.split(',')[0].trim();
  const face = sc.voice
    ? `<div class="fav-face fav-face-sprite">${renderPortrait(sc)}</div>`
    : `<div class="fav-face">${sc.icon || '👤'}</div>`;
  return `
    <div class="fav-avatar" onclick="pickScenario('${sc.id}')">
      <button class="fav-remove-btn" onclick="showRemoveFavModal('${sc.id}');event.stopPropagation()" title="Remove from favorites">×</button>
      ${face}
      <div class="fav-name">${escHtml(name)}</div>
      <div class="fav-tooltip"><strong>${escHtml(sc.jp)} — ${escHtml(sc.en)}</strong><br>${escHtml(sc.char)}<br><span style="color:var(--muted)">${escHtml(sc.ctx)}</span></div>
    </div>`;
}

function showRemoveFavModal(id) {
  const sc = S.favorites.find(f => f.id === id);
  if (!sc) return;
  const name = sc.char.split(',')[0].trim();
  let modal = document.getElementById('favRemoveModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'favRemoveModal';
    modal.className = 'fav-modal-backdrop';
    modal.innerHTML = `
      <div class="fav-modal">
        <div class="fav-modal-title">Remove favorite?</div>
        <div class="fav-modal-body" id="favRemoveModalBody"></div>
        <div class="fav-modal-btns">
          <button class="btn-cancel" onclick="closeFavRemoveModal()">Cancel</button>
          <button class="btn-remove" id="favRemoveConfirmBtn">Remove</button>
        </div>
      </div>`;
    modal.addEventListener('click', e => { if (e.target === modal) closeFavRemoveModal(); });
    document.body.appendChild(modal);
  }
  document.getElementById('favRemoveModalBody').textContent = `Remove "${name}" from your favorites?`;
  document.getElementById('favRemoveConfirmBtn').onclick = () => { toggleFavorite(id); closeFavRemoveModal(); };
  modal.classList.add('active');
}

function closeFavRemoveModal() {
  const modal = document.getElementById('favRemoveModal');
  if (modal) modal.classList.remove('active');
}

function scCard(sc) {
  const isFav = S.favorites.some(f => f.id === sc.id);
  const isSel = S.scenario?.id === sc.id;
  const visual = S.sierraMode
    ? `<div class="sc-scene-preview">${renderScene(sc)}</div>`
    : `<div class="sc-sprite">${getScenarioSprite(sc, 3)}</div>`;
  return `
    <div class="scenario-card ${isSel ? 'sel' : ''} ${isFav && !isSel ? 'fav-card' : ''}" onclick="pickScenario('${sc.id}')">
      <button class="sc-fav ${isFav ? 'active' : ''}" onclick="toggleFavorite('${sc.id}');event.stopPropagation()" title="${isFav ? 'Remove from favorites' : 'Save to favorites'}">${IC.star}</button>
      ${visual}
      <div class="sc-jp">${sc.jp}</div>
      <div class="sc-en">${sc.en}</div>
      <div class="sc-char">${sc.char}</div>
    </div>`;
}

function backToScenarios() {
  cancelSpeech();
  S.scenario = null;
  renderRoleplay();
}

function renderRoleplay() {
  setPageTheme();
  const m = document.getElementById('mainContent');

  // Active conversation — show full-screen, no picker
  if (S.scenario) {
    m.innerHTML = S.sierraMode ? `
      <div class="rpg-frame">
        <div class="rpg-scene">
          ${renderScene(S.scenario)}
          <div class="rpg-scene-label">${escHtml(S.scenario.char)}</div>
        </div>
        <div class="rpg-dialogue-wrap">
          <div class="rpg-head">
            <button class="btn" onclick="backToScenarios()">${IC.back} Back</button>
            <div class="label" style="flex:1;text-align:center"></div>
            ${roleplayMenuHTML()}
          </div>
          <div class="rpg-dialogue" id="chatWin">${renderMessages()}</div>
          <div class="rpg-input-area">
            <textarea class="rpg-input" id="chatIn" rows="1"
              placeholder="日本語か romaji で…"
              oninput="autoGrowInput(this)"
              onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();sendMsg()}"
            ></textarea>
            ${micButtonHTML('chatIn')}
            <button class="rpg-send" id="sendBtn" onclick="sendMsg()">${IC.send}</button>
          </div>
        </div>
        <div class="rpg-bd-drawer" id="rpBdDrawer">
          <div class="rpg-bd-drawer-head">
            <div class="label">Breakdown</div>
            <button class="btn" onclick="closeStdBdDrawer()"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
          </div>
          <div class="rpg-bd-drawer-body" id="rpBdDrawerBody"></div>
        </div>
      </div>
    ` : `
      <div class="chat-wrap">
        <div class="chat-head">
          <button class="btn" onclick="backToScenarios()">${IC.back} Back</button>
          <div class="label">${S.scenario.jp} — ${S.scenario.en}</div>
          ${roleplayMenuHTML()}
        </div>
        <div class="chat-window" id="chatWin">${renderMessages()}</div>
        <div class="chat-foot">
          <textarea class="chat-input" id="chatIn" rows="1"
            placeholder="日本語か romaji で…"
            oninput="autoGrowInput(this)"
            onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();sendMsg()}"
          ></textarea>
          ${micButtonHTML('chatIn')}
          <button class="send-btn" id="sendBtn" onclick="sendMsg()">${IC.send}</button>
        </div>
        <div class="chat-tip">Enter to send · Shift+Enter for new line · romaji auto-converted</div>
      </div>
    `;
    scrollChat();
    return;
  }

  // No active conversation — show picker
  const favScenarios = S.favorites;
  m.innerHTML = `
    <div>
      ${favScenarios.length ? `
        <div class="fav-header-row">
          <div class="label">★ Favorites</div>
        </div>
        <div class="fav-row">${favScenarios.map(favAvatar).join('')}</div>
      ` : ''}
      <div class="sc-section-head">
        <div class="label">Scenarios</div>
        <div style="display:flex;gap:6px">
          <button class="btn" style="font-size:10px;padding:4px 10px" onclick="rpgLaunch()">${IC.map} Explore</button>
          <button class="btn" style="font-size:10px;padding:4px 10px" onclick="refreshScenarios()">${IC.refresh} Refresh</button>
        </div>
      </div>
      <div style="color:var(--muted);font-size:11px;margin-bottom:10px">
        Claude plays the scene using your vocab. Star a scenario to save it to favorites.
      </div>
      <div class="scenario-grid">
        ${S.scenarios.map(scCard).join('')}
      </div>
    </div>
  `;
}

function renderMessages() {
  if (!S.convo.length) {
    return S.sierraMode
      ? '<div style="color:#4a4a6a;font-size:12px;margin:auto;text-align:center;font-family:Nunito Sans,sans-serif">Starting…</div>'
      : '<div style="color:var(--muted);font-size:12px;margin:auto;text-align:center">Starting…</div>';
  }
  return S.convo.map((msg, i) => {
    if (msg.divider) {
      return '<div class="rpg-episode-divider"><span class="ep-label">${IC.ff} Time passes…</span></div>';
    }
    const isReal = msg.role === 'assistant' && msg.content && msg.content !== '…';
    let body = msg.role === 'assistant'
      ? (msg.display || safeAnnotated(buildAnnotated(msg.content)))
      : (msg.display || escHtml(msg.content));
    if (S.sierraMode && msg.role === 'assistant') body = formatActions(body);
    const nextMsg = S.convo[i + 1];
    const correctionHere = msg.role === 'user' && nextMsg?.correction
      ? `<div class="msg-correction">↳ ${formatCorrection(nextMsg.correction)}</div>` : '';
    const hasBd = isReal && msg.breakdown;

    if (S.sierraMode) {
      const portraitHtml = msg.role === 'assistant' && S.scenario
        ? `<div class="rpg-portrait-frame">${renderPortrait(S.scenario)}</div>` : '';
      const charName = S.scenario ? escHtml(S.scenario.char.split('—')[0].split(',')[0].replace(/\s*\([^)]*\)\s*/g, '').trim() || S.scenario.char) : '';
      const nameHtml = msg.role === 'assistant'
        ? `<div class="rpg-name">${charName}</div>`
        : `<div class="rpg-name">You</div>`;
      return `
        <div class="rpg-msg msg ${msg.role}${hasBd ? ' has-breakdown' : ''}">
          ${portraitHtml}
          <div class="rpg-bubble">
            ${nameHtml}
            <div class="msg-body">${body}</div>
            ${correctionHere}
            ${isReal ? `
            <div class="msg-foot rpg-foot">
              <button class="speak-btn" data-mi="${i}" title="Speak aloud">${IC.volume} Listen</button>
              <button class="breakdown-btn" data-mi="${i}" title="Break down">${IC.book} Breakdown</button>
            </div>
            <div class="audio-player" id="ap-${i}" style="display:none">
              <button class="ap-btn" data-ap="${i}" title="Play/Pause">${IC.play}</button>
              <div class="ap-track" data-ap-track="${i}"><div class="ap-fill"></div></div>
              <span class="ap-time">0:00</span>
            </div>` : ''}
          </div>
        </div>`;
    }

    // Classic style
    const avatarHtml = msg.role === 'assistant' && S.scenario
      ? `<div class="msg-avatar">${getScenarioSprite(S.scenario, 2)}</div>` : '';
    const inner = `
        <div class="msg-inner">
          <div class="msg-body">${body}</div>
          ${correctionHere}
          ${isReal ? `
          <div class="msg-foot">
            <button class="speak-btn" data-mi="${i}" title="Speak aloud">${IC.volume}</button>
            <button class="breakdown-btn" data-mi="${i}" title="Break down this message">${IC.book}</button>
          </div>
          <div class="audio-player" id="ap-${i}" style="display:none">
            <button class="ap-btn" data-ap="${i}" title="Play/Pause">${IC.play}</button>
            <div class="ap-track" data-ap-track="${i}"><div class="ap-fill"></div></div>
            <span class="ap-time">0:00</span>
          </div>` : ''}
        </div>
        ${hasBd ? `<div class="msg-breakdown">${msg.breakdown}</div>` : ''}`;
    return `
      <div class="msg ${msg.role}${hasBd ? ' has-breakdown' : ''}">
        ${avatarHtml}
        ${msg.role === 'assistant' ? `<div class="msg-main">${inner}</div>` : inner}
      </div>`;
  }).join('');
}

function escHtml(s) {
  return (s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// Safe for use inside a double-quoted HTML attribute (escHtml + the quote char).
function escAttr(s) {
  return escHtml(s).replace(/"/g, '&quot;');
}

// Show the most important fix and the corrected sentence; any further points
// sit behind a "more" toggle so a correction doesn't stall the conversation.
// The model is asked to order points by importance, so the first one leads.
function formatCorrection(s) {
  const raw = (s || '').trim();
  const fixMatch = raw.match(/✓\s*([^\n]*)\s*$/);
  const body = (fixMatch ? raw.slice(0, fixMatch.index) : raw).trim();
  const points = body.split(/\s*(?=\b\d+\.\s)/).map(p => p.replace(/^\d+\.\s+/, '').trim()).filter(Boolean);
  const pointHtml = p => escHtml(p).replace(/→/g, '<strong>→</strong>');

  let fixHtml = '';
  if (fixMatch) {
    const romaji = fixMatch[1].trim();
    // Show the kana alongside the romaji when the fix is pure romaji.
    let kana = '';
    try {
      if (typeof wanakana !== 'undefined' && romaji && !JP_CHAR_RX.test(romaji)) {
        kana = wanakana.toHiragana(romaji, { passRomaji: false });
      }
    } catch (_) {}
    const inner = kana && kana !== romaji ? `${kana}（${romaji}）` : romaji;
    fixHtml = `<span class="correction-fix">✓ ${escHtml(inner)}</span>`;
  }

  const head = [points[0] ? pointHtml(points[0]) : '', fixHtml].filter(Boolean).join('<br>');
  const rest = points.slice(1);
  const more = rest.length
    ? `<details class="corr-more"><summary>${rest.length} more</summary>${rest.map((p, i) => `<div><strong>${i + 2}.</strong> ${pointHtml(p)}</div>`).join('')}</details>`
    : '';
  return head + more;
}

function pickScenario(id) {
  cancelSpeech();
  // On desktop, always use sierra split view and collapse sidebar
  if (window.innerWidth >= 768) {
    S.sierraMode = true;
    const layout = document.getElementById('layout');
    if (!layout.classList.contains('sidebar-collapsed')) {
      layout.classList.add('sidebar-collapsed');
      const tb = document.getElementById('sidebarToggle');
      if (tb) { tb.classList.remove('active'); tb.title = 'Show sidebar'; }
    }
  }
  // Check for saved conversation in favorites
  const fav = S.favorites.find(f => f.id === id);
  if (fav && fav.convo && fav.convo.length) {
    S.scenario = fav;
    S.convo = fav.convo;
    renderRoleplay();
    buildSysPrompt(S.scenario);
    scrollChat();
    return;
  }
  S.scenario = S.scenarios.find(s => s.id === id) || S.favorites.find(f => f.id === id) || SCENARIO_POOL.find(s => s.id === id) || null;
  S.convo = [];
  renderRoleplay();
  startChat();
}

function resetChat() {
  cancelSpeech();
  S.convo = [];
  renderRoleplay();
  startChat();
}

const VOCAB_LEVELS = [
  { name: 'Strict', desc: 'Use only words from your Anki deck.' },
  { name: 'Mostly known', desc: 'Strongly prefer your known words; keep new words minimal.' },
  { name: 'Balanced', desc: 'Known words as a base, with some new words introduced naturally.' },
  { name: 'Relaxed', desc: 'Let the conversation flow naturally, using known words as a base.' },
];

// Directive injected into the roleplay system prompt for each vocab level.
const VOCAB_DIRECTIVES = [
  `STRICT CONSTRAINT: Use ONLY words from this known vocabulary list. Do NOT introduce words the student hasn't studied, except unavoidable particles and the scenario's own proper nouns. If you can't express something with known words, rephrase it using simpler known words.`,
  `Strongly prefer words from this known vocabulary list. Minimise using words the student hasn't studied yet — keep unknown words to only essential particles, greetings, and words required by the scenario context. If you must use an unknown word, keep it simple and high-frequency.`,
  `Use this known vocabulary as your base, but naturally introduce a few new words each turn to gently expand the student's range. Keep new words simple and high-frequency, and make their meaning clear from context.`,
  `Use this known vocabulary as a foundation, but let the conversation flow naturally — freely use new words wherever a native speaker naturally would, while keeping the overall level appropriate (around N4–N3) and comprehensible.`,
];

// Conversation difficulty: grammar, sentence length and how many unfamiliar
// words a reply may carry. Separate from the known-words slider, which only
// controls which vocabulary the model leans on.
const CONVO_LEVELS = [
  {
    name: 'Easy', jlpt: 'N5',
    desc: 'N5. Short polite sentences, one idea at a time.',
    rules: `- Grammar: N5 only. Polite です/ます forms, plain present and past, ～たい, ～ましょう, ～てください, simple て-form. No relative clauses, conditionals, passive, causative or casual contractions.
- Sentence length: most sentences under 12 Japanese characters, never over 20. One clause per sentence.
- Unfamiliar words: at most ONE word per reply that is not in the student's known vocabulary, and only a very common one.`,
  },
  {
    name: 'Standard', jlpt: 'N5 to N4',
    desc: 'N5 to N4. Everyday speech with simple joins.',
    rules: `- Grammar: N5 and N4. Polite form by default. Simple joins are fine (から, けど, て-form linking two actions, ～と思います, ～たことがあります, simple ～たら), but at most ONE join per sentence. No stacked clauses, no heavy keigo.
- Sentence length: most sentences under 18 Japanese characters, never over 28.
- Unfamiliar words: at most ONE word per reply that is not in the student's known vocabulary.`,
  },
  {
    name: 'Stretch', jlpt: 'N4 to N3',
    desc: 'N4 to N3. More natural speech, still clear.',
    rules: `- Grammar: N4 and N3 welcome. Casual speech is fine if it suits the character. Never more than two clauses in one sentence.
- Sentence length: most sentences under 25 Japanese characters, never over 40.
- Unfamiliar words: up to TWO per reply, with the meaning clear from context.`,
  },
];

function getConvoLevel() {
  const raw = localStorage.getItem('renshuu_convo_level');
  return raw === null ? 1 : Math.max(0, Math.min(2, parseInt(raw, 10) || 0));
}

function setConvoLevel(v) {
  const lvl = Math.max(0, Math.min(2, parseInt(v, 10) || 0));
  localStorage.setItem('renshuu_convo_level', String(lvl));
  const descEl = document.getElementById('convoLevelDesc');
  if (descEl) descEl.textContent = `${CONVO_LEVELS[lvl].name}: ${CONVO_LEVELS[lvl].desc} Applies from the next conversation or reset.`;
}

// Target words for a conversation: words the student has studied (young first,
// a little mature), never the new tier. New words belong in drills; dropping
// them into conversation is what made replies hard to follow.
function pickConvoWords(n = 5) {
  const words = list => list.filter(c => c.kind !== 'phrase');
  const young = shuffle(words(S.cards.young)).map(c => ({ ...c, tier: 'y' }));
  const mature = shuffle(words(S.cards.mature)).map(c => ({ ...c, tier: 'm' }));
  const picked = [...young.slice(0, n - 1), ...mature.slice(0, 1)];
  // Top up from either tier if one is thin; only fall back to the new tier if
  // the deck has nothing studied yet.
  for (const c of [...young.slice(n - 1), ...mature.slice(1)]) {
    if (picked.length >= n) break;
    picked.push(c);
  }
  return picked.length ? shuffle(picked) : pickWords(n);
}

// One-word-per-turn reminder for target words the character hasn't used yet.
// Listing every unused word made the model cram them all into one reply.
function vocabNudge(convo) {
  if (localStorage.getItem('renshuu_vocab_reinforce') === '0' || !S.sessionWords?.length) return null;
  const allText = convo.filter(m => m.role === 'assistant' && m.content !== '…').map(m => m.content).join(' ');
  for (const w of S.sessionWords) {
    if (allText.includes(w.jp)) S.usedWords.add(w.jp);
  }
  const unused = S.sessionWords.filter(w => !S.usedWords.has(w.jp));
  if (!unused.length) return null;
  const w = unused[Math.floor(Math.random() * unused.length)];
  return `[System: If it fits naturally this turn, use this word: ${w.jp}（${w.en}）. Skip it if it would feel forced, and keep to the level and length rules.]`;
}

// Per-turn note pinning the [Correction] block to the newest message. Earlier
// turns were already reviewed, so re-correcting them only repeats old feedback.
// The hiragana rule lives here too: in the system prompt alone it was ignored.
function correctionScope(text) {
  return `[System: For the [Correction: ...] block, evaluate ONLY the student's newest message, quoted here: "${text}". Every earlier student message has ALREADY been reviewed in previous turns. Do NOT correct, re-correct, or even mention them. Hiragana where kanji could be used is NOT an error (their romaji is auto-converted), and neither is spacing or punctuation. If this newest message has no real grammar or vocab errors, omit the [Correction] block entirely.]`;
}

// Per-turn length target. Asking the model for a length mix in the system
// prompt alone doesn't work: it settles on two sentences every time. Rolling
// the target here gives the short/long rhythm of real speech.
function lengthHint() {
  const r = Math.random();
  const target = r < 0.35
    ? 'a short reaction or a few words only (e.g. そうですか！ / いいですね。 / a quick answer)'
    : r < 0.75
      ? 'one short sentence'
      : 'two short sentences';
  return `[System: This turn, reply with ${target}. Only go longer if the student asked something that truly needs it.]`;
}

function getVocabLevel() {
  const raw = localStorage.getItem('renshuu_vocab_level');
  if (raw !== null) return Math.max(0, Math.min(3, parseInt(raw, 10) || 0));
  // Migrate from the old "Stick to known words" checkbox: off → relaxed, on → mostly.
  return localStorage.getItem('renshuu_vocab_constrain') === '0' ? 3 : 1;
}

function setVocabLevel(v) {
  const lvl = Math.max(0, Math.min(3, parseInt(v, 10) || 0));
  localStorage.setItem('renshuu_vocab_level', String(lvl));
  const info = VOCAB_LEVELS[lvl];
  const nameEl = document.getElementById('vocabLevelVal');
  const descEl = document.getElementById('vocabLevelDesc');
  if (nameEl) nameEl.textContent = info.name;
  if (descEl) descEl.textContent = info.desc;
}

// How many known words to send per vocab level. The list is re-sent on every
// roleplay turn, so a full 2000-word deck (~50k characters) dwarfs everything
// else in the request. A few hundred least-mastered words conveys the student's
// level just as well, and at "Relaxed" the model is told to use new words
// freely — the list earns nothing there, so send none.
const KNOWN_LIST_CAP = [800, 600, 350, 0];
// Sentence cards are longer, so a smaller sample is enough to show the grammar
// the student has met.
const PHRASE_LIST_CAP = [40, 30, 20, 0];

function buildSysPrompt(sc) {
  const words = pickConvoWords(5);
  S.sessionWords = words;
  const targetList = words.map(w => `${w.jp}（${w.en}）`).join('、');
  S.usedWords = new Set();
  const level = CONVO_LEVELS[getConvoLevel()];
  // Build compact known-words list from the Anki deck, scaled by the vocab-level
  // slider. Mature words come first: they are what makes a reply easy to read,
  // so the cap must keep them. New-tier cards aren't known yet and are left out.
  const vocabLevel = getVocabLevel();
  const deck = [...S.cards.mature, ...S.cards.young];
  const allKnown = deck
    .filter(c => c.kind !== 'phrase')
    .map(c => c.jp)
    .slice(0, KNOWN_LIST_CAP[vocabLevel]);
  const knownList = allKnown.length ? allKnown.join('、') : '';
  // Sentence cards show which grammar the student has actually studied — worth
  // a small sample so the model pitches structures they've seen before.
  const phraseList = deck
    .filter(c => c.kind === 'phrase' && JP_CHAR_RX.test(c.jp))
    .slice(0, PHRASE_LIST_CAP[vocabLevel])
    .map(c => c.jp)
    .join('、');
  S.sysPrompt = `You are playing the role of ${sc.char}. Scenario: ${sc.en}. ${sc.ctx}

TARGET WORDS (studied, worth reinforcing; use them over the conversation, one at a time, never several in one reply): ${targetList || '(none this session)'}
${knownList ? `\nSTUDENT'S KNOWN VOCABULARY (from their Anki deck, strongest first): ${knownList}\nIMPORTANT: ${VOCAB_DIRECTIVES[vocabLevel]}\n` : ''}${phraseList ? `\nSENTENCE PATTERNS THE STUDENT HAS STUDIED (mirror these structures where they fit naturally): ${phraseList}\n` : ''}
LEVEL: ${level.name} (${level.jlpt}). The student should understand your reply on first read, without looking anything up.
${level.rules}
- Standard Japanese only. No dialect or slang, even if the character is from a region.

Rules:
1. Respond in Japanese only. VARY YOUR REPLY LENGTH the way real speech does. Roughly: 4 in 10 replies are a single short reaction or fragment (え、本当？ / いいですね！ / そうそう。), 4 in 10 are one short sentence, 2 in 10 are two sentences. Three sentences only rarely, when the moment needs it. Never four. When a [System: ...] note gives a length target for this turn, follow it. A short reply can still react, tease or ask something.
2. PERSONALITY, NOT COMPLEXITY: your character's quirks show in WHAT you say (opinions, jokes, odd habits), never in HOW you say it. Even a philosophical, talkative or opinionated character speaks in short, simple, everyday sentences at the level above.
3. Stay in character. Ask a follow-up question some turns, not every turn. A reaction on its own is fine and lets the student lead.
4. Talk the way a kind native speaker talks to a learner: reuse a key word or phrase from your last two turns when it fits, so the student meets it again. When the student makes a mistake, say the correct form back naturally inside your in-character reply without pointing it out (student: きのう映画を見ます → you: へえ、きのう映画を見たんですね！).
5. After your Japanese, if the student made errors in their MOST RECENT message ONLY (grammar, vocab, particle, conjugation, word choice, unnatural phrasing), add: [Correction: explain what was wrong, what it should be, and briefly why. Cover every mistake in that ONE message — don't skip any. Be specific: show the wrong text → correct text. Use numbered points (1. 2. 3.) for multiple errors, ORDERED BY IMPORTANCE: the mistake that most affects meaning comes first. CRITICAL: correct ONLY the student's single newest message. Every earlier message has already been reviewed in a previous turn — never correct, re-correct, or reference anything from before, even if those messages still contain mistakes. If the newest message alone is error-free, omit the [Correction] block entirely. Then, on the LAST line, write a full corrected version of what the student should have said, entirely in romaji, prefixed exactly with "✓ ". Example: "1. だれごらい → どのくらい (dono kurai) — だれごらい isn't a word; どのくらい means 'about how much/long'\n✓ kore wa dono kurai desu ka?"]
6. Mark EVERY Japanese word with [[word|reading|english]] pipe markers — this includes kanji compounds (with okurigana), katakana words, AND hiragana words/phrases (2+ chars). Use hiragana as the reading for both katakana and hiragana-only words. Do NOT leave any word unmarked — every content word needs a tooltip. Example: [[日本語|にほんご|Japanese]]は[[面白い|おもしろい|interesting]]し、[[コーヒー|こーひー|coffee]]も[[やっぱり|やっぱり|as expected]][[美味しい|おいしい|delicious]]。[[でも|でも|but]][[ちょっと|ちょっと|a little]][[むずかしい|むずかしい|difficult]][[ですね|ですね|isn't it]]。
7. The student may write in rōmaji (e.g. "watashi wa gakusei desu") — understand it as Japanese and respond naturally. Only correct it if there is an actual grammar or vocab mistake, not just for using romaji. Their romaji is converted to hiragana automatically, so never correct hiragana that could be kanji (きました is fine), spacing, or punctuation.
8. Output only the character's reply and, when needed, the [Correction] block. Never add notes, self-corrections, drafts or commentary about these rules.

REMEMBER: keep to the ${level.name} level, keep sentences short and simple, and vary your reply length. These are the most important rules.`;
}

function saveConvoToFavorite() {
  if (!S.scenario) return;
  const fav = S.favorites.find(f => f.id === S.scenario.id);
  if (fav) {
    fav.convo = S.convo
      .filter(m => m.content !== '…')
      .map(m => { const o = { role: m.role, content: m.content, _id: m._id, correction: m.correction || undefined }; if (m.divider) o.divider = true; return o; });
    saveFavorites();
  }
}

async function fastForward({ sc, getConvo, pushMsg, updateView, btnId }) {
  const convo = getConvo();
  if (!sc || convo.length < 2) return;

  const btn = document.getElementById(btnId);
  if (btn) { btn.disabled = true; btn.textContent = '…'; }

  const recentMsgs = convo.filter(m => !m.divider && m.content !== '…').slice(-20).map(m => ({ role: m.role, content: m.content }));

  const summaryPrompt = `You are a narrator summarising an ongoing conversation for context.
The student has been talking with ${sc.char} at ${sc.en}. ${sc.ctx}
Write a brief 2-3 sentence summary in ENGLISH of what happened, the relationship dynamic, any plans made, and the emotional tone. Focus on details that would matter when they meet again.`;

  try {
    const summary = await claude(
      [...recentMsgs, { role: 'user', content: 'Summarise this conversation so far for continuity.' }],
      summaryPrompt, 300, 'claude-haiku-4-5-20251001'
    );

    pushMsg({ role: 'system', content: '', divider: true });

    buildSysPrompt(sc);
    S.sysPrompt += `\n\nEPISODE CONTINUITY — This is NOT the first meeting. The student and your character have an ongoing relationship.\nPrevious episode summary: ${summary}\nTIME SKIP: Some time has passed since you last met. Start a new scene — different place, time of day, or situation, but consistent with ${sc.en}. Reference something from the previous conversation naturally. Show that the relationship has progressed. Do NOT repeat the same opening greeting.`;

    const reply = await claude(
      [{ role: 'user', content: 'Continue the story. We meet again after some time has passed. Greet me in character with a short line or two at my level, referencing our previous encounter.' }],
      S.sysPrompt, 800, null, CHAT_OPTS
    );

    const corrRx = /\[Corrections?:\s*([\s\S]*?)\]?\s*$/i;
    const clean = reply.replace(corrRx, '').trim();
    pushMsg({ role: 'assistant', content: clean });
    updateView();
  } catch (e) {
    pushMsg({ role: 'assistant', content: 'エラーが発生しました。もう一度お願いします。' });
    updateView();
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = IC.ff; }
  }
}

function roleplFastForward() {
  fastForward({
    sc: S.scenario,
    btnId: 'roleplFfBtn',
    getConvo: () => S.convo,
    pushMsg: msg => { S.convo.push({ ...msg, _id: msgId() }); },
    updateView: () => { updateChat(); saveConvoToFavorite(); },
  });
}

// Kebab overflow menu for the roleplay header (fast-forward, favourite, reset).
function roleplayMenuHTML() {
  const isFav = S.scenario && S.favorites.some(f => f.id === S.scenario.id);
  return `<div class="kebab-wrap">
      <button class="btn" onclick="toggleRoleplayMenu(event)" title="More" aria-label="More options">${IC.kebab}</button>
      <div class="kebab-menu" hidden>
        <button class="kebab-item" onclick="closeRoleplayMenu();roleplFastForward()">${IC.ff} Fast forward</button>
        <button class="kebab-item${isFav ? ' is-fav' : ''}" onclick="closeRoleplayMenu();toggleFavorite(S.scenario.id)">${IC.star} ${isFav ? 'Remove favourite' : 'Favourite'}</button>
        <button class="kebab-item" onclick="closeRoleplayMenu();resetChat()">${IC.reset} Reset</button>
      </div>
    </div>`;
}

function toggleRoleplayMenu(e) {
  e.stopPropagation();
  const menu = e.currentTarget.closest('.kebab-wrap')?.querySelector('.kebab-menu');
  if (!menu) return;
  const willOpen = menu.hasAttribute('hidden');
  closeRoleplayMenu();
  if (willOpen) {
    menu.removeAttribute('hidden');
    setTimeout(() => document.addEventListener('click', closeRoleplayMenu, { once: true }), 0);
  }
}

function closeRoleplayMenu() {
  document.querySelectorAll('.kebab-menu:not([hidden])').forEach(m => m.setAttribute('hidden', ''));
}

async function startChat() {
  const chatWin = document.getElementById('chatWin');
  if (!chatWin) return;
  chatWin.innerHTML = '<div class="loading-row"><span class="spin"></span> setting the scene…</div>';

  const sc = S.scenario;
  buildSysPrompt(sc);

  try {
    const opening = await claude(
      [{ role: 'user', content: '[Open the scenario with one short, natural Japanese greeting or question at the student\'s level.]' }],
      S.sysPrompt, 1000, null, { cache: true, ...CHAT_OPTS }
    );
    S.convo = [{ role: 'assistant', content: opening, _id: msgId() }];
    updateChat();
    saveConvoToFavorite();
  } catch (e) {
    chatWin.innerHTML = `<div style="color:var(--red);font-size:12px">Error: ${e.message}</div>`;
  }
}

function updateChat() {
  const chatWin = document.getElementById('chatWin');
  if (!chatWin) return;
  chatWin.innerHTML = renderMessages();
  restoreAudioPlayer();
  scrollChat();
}

async function sendMsg() {
  const inp = document.getElementById('chatIn');
  const sendBtn = document.getElementById('sendBtn');
  const raw = inp?.value.trim();
  if (!raw) return;

  // Convert romaji → hiragana when the input contains no Japanese characters
  let text = raw;
  if (!/[\u3040-\u30ff\u4e00-\u9fff]/.test(raw)) {
    try { text = wanakana.toHiragana(raw, { passRomaji: false }); } catch (_) {}
  }

  inp.value = '';
  inp.style.height = 'auto';
  if (sendBtn) sendBtn.disabled = true;

  S.convo.push({ role: 'user', content: text, display: escHtml(text), _id: msgId() });
  S.convo.push({ role: 'assistant', content: '…', display: '<span class="spin"></span>', _id: 'spinner' });
  updateChat();

  try {
    // Every turn re-sends the whole transcript, so an open-ended chat grows more
    // expensive without end. The last dozen exchanges carry all the context the
    // model actually uses; older turns are covered by fast-forward summaries.
    const msgs = S.convo
      .filter(m => m.content !== '…' && !m.divider)
      .slice(-CONVO_WINDOW)
      .map(m => ({ role: m.role, content: m.content }));

    // Vocab reinforcement: remind about one unused target word
    const reinforceOn = localStorage.getItem('renshuu_vocab_reinforce') !== '0';
    const nudge = vocabNudge(S.convo);
    if (nudge) msgs.push({ role: 'user', content: nudge });
    msgs.push({ role: 'user', content: lengthHint() });

    // Pin the correction scope to the newest message. Earlier user turns have
    // already been reviewed in prior turns, so re-correcting them (a recurring
    // bug) just repeats old feedback. Quote the target so it's unambiguous.
    msgs.push({ role: 'user', content: correctionScope(text) });

    const reply = await claude(msgs, S.sysPrompt, 500, null, { cache: true, ...CHAT_OPTS });

    // parse optional [Correction: ...] — greedy match to final ] since corrections may contain ]] annotation markers
    const corrRx = /\[Corrections?:\s*([\s\S]*?)\]?\s*$/i;
    const corrMatch = reply.match(corrRx);
    const clean = reply.replace(corrRx, '').trim();
    const correction = corrMatch ? corrMatch[1].replace(/\[\[([^\[\]|]+)\|[^\[\]]+\]\]/g, '$1').trim() : null;

    // Track newly used vocab words from this reply
    if (reinforceOn && S.sessionWords?.length) {
      for (const w of S.sessionWords) {
        if (clean.includes(w.jp)) S.usedWords.add(w.jp);
      }
    }

    if (correction) logMistake({ src: 'r', wrote: text, fix: correction });

    // replace spinner
    S.convo.pop();
    S.convo.push({ role: 'assistant', content: clean, correction, _id: msgId() });
    updateChat();
    saveConvoToFavorite();
  } catch (e) {
    S.convo.pop();
    S.convo.push({ role: 'assistant', content: `Error: ${e.message}`, display: `<span style="color:var(--red)">${escHtml(e.message)}</span>`, _id: msgId() });
    updateChat();
  }

  const newSend = document.getElementById('sendBtn');
  if (newSend) newSend.disabled = false;
  const newInp = document.getElementById('chatIn');
  if (newInp) newInp.focus();
}

function scrollChat() {
  const w = document.getElementById('chatWin');
  if (w) setTimeout(() => w.scrollTop = w.scrollHeight, 60);
}

// Grow a chat textarea to fit its content (up to a max), then scroll internally.
function autoGrowInput(el) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 140) + 'px';
}

// ── ENGLISH ROLEPLAY MODE (英語ロールプレイ — 逆バージョン) ──────────────────

const ENG_AZURE_VOICES = [
  'en-US-GuyNeural','en-US-DavisNeural','en-US-JennyNeural','en-US-AriaNeural',
  'en-GB-RyanNeural','en-GB-SoniaNeural','en-AU-WilliamNeural','en-AU-NatashaNeural',
];

const ENG_SCENARIO_POOL = [
  // American settings
  { id:'eng-diner', jp:'ダイナー', en:'アメリカの食堂で朝食を注文', icon:'🍳', char:'Sally, a chatty waitress at a small-town diner who remembers every regular', charJp:'サリー — 常連客を全員覚えているおしゃべりなウェイトレス', ctx:'A small-town American diner at breakfast time. Sally comes to take the order with a pot of coffee already in hand. She has opinions about everything on the menu.', voice:'en-US-JennyNeural' },
  { id:'eng-roadtrip', jp:'ガソリンスタンド', en:'ロードトリップ中の休憩', icon:'⛽', char:'Hank, a gas station attendant who has never left his hometown', charJp:'ハンク — 地元から出たことのないガソリンスタンドの店員', ctx:'A lonely gas station on a long American highway. Hank is curious about where you are from and where you are headed. He gives directions using landmarks only locals would know.', voice:'en-US-GuyNeural' },
  { id:'eng-nyc-subway', jp:'NY地下鉄', en:'ニューヨークの地下鉄で道を聞く', icon:'🚇', char:'Marcus, a New Yorker who talks fast but means well', charJp:'マーカス — 早口だけど親切なニューヨーカー', ctx:'You are on the NYC subway trying to figure out which stop to get off at. Marcus notices your confused expression and starts helping — while also giving unsolicited advice about the best pizza in the city.', voice:'en-US-DavisNeural' },
  { id:'eng-baseball', jp:'野球観戦', en:'アメリカの野球場で観戦', icon:'⚾', char:'Doug, a die-hard fan who has been coming to games for 30 years', charJp:'ダグ — 30年通いの熱狂的ファン', ctx:'You are at an American baseball game. The guy next to you, Doug, assumes you know nothing about baseball and enthusiastically explains every play. He also has strong opinions about hot dogs.', voice:'en-US-GuyNeural' },
  { id:'eng-thanksgiving', jp:'感謝祭', en:'ホストファミリーの感謝祭ディナー', icon:'🦃', char:'Linda, a warm host mother who cooks way too much food', charJp:'リンダ — 料理を作りすぎる温かいホストマザー', ctx:'You are spending Thanksgiving with your American host family. Linda insists you try everything and keeps asking if you want more. The whole family is curious about Japanese holidays.', voice:'en-US-JennyNeural' },
  { id:'eng-campus', jp:'キャンパス', en:'アメリカの大学キャンパスツアー', icon:'🎓', char:'Zoe, an enthusiastic student ambassador', charJp:'ゾーイ — テンション高めの学生アンバサダー', ctx:'You are touring an American university campus. Zoe is showing you around, using a lot of campus slang you might not know. She wants to know about universities in Japan.', voice:'en-US-AriaNeural' },
  { id:'eng-garage-sale', jp:'ガレージセール', en:'ガレージセールで値段交渉', icon:'🏷️', char:'Barbara, who prices things based on how much she likes you', charJp:'バーバラ — 好感度で値段を変えるおばさん', ctx:'You have found some interesting items at a neighborhood garage sale. Barbara is chatty and curious about what life is like in Japan. Prices seem negotiable if you have good conversation.', voice:'en-US-JennyNeural' },
  // British settings
  { id:'eng-pub', jp:'パブ', en:'ロンドンのパブでクイズナイト', icon:'🍺', char:'Nigel, a pub quiz master with impossibly obscure questions', charJp:'ナイジェル — 超マニアックなクイズマスター', ctx:'You have wandered into a London pub quiz night. Nigel invites you to join his team because they need someone who knows about Japan. His British humour takes some getting used to.', voice:'en-GB-RyanNeural' },
  { id:'eng-tea', jp:'アフタヌーンティー', en:'ホテルでアフタヌーンティー', icon:'🫖', char:'Mrs. Pemberton, who takes tea etiquette very seriously', charJp:'ペンバートン夫人 — ティーマナーに厳しい英国淑女', ctx:'You are having afternoon tea at a London hotel. Mrs. Pemberton at the next table notices your technique and politely begins coaching you on proper tea etiquette. She has thoughts on the scone-cream order debate.', voice:'en-GB-SoniaNeural' },
  { id:'eng-kings-cross', jp:'キングスクロス駅', en:'ロンドンの駅で乗り換えを聞く', icon:'🚂', char:'Trevor, a helpful but slightly sarcastic station worker', charJp:'トレヴァー — 親切だけど少し皮肉屋な駅員', ctx:'You are at King\'s Cross station trying to figure out the Tube map. Trevor helps you but cannot resist making dry British jokes about tourists. He secretly loves recommending hidden London gems.', voice:'en-GB-RyanNeural' },
  { id:'eng-fish-chips', jp:'フィッシュ＆チップス', en:'海辺のフィッシュ＆チップス屋', icon:'🐟', char:'Chip — yes, that is really his name — the shop owner', charJp:'チップ — 本名がチップの店主', ctx:'You are at a seaside fish and chips shop. The owner, who everyone calls Chip, is proud of his family recipe and wants to know what you think. He also has questions about Japanese seafood.', voice:'en-GB-RyanNeural' },
  { id:'eng-village', jp:'イングランドの村', en:'のどかな村のマーケットで買い物', icon:'🏡', char:'Dorothy, a village market vendor who grows everything herself', charJp:'ドロシー — 全て自家栽培のマーケットおばあちゃん', ctx:'You are browsing a quaint English village market. Dorothy is selling vegetables and homemade preserves. She is fascinated by Japanese food and keeps asking how to cook with miso.', voice:'en-GB-SoniaNeural' },
  // Australian settings
  { id:'eng-beach-bbq', jp:'ビーチBBQ', en:'オーストラリアのビーチでバーベキュー', icon:'🏖️', char:'Shane, an Aussie who uses slang you have never heard of', charJp:'シェーン — 聞いたことのないスラングを連発するオージー', ctx:'You have been invited to a beach BBQ in Australia. Shane is manning the grill and speaks in heavy Australian slang. He thinks everything is no worries and keeps offering you prawns.', voice:'en-AU-WilliamNeural' },
  { id:'eng-melbourne-cafe', jp:'メルボルンカフェ', en:'メルボルンのおしゃれなカフェ', icon:'☕', char:'Mia, a barista who takes coffee extremely seriously', charJp:'ミア — コーヒーに異常にこだわるバリスタ', ctx:'You are at a Melbourne specialty coffee shop. Mia asks detailed questions about your coffee preferences and is genuinely offended by the idea of instant coffee. She wants to know about Japanese kissaten.', voice:'en-AU-NatashaNeural' },
  { id:'eng-wildlife', jp:'動物園', en:'オーストラリアの動物園ツアー', icon:'🦘', char:'Bruce, a wildlife guide who talks to animals', charJp:'ブルース — 動物に話しかける飼育員', ctx:'You are on a guided tour of an Australian wildlife park. Bruce introduces you to every animal by name and seems to understand their responses. He is curious whether you have kangaroos in Japan.', voice:'en-AU-WilliamNeural' },
  { id:'eng-sydney-bus', jp:'シドニーバス', en:'シドニーのバスで隣の人と会話', icon:'🚌', char:'Emma, a uni student heading home from class', charJp:'エマ — 授業帰りの大学生', ctx:'You are on a bus in Sydney and the person next to you starts chatting. Emma is studying Japanese at university and is excited to practice, but keeps mixing up Japanese and English.', voice:'en-AU-NatashaNeural' },
  // Japanese settings (practicing English in Japan)
  { id:'eng-eikaiwa', jp:'英会話カフェ', en:'渋谷の英会話カフェ', icon:'💬', char:'Ryan, an American expat who runs conversation tables', charJp:'ライアン — 英会話テーブルを仕切るアメリカ人', ctx:'You are at an English conversation cafe in Shibuya. Ryan hosts a table for intermediate learners and keeps the conversation flowing with interesting topics. He has lived in Tokyo for 5 years.', voice:'en-US-DavisNeural' },
  { id:'eng-tourist-help', jp:'道案内', en:'迷子の外国人観光客を助ける', icon:'🗺️', char:'Oliver, a confused but cheerful tourist', charJp:'オリバー — 迷子だけど陽気な観光客', ctx:'A tourist approaches you near a train station in Tokyo, looking lost. Oliver cannot read any signs and needs help finding his hotel. He only speaks English and is very grateful for any help.', voice:'en-GB-RyanNeural' },
  { id:'eng-hotel', jp:'ホテル受付', en:'海外のホテルでチェックイン', icon:'🏨', char:'Catherine, a precise and professional front desk agent', charJp:'キャサリン — きっちりしたフロント係', ctx:'You are checking into a hotel abroad. Catherine needs to verify your reservation details, explain the hotel facilities, and give you directions to your room. She speaks clearly but uses hotel-specific vocabulary.', voice:'en-US-JennyNeural' },
  { id:'eng-interview', jp:'面接', en:'外資系企業の英語面接', icon:'💼', char:'David Chen, a hiring manager who asks tricky questions', charJp:'デイビッド・チェン — トリッキーな質問をする面接官', ctx:'You are in an English job interview at an international company. David is friendly but professional, and asks both standard interview questions and some surprising ones. He wants to understand your experience and motivation.', voice:'en-US-GuyNeural' },
  { id:'eng-airport', jp:'空港', en:'海外の空港で入国審査', icon:'✈️', char:'Officer Martinez, thorough but not unfriendly', charJp:'マルティネス審査官 — 厳格だけど悪い人ではない', ctx:'You are going through immigration at an international airport. Officer Martinez asks about the purpose of your visit, how long you are staying, and where you will be. Direct answers work best.', voice:'en-US-GuyNeural' },
  { id:'eng-airbnb', jp:'Airbnb', en:'Airbnbのホストとやり取り', icon:'🏠', char:'Sophie, a chatty Airbnb host who loves hosting Japanese guests', charJp:'ソフィー — 日本人ゲスト大好きなAirbnbホスト', ctx:'You have just arrived at your Airbnb. Sophie shows you around, explains the house rules, recommends local restaurants, and asks about your travel plans. She has hosted many Japanese guests before.', voice:'en-GB-SoniaNeural' },
  { id:'eng-hostel', jp:'ホステル', en:'ホステルのラウンジで友達作り', icon:'🛏️', char:'Luca, a backpacker from Italy who speaks English as a second language too', charJp:'ルカ — 英語が第二言語のイタリア人バックパッカー', ctx:'You are in a hostel common room. Luca starts chatting — his English is not perfect either, which makes you feel more relaxed. He wants to compare travel stories and share tips.', voice:'en-US-DavisNeural' },
  { id:'eng-doctor', jp:'病院', en:'海外の病院で症状を説明', icon:'🏥', char:'Dr. Williams, a patient and understanding GP', charJp:'ウィリアムズ先生 — 辛抱強くて理解のある医師', ctx:'You are feeling unwell while traveling and visit a local clinic. Dr. Williams needs you to describe your symptoms in English. She speaks slowly and clearly, and asks follow-up questions to understand your condition.', voice:'en-GB-SoniaNeural' },
  { id:'eng-duty-free', jp:'免税店', en:'空港の免税店でお土産選び', icon:'🛍️', char:'Priya, a sales associate with strong opinions about gifts', charJp:'プリヤ — お土産選びに強いこだわりを持つ店員', ctx:'You are shopping for souvenirs at an airport duty-free shop. Priya asks who the gifts are for and has very specific recommendations. She is curious about omiyage culture in Japan.', voice:'en-US-AriaNeural' },
  { id:'eng-emergency', jp:'緊急事態', en:'海外で助けを求める', icon:'🆘', char:'Kate, a helpful stranger who stops to help', charJp:'ケイト — たまたま居合わせた親切な人', ctx:'You have lost your wallet while traveling. A kind stranger named Kate stops to help. She helps you figure out what to do — cancel cards, contact the embassy, file a police report. She speaks clearly and patiently.', voice:'en-AU-NatashaNeural' },
  { id:'eng-cooking', jp:'料理教室', en:'英語の料理教室に参加', icon:'👨‍🍳', char:'Chef Marco, passionate about teaching through food', charJp:'マルコシェフ — 料理を通じて教えることに情熱を注ぐ', ctx:'You have joined an English-language cooking class abroad. Chef Marco explains each step while you cook together. He is interested in Japanese cooking techniques and keeps asking about dashi.', voice:'en-US-GuyNeural' },
  { id:'eng-bookshop', jp:'洋書店', en:'海外の本屋でおすすめを聞く', icon:'📚', char:'Alice, a bookshop owner who reads three books a week', charJp:'アリス — 週3冊読む本屋のオーナー', ctx:'You are browsing an English bookshop and ask for recommendations. Alice wants to know what genres you like and starts pulling books off shelves faster than you can keep up. She has read everything.', voice:'en-GB-SoniaNeural' },
  { id:'eng-concert', jp:'コンサート', en:'海外のコンサート会場で隣の人と', icon:'🎵', char:'Jake, who has seen this band seventeen times', charJp:'ジェイク — このバンドを17回見ているファン', ctx:'You are at a concert abroad waiting for the show to start. Jake notices your excitement and starts sharing trivia about the band. He wants to know about the Japanese music scene.', voice:'en-US-DavisNeural' },
  { id:'eng-gym', jp:'ジム', en:'海外のジムでトレーニング仲間と', icon:'🏋️', char:'Tom, a personal trainer who gives free unsolicited advice', charJp:'トム — 頼んでもいないアドバイスをくれるトレーナー', ctx:'You have joined a gym while abroad. Tom watches your form and cannot help but offer suggestions. He is curious about Japanese fitness culture and martial arts.', voice:'en-AU-WilliamNeural' },
  // ── American settings (additional) ──
  { id:'eng-food-truck', jp:'フードトラック', en:'ポートランドのフードトラックで注文', icon:'🌮', char:'Miguel, a food truck owner who explains every ingredient', charJp:'ミゲル — 全材料を説明してくれるフードトラックオーナー', ctx:'You are at a Portland food truck pod with dozens of options. Miguel calls you over and walks you through his fusion menu. He wants to know about Japanese street food and is considering adding takoyaki.', voice:'en-US-DavisNeural' },
  { id:'eng-uber', jp:'ライドシェア', en:'アメリカでUberに乗る', icon:'🚗', char:'DeShawn, a rideshare driver who moonlights as a comedian', charJp:'デショーン — 副業でコメディアンをしているドライバー', ctx:'Your Uber driver DeShawn is testing new material on you. His jokes require understanding American pop culture references you might not know. He patiently explains each one, which somehow makes them funnier.', voice:'en-US-DavisNeural' },
  { id:'eng-thrift', jp:'古着屋', en:'アメリカのスリフトストアで掘り出し物', icon:'👕', char:'Jasmine, a vintage clothing expert with an eye for treasure', charJp:'ジャスミン — お宝を見つける達人のヴィンテージ通', ctx:'You are in a massive thrift store feeling overwhelmed. Jasmine notices and starts curating finds for you. She has a theory about what your style says about you and wants to know about Japanese fashion.', voice:'en-US-AriaNeural' },
  { id:'eng-farmers-market', jp:'ファーマーズマーケット', en:'日曜朝のファーマーズマーケット', icon:'🍎', char:'Frank, an organic farmer who names all his chickens', charJp:'フランク — 鶏に全部名前をつけるオーガニック農家', ctx:'At a Sunday farmers market, Frank is selling eggs and vegetables. He tells you the name of the chicken that laid each egg. He is fascinated by Japanese farming and asks about rice cultivation.', voice:'en-US-GuyNeural' },
  { id:'eng-laundromat', jp:'コインランドリー', en:'NYのコインランドリーで待ち時間', icon:'🧺', char:'Rosa, a grandmother who has been doing laundry here for 30 years', charJp:'ローザ — 30年通いのおばあちゃん', ctx:'You are waiting for your laundry in a New York laundromat. Rosa takes the seat next to you and immediately starts telling stories about the neighborhood. She offers you homemade cookies from a bag.', voice:'en-US-JennyNeural' },
  { id:'eng-national-park', jp:'国立公園', en:'アメリカの国立公園でレンジャーと', icon:'🏞️', char:'Ranger Kim, who has seen a lot of tourists do dumb things', charJp:'キム・レンジャー — 観光客の愚行を見尽くした公園レンジャー', ctx:'You are hiking in an American national park. Ranger Kim stops you for a friendly chat about trail safety. She has incredible stories about wildlife encounters and is curious about hiking culture in Japan.', voice:'en-US-AriaNeural' },
  // ── British settings (additional) ──
  { id:'eng-museum', jp:'博物館', en:'大英博物館でボランティアガイドと', icon:'🏛️', char:'Harold, a retired professor who volunteers as a museum guide', charJp:'ハロルド — ボランティアガイドの退職教授', ctx:'You are at the British Museum staring at a display. Harold appears beside you and begins explaining the exhibit with the enthusiasm of someone who has waited all day for a curious visitor. He has questions about Japanese museums.', voice:'en-GB-RyanNeural' },
  { id:'eng-canal', jp:'運河ボート', en:'ロンドンの運河でボートカフェ', icon:'🚤', char:'Gemma, who lives on a narrowboat and runs a floating café', charJp:'ジェマ — ナローボートに住むフローティングカフェのオーナー', ctx:'You have found a café on a canal boat in London. Gemma serves you tea while explaining why she gave up her office job to live on the water. She wants to know about houseboats in Japan.', voice:'en-GB-SoniaNeural' },
  { id:'eng-corner-shop', jp:'角の商店', en:'イギリスの街角のショップで', icon:'🏪', char:'Raj, a corner shop owner who knows everything happening on the street', charJp:'ラジ — 通りの全てを把握している角の商店主', ctx:'You pop into a corner shop for a snack. Raj is a one-man information centre for the entire neighborhood. He recommends things based on what he thinks you look like you need today.', voice:'en-GB-RyanNeural' },
  { id:'eng-rainy-bus', jp:'雨のバス停', en:'イギリスのバス停で雨宿り', icon:'🌧️', char:'Margaret, who has perfected the art of complaining about weather', charJp:'マーガレット — 天気への不満を芸術に昇華した女性', ctx:'You are at a British bus stop in the rain. Margaret begins a masterclass in complaining about weather while somehow making it charming. The bus is late, which gives her even more material.', voice:'en-GB-SoniaNeural' },
  // ── Australian settings (additional) ──
  { id:'eng-surf', jp:'サーフィン', en:'オーストラリアでサーフィンレッスン', icon:'🏄', char:'Taz, a surf instructor whose vocabulary is 60% slang', charJp:'タズ — 語彙の6割がスラングのサーフインストラクター', ctx:'You have signed up for a surf lesson. Taz uses so much Australian slang that it is basically a second language. He is patient with your surfing but baffled that you do not know what arvo means.', voice:'en-AU-WilliamNeural' },
  { id:'eng-outback', jp:'アウトバック', en:'オーストラリアの田舎のパブで', icon:'🤠', char:'Bluey, a farmer who drove two hours for a cold beer', charJp:'ブルーイ — ビールのために2時間運転してきた農家', ctx:'You are at a pub in outback Australia. Bluey has driven two hours from his farm for a drink and some human contact. He is thrilled to have someone new to talk to and has endless questions about Japan.', voice:'en-AU-WilliamNeural' },
  { id:'eng-market-aus', jp:'マーケット', en:'メルボルンのクイーンビクトリアマーケット', icon:'🛒', char:'Nina, a spice vendor who wants you to smell everything', charJp:'ニーナ — 全部匂いを嗅がせたいスパイス売り', ctx:'You are exploring Queen Victoria Market in Melbourne. Nina runs a spice stall and is on a mission to find the perfect spice blend for you. She asks about Japanese spices and is fascinated by shichimi.', voice:'en-AU-NatashaNeural' },
  // ── Japan-based English practice (additional) ──
  { id:'eng-lost-phone', jp:'落とし物', en:'外国人が電車にスマホを忘れた', icon:'📱', char:'Chris, a panicking tourist who left his phone on the train', charJp:'クリス — 電車にスマホを忘れてパニック中の観光客', ctx:'A tourist runs up to you at the station in a panic. Chris left his phone on the train and does not know how to talk to station staff. He needs your help navigating the lost-and-found process in English.', voice:'en-US-DavisNeural' },
  { id:'eng-izakaya-tourists', jp:'居酒屋案内', en:'居酒屋で外国人に注文を助ける', icon:'🏮', char:'Sarah and Mike, a couple trying to order without pictures', charJp:'サラとマイク — 写真なしのメニューに苦戦するカップル', ctx:'A foreign couple at the next table in an izakaya is staring helplessly at a Japanese-only menu. They notice you and ask for help. They want recommendations and have many questions about Japanese food etiquette.', voice:'en-US-JennyNeural' },
  { id:'eng-temple-guide', jp:'寺ガイド', en:'外国人に英語でお寺を案内', icon:'🛕', char:'Elena, a curious traveler who asks deep questions about Buddhism', charJp:'エレナ — 仏教について深い質問をする好奇心旺盛な旅行者', ctx:'You meet a traveler at a temple who asks if you can explain what she is seeing. Elena asks thoughtful questions about rituals, symbols, and beliefs. Explaining Japanese culture in English is harder than you thought.', voice:'en-US-AriaNeural' },
  { id:'eng-cowork', jp:'コワーキング', en:'コワーキングスペースで外国人と', icon:'💻', char:'Patrick, a digital nomad who has worked from 30 countries', charJp:'パトリック — 30カ国で仕事してきたデジタルノマド', ctx:'You are at a coworking space and Patrick sits at your table. He is working remotely from Tokyo for a month and wants tips on where to go. He is also curious about Japanese work culture versus Western styles.', voice:'en-GB-RyanNeural' },
  { id:'eng-bar-quiz', jp:'バークイズ', en:'六本木のバーで英語クイズナイト', icon:'🧠', char:'Yuki, a Japanese quiz master who runs everything in English', charJp:'ユキ — 全て英語で進行するクイズマスター', ctx:'You have joined a pub quiz at a bar in Roppongi. The quizmaster Yuki runs it entirely in English and the questions mix Japanese and Western culture. Your team needs someone who can bridge both worlds.', voice:'en-US-DavisNeural' },
  { id:'eng-neighbor', jp:'隣人', en:'外国人の新しい隣人に挨拶', icon:'🏠', char:'Alex, who just moved to Japan and is overwhelmed by garbage rules', charJp:'アレックス — ゴミ出しルールに圧倒されている新しい隣人', ctx:'Your new neighbor Alex has just moved to Japan from abroad. They are completely confused by garbage sorting, neighborhood rules, and the mysterious calendar on their door. They need your help badly.', voice:'en-US-AriaNeural' },
];

function engFallbackScenarios() {
  const favIds = S.engFavorites.map(f => f.id);
  const pool = ENG_SCENARIO_POOL.filter(s => !favIds.includes(s.id));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 6);
}

const ENG_SCENARIO_THEMES = [
  'travel emergencies & logistics', 'food, restaurants & cooking', 'making friends & socializing',
  'work, interviews & professional life', 'shopping & bargaining', 'health & medical situations',
  'cultural exchange & explaining Japan', 'sports, hobbies & outdoors', 'accommodation & living abroad',
  'entertainment, music & nightlife', 'education & campus life', 'family, relationships & celebrations',
  'transportation & getting around', 'technology & modern life', 'small talk & everyday encounters',
  'volunteering & community', 'art, museums & galleries', 'nature, wildlife & environment',
  'airports, customs & immigration', 'hotels & check-in mishaps', 'cafés & coffee culture',
  'dating & relationships abroad', 'networking & career fairs', 'group projects & study sessions',
  'roommates & shared housing', 'pharmacies & minor illnesses', 'road trips & renting cars',
  'phone calls & customer service', 'complaints, refunds & returns', 'concerts, festivals & fandom',
  'homestays & host families', 'tech support & broken gadgets', 'banking & money abroad',
  'asking for help in an emergency', 'making excuses & apologizing', 'negotiating & haggling',
  'getting lost & giving directions', 'weather & seasons chit-chat', 'pets & animal encounters',
  'clubs, teams & joining in', 'first day at a new job', 'moving to a new city abroad',
  'homesickness & culture shock', 'unexpected reunions', 'mistaken identity & mix-ups',
  'small kindnesses from strangers', 'awkward parties & social blunders', 'street food & markets abroad',
  'gyms, fitness & wellness', 'job you did not expect to love',
];

// A fully-open theme, injected occasionally for maximum unpredictability.
const WILDCARD_ENG_THEME = 'anything goes — completely unexpected or wildly varied English-speaking situations (surprise the learner, avoid the obvious)';

function pickEngTheme() {
  // ~30% of the time, go fully random for variety.
  if (Math.random() < 0.3) return WILDCARD_ENG_THEME;
  const used = JSON.parse(sessionStorage.getItem('renshuu_used_eng_themes') || '[]');
  const available = ENG_SCENARIO_THEMES.filter(t => !used.includes(t));
  const pool = available.length > 0 ? available : ENG_SCENARIO_THEMES;
  const theme = pool[Math.floor(Math.random() * pool.length)];
  const next = available.length > 1 ? [...used, theme] : [theme];
  sessionStorage.setItem('renshuu_used_eng_themes', JSON.stringify(next));
  return theme;
}

const ENG_VOICE_MAP = {
  male_old:    { american:'en-US-GuyNeural',    british:'en-GB-RyanNeural',  australian:'en-AU-WilliamNeural' },
  male_young:  { american:'en-US-DavisNeural',  british:'en-GB-RyanNeural',  australian:'en-AU-WilliamNeural' },
  male_adult:  { american:'en-US-GuyNeural',    british:'en-GB-RyanNeural',  australian:'en-AU-WilliamNeural' },
  female_young:{ american:'en-US-AriaNeural',   british:'en-GB-SoniaNeural', australian:'en-AU-NatashaNeural' },
  female_adult:{ american:'en-US-JennyNeural',  british:'en-GB-SoniaNeural', australian:'en-AU-NatashaNeural' },
  female_soft: { american:'en-US-AriaNeural',   british:'en-GB-SoniaNeural', australian:'en-AU-NatashaNeural' },
};

function buildEngGenPrompt(theme) {
  return `Generate 6 unique English conversation roleplay scenarios for a Japanese person learning English.

THEME FOCUS for this batch: "${theme}"
At least 4 of the 6 scenarios should relate to this theme. The other 2 can be wildcard — any setting.

Mix settings: some in Japan (talking to foreigners), some in America, some in UK, some in Australia. Vary character ages, genders, accents, and personality types. Include a mix of: funny, awkward, heartwarming, and stressful situations. Give characters specific quirks, not generic friendliness.

Return ONLY a JSON array where each object has:
- "id": short kebab-case identifier (prefix with "eng-")
- "jp": location name in Japanese/katakana (2-6 chars)
- "en": short description IN JAPANESE (一言で場面を説明)
- "icon": a single emoji
- "char": one-line character description in English (name + personality quirk — be specific!)
- "charJp": same character description in Japanese
- "ctx": 2-3 sentence scene setup in English, vivid and cinematic
- "gender": "male_old", "male_young", "male_adult", "female_young", "female_adult", "female_soft"
- "accent": "american", "british", or "australian"

Think: the opening of a short film. Surprise me.`;
}

async function generateEngScenarios() {
  // Try to load cached AI-generated scenarios first
  const cached = sessionStorage.getItem('renshuu_eng_scenarios_cache');
  if (cached) {
    try {
      const arr = JSON.parse(cached);
      if (Array.isArray(arr) && arr.length >= 6) {
        S.engScenarios = arr.slice(0, 6);
        sessionStorage.removeItem('renshuu_eng_scenarios_cache');
        sessionStorage.setItem('renshuu_eng_scenarios', JSON.stringify(S.engScenarios));
        generateAndCacheEngScenarios();
        return;
      }
    } catch (_) {}
  }

  const theme = pickEngTheme();
  const maxRetries = 2;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const reply = await claude([{ role: 'user', content: buildEngGenPrompt(theme) }],
      'You are a creative scenario designer for an English learning app aimed at Japanese speakers. You specialize in vivid, culturally rich scenarios with memorable characters. Output valid JSON only.',
      2000, 'claude-haiku-4-5-20251001');

      const parsed = JSON.parse(reply.replace(/```json?\n?/g, '').replace(/```/g, '').trim());
      if (!Array.isArray(parsed) || parsed.length < 1) throw new Error('Bad format');

      S.engScenarios = parsed.map(s => ({
        id: s.id || ('eng_' + Math.random().toString(36).slice(2, 8)),
        jp: s.jp, en: s.en, icon: s.icon || '🎭',
        char: s.char, charJp: s.charJp || s.char, ctx: s.ctx,
        voice: ENG_VOICE_MAP[s.gender]?.[s.accent] || ENG_AZURE_VOICES[Math.floor(Math.random() * ENG_AZURE_VOICES.length)],
      }));
      sessionStorage.setItem('renshuu_eng_scenarios', JSON.stringify(S.engScenarios));
      generateAndCacheEngScenarios();
      return;
    } catch (e) {
      console.warn(`English scenario generation attempt ${attempt + 1} failed:`, e);
      if (attempt === maxRetries) {
        console.warn('All retries exhausted, using fallback pool');
        S.engScenarios = engFallbackScenarios();
      }
    }
  }
}

async function generateAndCacheEngScenarios() {
  try {
    const theme = pickEngTheme();
    const reply = await claude([{ role: 'user', content: buildEngGenPrompt(theme) }],
    'You are a creative scenario designer for an English learning app aimed at Japanese speakers. You specialize in vivid, culturally rich scenarios with memorable characters. Output valid JSON only.',
    2000, 'claude-haiku-4-5-20251001');

    const parsed = JSON.parse(reply.replace(/```json?\n?/g, '').replace(/```/g, '').trim());
    if (Array.isArray(parsed) && parsed.length >= 1) {
      const cached = parsed.map(s => ({
        id: s.id || ('eng_' + Math.random().toString(36).slice(2, 8)),
        jp: s.jp, en: s.en, icon: s.icon || '🎭',
        char: s.char, charJp: s.charJp || s.char, ctx: s.ctx,
        voice: ENG_VOICE_MAP[s.gender]?.[s.accent] || ENG_AZURE_VOICES[Math.floor(Math.random() * ENG_AZURE_VOICES.length)],
      }));
      sessionStorage.setItem('renshuu_eng_scenarios_cache', JSON.stringify(cached));
    }
  } catch (e) {
    console.warn('Background English scenario cache generation failed:', e);
  }
}

async function refreshEngScenarios() {
  const grid = document.querySelector('.scenario-grid:last-of-type');
  if (grid) grid.innerHTML = '<div style="color:var(--muted);font-size:12px;padding:20px;text-align:center">新しいシナリオを生成中…</div>';
  await generateEngScenarios();
  if (S.engScenario && !S.engScenarios.find(s => s.id === S.engScenario.id) && !S.engFavorites.find(f => f.id === S.engScenario.id)) {
    S.engScenario = null;
    S.engConvo = [];
  }
  renderEngRoleplay();
}

function toggleEngFavorite(id) {
  const idx = S.engFavorites.findIndex(f => f.id === id);
  if (idx === -1) {
    const sc = S.engScenarios.find(s => s.id === id) || ENG_SCENARIO_POOL.find(s => s.id === id);
    if (sc) {
      const fav = { ...sc };
      if (S.engScenario?.id === id && S.engConvo.length) {
        fav.convo = S.engConvo.map(m => ({ role: m.role, content: m.content, correction: m.correction || undefined }));
      }
      S.engFavorites.push(fav);
    }
  } else {
    S.engFavorites.splice(idx, 1);
  }
  saveEngFavorites();
  renderEngRoleplay();
  if (S.engScenario) scrollChat();
}

function saveEngFavorites() {
  localStorage.setItem('renshuu_eng_favorites', JSON.stringify(S.engFavorites));
}

function saveEngConvoToFavorite() {
  if (!S.engScenario) return;
  const fav = S.engFavorites.find(f => f.id === S.engScenario.id);
  if (fav) {
    fav.convo = S.engConvo
      .filter(m => m.content !== '…')
      .map(m => ({ role: m.role, content: m.content, _id: m._id, correction: m.correction || undefined }));
    saveEngFavorites();
  }
}

function engScCard(sc) {
  const isFav = S.engFavorites.some(f => f.id === sc.id);
  const isSel = S.engScenario?.id === sc.id;
  const visual = S.sierraMode
    ? `<div class="sc-scene-preview">${renderScene(sc)}</div>`
    : `<div class="sc-sprite">${getScenarioSprite(sc, 3)}</div>`;
  return `
    <div class="scenario-card ${isSel ? 'sel' : ''} ${isFav && !isSel ? 'fav-card' : ''}" onclick="pickEngScenario('${sc.id}')">
      <button class="sc-fav ${isFav ? 'active' : ''}" onclick="toggleEngFavorite('${sc.id}');event.stopPropagation()" title="${isFav ? 'お気に入り解除' : 'お気に入り登録'}">${IC.star}</button>
      ${visual}
      <div class="sc-jp">${sc.jp}</div>
      <div class="sc-en">${sc.en}</div>
      <div class="sc-char">${sc.charJp || sc.char}</div>
    </div>`;
}

function renderEngRoleplay() {
  setPageTheme();
  const m = document.getElementById('mainContent');
  const favScenarios = S.engFavorites;

  m.innerHTML = `
    <div>
      ${favScenarios.length ? `
        <div class="sc-section-head">
          <div class="label">★ お気に入り</div>
        </div>
        <div class="scenario-grid" style="margin-bottom:18px">
          ${favScenarios.map(engScCard).join('')}
        </div>
      ` : ''}
      <div class="sc-section-head">
        <div class="label">シナリオ</div>
        <button class="btn" style="font-size:10px;padding:4px 10px" onclick="refreshEngScenarios()">${IC.refresh} 更新</button>
      </div>
      <div style="color:var(--muted);font-size:11px;margin-bottom:10px">
        英語で会話の練習をしましょう。AIが英語で返答し、間違いを直してくれます。
      </div>
      <div class="scenario-grid">
        ${S.engScenarios.map(engScCard).join('')}
      </div>
    </div>

    ${S.engScenario ? (S.sierraMode ? `
      <div class="rpg-frame">
        <div class="rpg-scene">
          ${renderScene(S.engScenario)}
          <div class="rpg-scene-label">${S.engScenario.jp} — ${S.engScenario.en}</div>
        </div>
        <div class="rpg-dialogue-wrap">
          <div class="rpg-head">
            <div class="label">${escHtml(S.engScenario.charJp || S.engScenario.char)}</div>
            <button class="btn" onclick="resetEngChat()">リセット</button>
          </div>
          <div class="rpg-dialogue" id="chatWin">${renderEngMessages()}</div>
          <div class="rpg-input-area">
            <textarea class="rpg-input" id="chatIn" rows="1"
              placeholder="英語で入力… (日本語でもOK)"
              oninput="autoGrowInput(this)"
              onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();sendEngMsg()}"
            ></textarea>
            <button class="rpg-send" id="sendBtn" onclick="sendEngMsg()">${IC.send}</button>
          </div>
          <div class="rpg-tip">Enterで送信 · Shift+Enterで改行</div>
        </div>
      </div>
    ` : `
      <div class="chat-wrap">
        <div class="chat-head">
          <div class="label">${S.engScenario.jp} — ${S.engScenario.en}</div>
          <button class="btn" onclick="resetEngChat()">リセット</button>
        </div>
        <div class="chat-window" id="chatWin">${renderEngMessages()}</div>
        <div class="chat-foot">
          <textarea class="chat-input" id="chatIn" rows="1"
            placeholder="英語で入力… (日本語でもOK)"
            oninput="autoGrowInput(this)"
            onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();sendEngMsg()}"
          ></textarea>
          <button class="send-btn" id="sendBtn" onclick="sendEngMsg()">${IC.send}</button>
        </div>
        <div class="chat-tip">Enterで送信 · Shift+Enterで改行</div>
      </div>
    `) : ''}
  `;

  scrollChat();
}

function renderEngMessages() {
  if (!S.engConvo.length) {
    return S.sierraMode
      ? '<div style="color:#4a4a6a;font-size:12px;margin:auto;text-align:center;font-family:Nunito Sans,sans-serif">準備中…</div>'
      : '<div style="color:var(--muted);font-size:12px;margin:auto;text-align:center">準備中…</div>';
  }
  return S.engConvo.map((msg, i) => {
    const isReal = msg.role === 'assistant' && msg.content && msg.content !== '…';
    const body = msg.role === 'assistant'
      ? (msg.display || safeAnnotated(buildAnnotated(msg.content)))
      : (msg.display || escHtml(msg.content));
    const nextMsg = S.engConvo[i + 1];
    const correctionHere = msg.role === 'user' && nextMsg?.correction
      ? `<div class="msg-correction">↳ ${formatCorrection(nextMsg.correction)}</div>` : '';
    const hasBd = isReal && msg.breakdown;

    if (S.sierraMode) {
      const portraitHtml = msg.role === 'assistant' && S.engScenario
        ? `<div class="rpg-portrait-frame">${renderPortrait(S.engScenario)}</div>` : '';
      const charName = S.engScenario ? escHtml((S.engScenario.charJp || S.engScenario.char).split(/[,—]/)[0].trim()) : '';
      const nameHtml = msg.role === 'assistant'
        ? `<div class="rpg-name">${charName}</div>`
        : `<div class="rpg-name">あなた</div>`;
      return `
        <div class="rpg-msg msg ${msg.role}${hasBd ? ' has-breakdown' : ''}">
          ${portraitHtml}
          <div class="rpg-bubble">
            ${nameHtml}
            <div class="msg-body">${body}</div>
            ${correctionHere}
            ${isReal ? `
            <div class="msg-foot rpg-foot">
              <button class="speak-btn" data-mi="${i}" title="読み上げ">${IC.volume}</button>
              <button class="breakdown-btn" data-mi="${i}" title="文法解説">${IC.book}</button>
            </div>
            <div class="audio-player" id="ap-${i}" style="display:none">
              <button class="ap-btn" data-ap="${i}" title="再生/一時停止">${IC.play}</button>
              <div class="ap-track" data-ap-track="${i}"><div class="ap-fill"></div></div>
              <span class="ap-time">0:00</span>
            </div>` : ''}
            ${hasBd ? `<div class="msg-breakdown">${msg.breakdown}</div>` : ''}
          </div>
        </div>`;
    }

    // Classic style
    const avatarHtml = msg.role === 'assistant' && S.engScenario
      ? `<div class="msg-avatar">${getScenarioSprite(S.engScenario, 2)}</div>` : '';
    const inner = `
        <div class="msg-inner">
          <div class="msg-body">${body}</div>
          ${correctionHere}
          ${isReal ? `
          <div class="msg-foot">
            <button class="speak-btn" data-mi="${i}" title="読み上げ">${IC.volume}</button>
            <button class="breakdown-btn" data-mi="${i}" title="文法解説">${IC.book}</button>
          </div>
          <div class="audio-player" id="ap-${i}" style="display:none">
            <button class="ap-btn" data-ap="${i}" title="再生/一時停止">${IC.play}</button>
            <div class="ap-track" data-ap-track="${i}"><div class="ap-fill"></div></div>
            <span class="ap-time">0:00</span>
          </div>` : ''}
        </div>
        ${hasBd ? `<div class="msg-breakdown">${msg.breakdown}</div>` : ''}`;
    return `
      <div class="msg ${msg.role}${hasBd ? ' has-breakdown' : ''}">
        ${avatarHtml}
        ${msg.role === 'assistant' ? `<div class="msg-main">${inner}</div>` : inner}
      </div>`;
  }).join('');
}

function pickEngScenario(id) {
  const fav = S.engFavorites.find(f => f.id === id);
  if (fav && fav.convo && fav.convo.length) {
    S.engScenario = fav;
    S.engConvo = fav.convo;
    renderEngRoleplay();
    buildEngSysPrompt(S.engScenario);
    scrollChat();
    return;
  }
  S.engScenario = S.engScenarios.find(s => s.id === id) || S.engFavorites.find(f => f.id === id) || ENG_SCENARIO_POOL.find(s => s.id === id) || null;
  S.engConvo = [];
  renderEngRoleplay();
  startEngChat();
}

function resetEngChat() {
  S.engConvo = [];
  renderEngRoleplay();
  startEngChat();
}

function buildEngSysPrompt(sc) {
  S.engSysPrompt = `You are playing the role of ${sc.char}. Context: ${sc.ctx}

Rules:
1. Respond in English only. IMPORTANT: Vary your reply length naturally — sometimes short (one word, a question, a brief reaction), sometimes 2–3 sentences. Do NOT always write the same length. Sound natural and conversational.
2. Stay in character. Ask natural follow-up questions (but not every single turn — sometimes just react).
3. Keep your English at a natural but accessible level for a beginner-intermediate Japanese learner. Avoid overly complex vocabulary or rare idioms unless they fit the character. Use common, everyday English.
4. After your English response, if the student made errors in their MOST RECENT message ONLY (grammar, vocabulary, spelling, word order, unnatural phrasing, article usage, preposition mistakes, tense errors), add: [Correction: explain in Japanese what was wrong, what it should be, and briefly why. Cover every mistake in that ONE message — don't skip any. Be specific: show wrong text → correct text. Use numbered points (1. 2. 3.) for multiple errors, ordered by importance: the mistake that most affects meaning comes first. Write the explanation entirely in Japanese. CRITICAL: correct ONLY the student's single newest message. Every earlier message has already been reviewed in a previous turn — never correct, re-correct, or reference anything from before, even if those messages still contain mistakes. If the newest message alone is error-free, omit the [Correction] block entirely. Example: "1. I go to school yesterday → I went to school yesterday（過去の出来事なので過去形 went を使います）"]
5. Mark EVERY English word with [[word|カタカナ読み|日本語訳]] pipe markers. Include articles, prepositions, pronouns, and common words. Every single word must be annotated — do NOT leave any word unmarked. Example: [[Hello|ハロー|こんにちは]]! [[How|ハウ|どのように]] [[are|アー|〜です]] [[you|ユー|あなた]] [[doing|ドゥーイング|している]] [[today|トゥデイ|今日]]?
6. The student may write in Japanese or broken English — understand their intent and respond naturally in English. Only correct actual English mistakes in the [Correction:] block, not Japanese input.
7. If the student writes entirely in Japanese, that is fine — understand it and continue the conversation in English. Gently encourage them to try English by keeping your responses simple and inviting.`;
}

async function startEngChat() {
  const chatWin = document.getElementById('chatWin');
  if (!chatWin) return;
  chatWin.innerHTML = '<div class="loading-row"><span class="spin"></span> シーンを準備中…</div>';

  const sc = S.engScenario;
  buildEngSysPrompt(sc);

  try {
    const opening = await claude(
      [{ role: 'user', content: '[Open the scenario with a natural, brief English greeting or question — 1–2 sentences only. Remember to annotate every English word with [[word|katakana|japanese]] markers.]' }],
      S.engSysPrompt, 1000, null, { cache: true, ...CHAT_OPTS }
    );
    S.engConvo = [{ role: 'assistant', content: opening, _id: msgId() }];
    updateEngChat();
    saveEngConvoToFavorite();
  } catch (e) {
    chatWin.innerHTML = `<div style="color:var(--red);font-size:12px">エラー: ${e.message}</div>`;
  }
}

function updateEngChat() {
  const chatWin = document.getElementById('chatWin');
  if (!chatWin) return;
  chatWin.innerHTML = renderEngMessages();
  restoreAudioPlayer();
  scrollChat();
}

async function sendEngMsg() {
  const inp = document.getElementById('chatIn');
  const sendBtn = document.getElementById('sendBtn');
  const raw = inp?.value.trim();
  if (!raw) return;

  inp.value = '';
  inp.style.height = 'auto';
  if (sendBtn) sendBtn.disabled = true;

  S.engConvo.push({ role: 'user', content: raw, display: escHtml(raw), _id: msgId() });
  S.engConvo.push({ role: 'assistant', content: '…', display: '<span class="spin"></span>', _id: 'spinner' });
  updateEngChat();

  try {
    const msgs = S.engConvo
      .filter(m => m.content !== '…')
      .slice(-CONVO_WINDOW)
      .map(m => ({ role: m.role, content: m.content }));

    // Pin the correction scope to the newest message so earlier turns (already
    // reviewed in prior turns) aren't re-corrected.
    msgs.push({ role: 'user', content: `[System: For the [Correction: ...] block, evaluate ONLY the student's newest message, quoted here: "${raw}". Every earlier student message has ALREADY been reviewed in previous turns — do NOT correct, re-correct, or even mention them. If this newest message alone has no real errors, omit the [Correction] block entirely.]` });

    const reply = await claude(msgs, S.engSysPrompt, 1000, null, { cache: true, ...CHAT_OPTS });

    // Parse optional [Correction: ...] — greedy match to final ]
    const corrRx = /\[Corrections?:\s*([\s\S]*?)\]?\s*$/i;
    const corrMatch = reply.match(corrRx);
    const clean = reply.replace(corrRx, '').trim();
    const correction = corrMatch ? corrMatch[1].replace(/\[\[([^\[\]|]+)\|[^\[\]]+\]\]/g, '$1').trim() : null;

    // Replace spinner
    S.engConvo.pop();
    S.engConvo.push({ role: 'assistant', content: clean, correction, _id: msgId() });
    updateEngChat();
    saveEngConvoToFavorite();
  } catch (e) {
    S.engConvo.pop();
    S.engConvo.push({ role: 'assistant', content: `Error: ${e.message}`, display: `<span style="color:var(--red)">${escHtml(e.message)}</span>`, _id: msgId() });
    updateEngChat();
  }

  const newSend = document.getElementById('sendBtn');
  if (newSend) newSend.disabled = false;
  const newInp = document.getElementById('chatIn');
  if (newInp) newInp.focus();
}

// ── English TTS ──────────────────────────────────────────────────────────

async function speakEnglish(rawText, btn, msgIdx) {
  // Normalize undefined → null so guards like (_currentMsgId !== msgIdx) work consistently
  if (msgIdx == null) msgIdx = null;
  // Toggle play if already loaded for this message
  if (msgIdx != null && _currentMsgId === msgIdx && _currentAudio) {
    if (_currentAudio.paused) {
      _currentAudio.play();
      const apBtn = document.querySelector(`.ap-btn[data-ap="${msgIdx}"]`);
      if (apBtn) { apBtn.innerHTML = IC.pause; apBtn.classList.add('playing'); }
      btn?.classList.add('speaking');
      updatePlayer(msgIdx);
    } else {
      _currentAudio.pause();
      const apBtn = document.querySelector(`.ap-btn[data-ap="${msgIdx}"]`);
      if (apBtn) { apBtn.innerHTML = IC.play; apBtn.classList.remove('playing'); }
      btn?.classList.remove('speaking');
    }
    return;
  }

  cancelSpeech();
  const text = stripMarkers(rawText);
  if (!text.trim()) return;
  _currentMsgId = msgIdx != null ? msgIdx : null;

  // ── Azure Speech (premium) ──
  if (window.SpeechSDK) {
    btn?.classList.add('speaking');
    try {
      const az = await fetch('/.netlify/functions/azure-token').then(r => r.json());
      if (az.error) throw new Error(az.error);
      const cfg = SpeechSDK.SpeechConfig.fromAuthorizationToken(az.token, az.region);
      const voiceName = S.engScenario?.voice || 'en-US-JennyNeural';
      const lang = voiceName.startsWith('en-GB') ? 'en-GB' : voiceName.startsWith('en-AU') ? 'en-AU' : 'en-US';
      cfg.speechSynthesisLanguage = lang;
      cfg.speechSynthesisVoiceName = voiceName;
      const speed = parseInt(localStorage.getItem('renshuu_speech_speed') || '100', 10);
      const offset = speed - 100;
      const rate = (offset >= 0 ? '+' : '') + offset + '%';
      const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}">
        <voice name="${voiceName}">
          <prosody rate="${rate}">${text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</prosody>
        </voice>
      </speak>`;
      const synth = new SpeechSDK.SpeechSynthesizer(cfg, null);
      _azureSynth = synth;
      const wordBounds = [];
      synth.wordBoundary = (s, e) => {
        wordBounds.push({ ms: e.audioOffset / 10000, text: e.text, ssmlOffset: e.textOffset, len: e.wordLength });
      };
      synth.speakSsmlAsync(ssml,
        result => {
          if (_currentMsgId !== msgIdx) { synth.close(); return; }
          if (result.reason === SpeechSDK.ResultReason.SynthesizingAudioCompleted && result.audioData) {
            const blob = new Blob([result.audioData], { type: 'audio/wav' });
            const audio = new Audio(URL.createObjectURL(blob));
            _currentAudio = audio;
            audio.onended = audio.onerror = () => {
              btn?.classList.remove('speaking');
              if (_wordMap) _wordMap.forEach(m => m.el.classList.remove('w-active'));
              if (msgIdx != null) {
                const apBtn = document.querySelector(`.ap-btn[data-ap="${msgIdx}"]`);
                if (apBtn) { apBtn.innerHTML = IC.play; apBtn.classList.remove('playing'); }
                updatePlayer(msgIdx);
              } else { _currentAudio = null; }
            };
            // Build word map for karaoke highlighting
            if (msgIdx != null && wordBounds.length) {
              let plainPos = 0;
              wordBounds.forEach(wb => {
                const wbText = wb.text.trim();
                const idx = text.indexOf(wbText, plainPos);
                if (idx !== -1) { wb.plainOffset = idx; wb.plainLen = wbText.length; plainPos = idx + wbText.length; }
                else {
                  const fallback = text.indexOf(wbText);
                  if (fallback !== -1) { wb.plainOffset = fallback; wb.plainLen = wbText.length; }
                  else { wb.plainOffset = plainPos; wb.plainLen = wbText.length; }
                }
              });
              _wordBounds = wordBounds;
              const msgBody = document.getElementById('ap-' + msgIdx)?.closest('.msg')?.querySelector('.msg-body');
              if (msgBody) _wordMap = buildWordMap(msgBody);
            }
            if (msgIdx != null) {
              const player = document.getElementById('ap-' + msgIdx);
              if (player) player.style.display = 'flex';
              const apBtn = document.querySelector(`.ap-btn[data-ap="${msgIdx}"]`);
              if (apBtn) { apBtn.innerHTML = IC.pause; apBtn.classList.add('playing'); }
            }
            audio.play();
            if (msgIdx != null) updatePlayer(msgIdx);
          } else { btn?.classList.remove('speaking'); }
          synth.close();
          _azureSynth = null;
        },
        err => {
          if (_currentMsgId !== msgIdx) { synth.close(); return; }
          console.warn('Azure English TTS failed, falling back to Web Speech:', err);
          synth.close(); _azureSynth = null;
          speakEnglishWebSpeech(text, btn);
        }
      );
    } catch (e) {
      console.warn('Azure English TTS error, falling back:', e);
      speakEnglishWebSpeech(text, btn);
    }
    return;
  }

  // ── Web Speech (fallback) ──
  speakEnglishWebSpeech(text, btn);
}

function speakEnglishWebSpeech(text, btn) {
  if (!window.speechSynthesis) return;
  const trySpeak = () => {
    const voices = speechSynthesis.getVoices();
    const engVoice =
      voices.find(v => v.lang === 'en-US' && v.localService) ||
      voices.find(v => v.lang.startsWith('en') && v.localService) ||
      voices.find(v => v.lang.startsWith('en'));
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = 'en-US';
    const speed = parseInt(localStorage.getItem('renshuu_speech_speed') || '100', 10);
    utt.rate = speed / 100;
    if (engVoice) utt.voice = engVoice;
    btn?.classList.add('speaking');
    utt.onend = utt.onerror = () => btn?.classList.remove('speaking');
    speechSynthesis.speak(utt);
  };
  if (speechSynthesis.getVoices().length) trySpeak();
  else { speechSynthesis.onvoiceschanged = () => { speechSynthesis.onvoiceschanged = null; trySpeak(); }; }
}

// ── English Grammar Breakdown (explained in Japanese) ────────────────────

async function breakdownEngMessage(msg, btn, mi) {
  // Toggle off if already shown
  if (msg.breakdown) {
    delete msg.breakdown;
    updateEngChat();
    return;
  }

  btn.classList.add('active');
  btn.innerHTML = IC.loader;

  const plain = stripMarkers(msg.content);
  try {
    const reply = await claude([
      { role: 'user', content: `以下の英語のメッセージを初中級レベルの日本人学習者向けに分析してください。

以下の形式を正確に使ってください（見出しもこの通りに）：

翻訳:
[自然な日本語訳]

分析:
[各文について以下の形式で:]

文: [英文]
意味: [日本語訳]
語彙: [重要な単語・表現（日本語で説明）、・で箇条書き]
文法: [文法ポイント（日本語で説明）、・で箇条書き]

簡潔にまとめてください。メッセージ:
${plain}` }
    ], 'あなたは英語教師です。日本語話者の生徒に向けて、英語の文法や表現を日本語でわかりやすく説明してください。', 1500, 'claude-haiku-4-5-20251001');

    const html = formatEngBreakdown(reply);
    msg.breakdown = html;
  } catch (err) {
    msg.breakdown = `<span style="color:var(--red)">エラー: ${escHtml(err.message)}</span>`;
  }

  const chatWin = document.getElementById('chatWin');
  if (chatWin) {
    chatWin.innerHTML = renderEngMessages();
    restoreAudioPlayer();
    const bdEl = chatWin.querySelector(`[data-mi="${mi}"]`)?.closest('.msg')?.querySelector('.msg-breakdown');
    if (bdEl) bdEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function formatEngBreakdown(text) {
  const clean = text.replace(/\*\*/g, '');
  const lines = clean.split('\n');
  const parts = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line === '---') continue;
    const stripped = line.replace(/^#{1,3}\s*/, '');
    if (/^翻訳:/i.test(stripped)) {
      const content = stripped.replace(/^翻訳:\s*/i, '').trim();
      parts.push(`<div class="bd-heading">翻訳</div>`);
      if (content) parts.push(`<div class="bd-item">${escHtml(content)}</div>`);
    } else if (/^分析:/i.test(stripped)) {
      parts.push(`<div class="bd-heading" style="margin-top:8px">分析</div>`);
    } else if (/^文:/i.test(stripped)) {
      parts.push(`<div class="bd-sentence">${escHtml(stripped.replace(/^文:\s*/i, ''))}</div>`);
    } else if (/^意味:/i.test(stripped)) {
      parts.push(`<div class="bd-meaning">${escHtml(stripped.replace(/^意味:\s*/i, ''))}</div>`);
    } else if (/^語彙:/i.test(stripped)) {
      const content = stripped.replace(/^語彙:\s*/i, '').trim();
      parts.push(`<div class="bd-label">語彙</div>`);
      if (content) parts.push(`<div class="bd-item">${escHtml(content)}</div>`);
    } else if (/^文法:/i.test(stripped)) {
      const content = stripped.replace(/^文法:\s*/i, '').trim();
      parts.push(`<div class="bd-label">文法</div>`);
      if (content) parts.push(`<div class="bd-item">${escHtml(content)}</div>`);
    } else {
      const bulletText = line.replace(/^[・•\-\*]\s*/, '');
      const last = parts.length - 1;
      if (last >= 0 && parts[last].includes('bd-item')) {
        parts[last] = parts[last].replace(/<\/div>$/, `<br>${escHtml(bulletText)}</div>`);
      } else {
        parts.push(`<div class="bd-item">${escHtml(bulletText)}</div>`);
      }
    }
  }
  return parts.join('');
}

// ── RPG WORLD ENGINE ─────────────────────────────────────────────────────────
// Sierra-style overworld: canvas-based, 320×200 virtual resolution scaled up
(function() {
  const VIRT_W = 320, VIRT_H = 200;
  const TILE = 8; // 8px tiles in virtual space
  const MAP_W = 80, MAP_H = 50; // map in tiles (640×400 pixels → scaled to 320×200)
  // But we render at 320×200 and let CSS scale

  // ── Player sprite (16×24 with walk frames) ──
  // 4 directions × 3 frames (stand, walk1, walk2)
  // Encoded as pixel rows: S=skin, H=hair, B=shirt(blue), P=pants, s=shoe, .=transparent
  // ── Player sprite — dark hair, glasses, stubble, charcoal blazer ──
  // G=glasses frame, J=stubble/jaw, B=blazer, b=black shirt
  const PLAYER_FRAMES = {
    down: [
      [
        '......HHHH......',
        '....HHHHHHHHH...',
        '....HSSSSSSH....',
        '....HSGGSGGSH...',
        '....HGEEGGEGH...',
        '....HGSSGSSGH...',
        '....HSSSSnSSH...',
        '....HJJJJJJH....',
        '....HJJmmJJH....',
        '....HJJJJJJH....',
        '.....JJJJJJ.....',
        '....BBbbbbBB....',
        '....BBBBBBBB....',
        '...BBBBBBBBBB...',
        '...BBBBBBBBBB...',
        '....BBBBBBBB....',
        '....BBbbbbBB....',
        '....PPPPPPPP....',
        '....PPPPPPPP....',
        '....PPPPPPPP....',
        '....PP....PP....',
        '....PP....PP....',
        '...sss...sss....',
        '...sss...sss....',
      ],
      [
        '......HHHH......',
        '....HHHHHHHHH...',
        '....HSSSSSSH....',
        '....HSGGSGGSH...',
        '....HGEEGGEGH...',
        '....HGSSGSSGH...',
        '....HSSSSnSSH...',
        '....HJJJJJJH....',
        '....HJJmmJJH....',
        '....HJJJJJJH....',
        '.....JJJJJJ.....',
        '....BBbbbbBB....',
        '....BBBBBBBB....',
        '...BBBBBBBBBB...',
        '...BBBBBBBBBB...',
        '....BBBBBBBB....',
        '....BBbbbbBB....',
        '....PPPPPPPP....',
        '...PPP....PP....',
        '..PPP.....PP....',
        '..PP......PP....',
        '..sss.....PP....',
        '..sss....sss....',
        '.........sss....',
      ],
      [
        '......HHHH......',
        '....HHHHHHHHH...',
        '....HSSSSSSH....',
        '....HSGGSGGSH...',
        '....HGEEGGEGH...',
        '....HGSSGSSGH...',
        '....HSSSSnSSH...',
        '....HJJJJJJH....',
        '....HJJmmJJH....',
        '....HJJJJJJH....',
        '.....JJJJJJ.....',
        '....BBbbbbBB....',
        '....BBBBBBBB....',
        '...BBBBBBBBBB...',
        '...BBBBBBBBBB...',
        '....BBBBBBBB....',
        '....BBbbbbBB....',
        '....PPPPPPPP....',
        '....PP....PPP...',
        '....PP.....PPP..',
        '....PP......PP..',
        '....PP.....sss..',
        '....sss....sss..',
        '....sss.........',
      ],
    ],
    up: [
      [
        '......HHHH......',
        '....HHHHHHHHH...',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '.....HHHHHH.....',
        '....BBBBBBBB....',
        '....BBBBBBBB....',
        '...BBBBBBBBBB...',
        '...BBBBBBBBBB...',
        '....BBBBBBBB....',
        '....BBBBBBBB....',
        '....PPPPPPPP....',
        '....PPPPPPPP....',
        '....PPPPPPPP....',
        '....PP....PP....',
        '....PP....PP....',
        '...sss...sss....',
        '...sss...sss....',
      ],
      [
        '......HHHH......',
        '....HHHHHHHHH...',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '.....HHHHHH.....',
        '....BBBBBBBB....',
        '....BBBBBBBB....',
        '...BBBBBBBBBB...',
        '...BBBBBBBBBB...',
        '....BBBBBBBB....',
        '....BBBBBBBB....',
        '....PPPPPPPP....',
        '...PPP....PP....',
        '..PPP.....PP....',
        '..PP......PP....',
        '..sss.....PP....',
        '..sss....sss....',
        '.........sss....',
      ],
      [
        '......HHHH......',
        '....HHHHHHHHH...',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '.....HHHHHH.....',
        '....BBBBBBBB....',
        '....BBBBBBBB....',
        '...BBBBBBBBBB...',
        '...BBBBBBBBBB...',
        '....BBBBBBBB....',
        '....BBBBBBBB....',
        '....PPPPPPPP....',
        '....PP....PPP...',
        '....PP.....PPP..',
        '....PP......PP..',
        '....PP.....sss..',
        '....sss....sss..',
        '....sss.........',
      ],
    ],
    left: [
      [
        '......HHHH......',
        '....HHHHHHHH....',
        '....HSSSGHH.....',
        '....HSSSSGH.....',
        '....HGEESGH.....',
        '....HG.SSGH.....',
        '....HSSSnSH.....',
        '....HJJJJH......',
        '....HJmJJH......',
        '....HJJJJH......',
        '....JJJJJJ......',
        '....bBBBBBB.....',
        '....BBBBBBB.....',
        '...BBBBBBBBB....',
        '...BBBBBBBBB....',
        '....BBBBBBB.....',
        '....BBBBBBB.....',
        '....PPPPPPP.....',
        '....PPPPPPP.....',
        '....PPPPPPP.....',
        '....PPP.PPP.....',
        '....PPP.PPP.....',
        '...sss..sss.....',
        '...sss..sss.....',
      ],
      [
        '......HHHH......',
        '....HHHHHHHH....',
        '....HSSSGHH.....',
        '....HSSSSGH.....',
        '....HGEESGH.....',
        '....HG.SSGH.....',
        '....HSSSnSH.....',
        '....HJJJJH......',
        '....HJmJJH......',
        '....HJJJJH......',
        '....JJJJJJ......',
        '....bBBBBBB.....',
        '....BBBBBBB.....',
        '...BBBBBBBBB....',
        '...BBBBBBBBB....',
        '....BBBBBBB.....',
        '....BBBBBBB.....',
        '...PPPPPPPP.....',
        '..PPPPPPPP......',
        '..PPPP.PPP......',
        '..sss..PPP......',
        '..sss..sss......',
        '.......sss......',
        '................',
      ],
      [
        '......HHHH......',
        '....HHHHHHHH....',
        '....HSSSGHH.....',
        '....HSSSSGH.....',
        '....HGEESGH.....',
        '....HG.SSGH.....',
        '....HSSSnSH.....',
        '....HJJJJH......',
        '....HJmJJH......',
        '....HJJJJH......',
        '....JJJJJJ......',
        '....bBBBBBB.....',
        '....BBBBBBB.....',
        '...BBBBBBBBB....',
        '...BBBBBBBBB....',
        '....BBBBBBB.....',
        '....BBBBBBB.....',
        '....PPPPPPPP....',
        '....PPPPPPPP....',
        '....PPP.PPPP....',
        '....PPP..sss....',
        '....sss..sss....',
        '....sss.........',
        '................',
      ],
    ],
    right: [
      [
        '......HHHH......',
        '......HHHHHHHH..',
        '.....HHGSSSSH...',
        '.....HGSSSSH....',
        '.....HGSEEGH....',
        '.....HGSS.GH....',
        '.....HSnSSSH....',
        '......HJJJJH....',
        '......HJJmJH....',
        '......HJJJJH....',
        '......JJJJJJ....',
        '.....BBBBBBb....',
        '.....BBBBBBB....',
        '....BBBBBBBBB...',
        '....BBBBBBBBB...',
        '.....BBBBBBB....',
        '.....BBBBBBB....',
        '.....PPPPPPP....',
        '.....PPPPPPP....',
        '.....PPPPPPP....',
        '.....PPP.PPP....',
        '.....PPP.PPP....',
        '.....sss..sss...',
        '.....sss..sss...',
      ],
      [
        '......HHHH......',
        '......HHHHHHHH..',
        '.....HHGSSSSH...',
        '.....HGSSSSH....',
        '.....HGSEEGH....',
        '.....HGSS.GH....',
        '.....HSnSSSH....',
        '......HJJJJH....',
        '......HJJmJH....',
        '......HJJJJH....',
        '......JJJJJJ....',
        '.....BBBBBBb....',
        '.....BBBBBBB....',
        '....BBBBBBBBB...',
        '....BBBBBBBBB...',
        '.....BBBBBBB....',
        '.....BBBBBBB....',
        '.....PPPPPPPP...',
        '......PPPPPPPP..',
        '......PPP.PPPP..',
        '......PPP..sss..',
        '......sss..sss..',
        '.......sss......',
        '................',
      ],
      [
        '......HHHH......',
        '......HHHHHHHH..',
        '.....HHGSSSSH...',
        '.....HGSSSSH....',
        '.....HGSEEGH....',
        '.....HGSS.GH....',
        '.....HSnSSSH....',
        '......HJJJJH....',
        '......HJJmJH....',
        '......HJJJJH....',
        '......JJJJJJ....',
        '.....BBBBBBb....',
        '.....BBBBBBB....',
        '....BBBBBBBBB...',
        '....BBBBBBBBB...',
        '.....BBBBBBB....',
        '.....BBBBBBB....',
        '....PPPPPPPP....',
        '....PPPPPPPP....',
        '....PPPP.PPP....',
        '....sss..PPP....',
        '....sss..sss....',
        '.........sss....',
        '................',
      ],
    ],
  };

  const PLAYER_COLORS = {
    '.': null,
    'S': '#E8C098',   // fair skin
    'H': '#2A1808',   // dark brown hair
    'G': '#6B4226',   // tortoiseshell glasses
    'E': '#1A0800',   // eyes
    'n': '#C88860',   // nose
    'm': '#8B4040',   // mouth
    'J': '#C8A070',   // stubble/jaw
    'B': '#3A3A42',   // charcoal blazer
    'b': '#1A1A22',   // black shirt
    'P': '#2A2A3A',   // dark pants
    's': '#1A1A1A',   // black shoes
  };

  // ── World layout (320×200 virtual) ──
  // Each zone is one screen: a row of storefronts on the far side of a pedestrian
  // shotengai, viewed head-on. Actors scale with Y to fake depth (Sierra SCI style).
  // Walking off the right edge generates the next street from the scenario pool.
  const FACADE_BASE = 112;
  const WALK_TOP = 117;
  const NPC_Y = 125;
  const SHOPS_PER_ZONE = 4;
  const SHOP_SLOTS = [{ x: 6, w: 70 }, { x: 85, w: 70 }, { x: 165, w: 70 }, { x: 244, w: 70 }];
  const GAP_XS = [80, 160, 240];
  const VP = { x: 160, y: 40 };
  const SHELF = ['#D84040', '#F0C030', '#3A8AD8', '#48A848', '#E8E8E8', '#E07830'];

  function depthScale(y) {
    const t = (Math.max(WALK_TOP, Math.min(198, y)) - WALK_TOP) / (198 - WALK_TOP);
    return 0.8 + t * 0.5;
  }

  function mulberry32(a) {
    return function() {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const c = v => Math.max(0, Math.min(255, v + amt));
    return '#' + [c(n >> 16), c((n >> 8) & 255), c(n & 255)].map(v => v.toString(16).padStart(2, '0')).join('');
  }

  function px(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }
  function dither(g, x, y, w, h, c) {
    g.fillStyle = c;
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x + ((x + yy) & 1); xx < x + w; xx += 2) g.fillRect(xx, yy, 1, 1);
  }
  function speckle(g, x, y, w, h, c, rand, density) {
    g.fillStyle = c;
    const n = Math.round(w * h * density);
    for (let i = 0; i < n; i++) g.fillRect(x + Math.floor(rand() * w), y + Math.floor(rand() * h), 1, 1);
  }

  // ── Street themes ──
  const THEMES = {
    shotengai:  { backdrop: 'city',      pave: ['#A89A84', '#988A74'], front: 'rail', lanterns: true },
    sakura:     { backdrop: 'mountains', pave: ['#AE9E8A', '#9E8E7A'], front: 'sakura', petals: true },
    shrine:     { backdrop: 'pagoda',    pave: ['#A8A294', '#989284'], front: 'stone' },
    market:     { backdrop: 'city',      pave: ['#9A8C7A', '#8A7C6A'], front: 'bikes', lanterns: true },
    harbor:     { backdrop: 'sea',       pave: ['#9A9890', '#8A8880'], front: 'water' },
    shitamachi: { backdrop: 'city',      pave: ['#A49480', '#948470'], front: 'plants' },
    student:    { backdrop: 'city',      pave: ['#A4A29A', '#94928A'], front: 'bikes' },
    onsen:      { backdrop: 'mountains', pave: ['#A89888', '#988878'], front: 'stone', lanterns: true, vents: true },
    alley:      { backdrop: 'city',      pave: ['#8A8074', '#7A7064'], front: 'plants' },
  };
  const STREETS = [
    { name: '桜通り — Sakura Street', theme: 'sakura' },
    { name: '神社通り — Shrine Avenue', theme: 'shrine' },
    { name: '夜市 — Night Market', theme: 'market' },
    { name: '港町 — Harbor District', theme: 'harbor' },
    { name: '下町 — Shitamachi', theme: 'shitamachi' },
    { name: '学生街 — Student Quarter', theme: 'student' },
    { name: '温泉通り — Onsen Road', theme: 'onsen' },
    { name: '商店街 — Shopping Arcade', theme: 'market' },
    { name: '裏路地 — Back Alley', theme: 'alley' },
    { name: '祭り通り — Festival Lane', theme: 'market' },
  ];

  // ── Storefront styles (keyed by inferBackground() + a few specials) ──
  const SHOP_STYLES = {
    restaurant: { wall: '#6A4428', wall2: '#5A3820', roof: 'kawara', front: 'noren', noren: '#2A3A6A', lanterns: '#C83020', sign: '#2A1A10', signText: '#F0E0C0', steam: true },
    bathhouse:  { wall: '#E8E0D0', wall2: '#5A4030', roof: 'kawara', front: 'noren', noren: '#2A4A8A', noren2: '#B83040', chimney: true, sign: '#3A2A1A', signText: '#F0E0C0' },
    cafe:       { wall: '#E8D8B8', roof: 'flat', front: 'window', awning: ['#2E6A4A', '#E8E0D0'], sign: '#2E4A3A', signText: '#F0E8D0' },
    shop:       { wall: '#D8C8A0', roof: 'flat', front: 'window', awning: ['#B83030', '#F0E8E0'], sign: '#F0E8D8', signText: '#2A2018' },
    night:      { wall: '#3A3448', roof: 'flat', front: 'glass', glass: '#5A4A6A', neon: ['#FF4AA0', '#4AE0FF', '#FFE04A'], sign: '#1A1420', signText: '#FF9AD0' },
    konbini:    { wall: '#F0F0EC', roof: 'flat', front: 'glass', glass: '#E8F2F0', bright: true, stripes: ['#2A6AC8', '#3AA858', '#F08A2A'], sign: '#FFFFFF', signText: '#2A4A8A' },
    temple:     { wall: '#ECE6D4', wall2: '#5A3A22', roof: 'temple', front: 'gate', lanterns: '#E8D8B0', sign: '#2A1A10', signText: '#F0D890' },
    office:     { wall: '#9AA0A8', roof: 'flat', front: 'glass', grid: true, sign: '#2A3040', signText: '#E0E8F0' },
    park:       { park: true, sign: '#5A3A22', signText: '#F0E0C0' },
    festival:   { roof: 'stall', awning: ['#C82828', '#F0F0F0'], lanterns: '#E84020', sign: '#2A1A10', signText: '#FFE080' },
    waterfront: { wall: '#7A8A90', wall2: '#5A4A3A', roof: 'kawara', front: 'noren', noren: '#2A5A8A', crates: true, sign: '#2A3A4A', signText: '#F0F0E0' },
    train:      { wall: '#C8C0B0', roof: 'flat', front: 'glass', canopy: '#4A5A6A', sign: '#1A4A8A', signText: '#FFFFFF' },
    taxi:       { wall: '#B8B0A0', roof: 'flat', front: 'glass', sign: '#E8C030', signText: '#1A1A1A' },
    dojo:       { wall: '#F0E8D8', wall2: '#5A3A22', roof: 'kawara', front: 'sliding', sign: '#3A2414', signText: '#F0E0C0' },
    mountain:   { wall: '#6A4A2A', wall2: '#4A321A', roof: 'thatch', front: 'sliding', sign: '#3A2414', signText: '#F0E0C0' },
    street:     { wall: '#C8B490', wall2: '#5A4030', roof: 'kawara', front: 'sliding', sign: '#3A2A18', signText: '#F0E0C0' },
  };

  function shopStyle(sc) {
    const t = `${sc.id || ''} ${sc.en || ''} ${sc.jp || ''}`.toLowerCase();
    if (/konbini|convenience|コンビニ/.test(t)) return 'konbini';
    if (/love.?hotel|ラブホ/.test(t)) return 'night';
    const bg = inferBackground(sc);
    return SHOP_STYLES[bg] ? bg : 'street';
  }

  // ── Full-body NPC looks (mirrors CHAR_SPRITES_HD archetypes) ──
  const NPC_LOOKS = {
    exec_man:     { skin: 'fair',   hair: 'grey',      style: 'short',     outfit: 'navy',         pants: '#22283A' },
    salaryman:    { skin: 'medium', hair: 'black',     style: 'short',     outfit: 'blue',         pants: '#1E2433' },
    student_boy:  { skin: 'light',  hair: 'darkbrown', style: 'messy',     outfit: 'hoodie_green', pants: '#3A4A6A' },
    office_woman: { skin: 'fair',   hair: 'black',     style: 'long',      outfit: 'maroon',       skirt: '#2A2030' },
    student_girl: { skin: 'light',  hair: 'brown',     style: 'twintails', outfit: 'purple',       skirt: '#2A3A5A' },
    elder_man:    { skin: 'tan',    hair: 'white',     style: 'bald',      outfit: 'cardigan_tan', pants: '#4A4038', glasses: true },
    elder_woman:  { skin: 'fair',   hair: 'grey',      style: 'bun',       outfit: 'kimono_teal',  skirt: '#194A46', long: true },
    burly_man:    { skin: 'deep',   hair: 'black',     style: 'buzz',      outfit: 'work_orange',  pants: '#3A3A40', beard: true },
    cool_woman:   { skin: 'tan',    hair: 'blonde',    style: 'bob',       outfit: 'teal',         pants: '#1A1A22' },
    child:        { skin: 'light',  hair: 'brown',     style: 'bowl',      outfit: 'tee_orange',   pants: '#3A5A8A', child: true },
  };
  const HATS = {
    chef_hat: { c: '#F4F4F0', tall: 2 }, police_cap: { c: '#1A2A6A' }, fishing_hat: { c: '#A89868', wide: true },
    taxi_cap: { c: '#2A2A3A' }, top_hat: { c: '#1A1A1A', tall: 3, wide: true }, hard_hat: { c: '#E8C020' },
    beret: { c: '#A02828' }, beanie: { c: '#C84848' }, baseball_cap: { c: '#2A5AA8' }, wide_hat: { c: '#D8C080', wide: true },
  };

  // ── RPG Game State ──
  const rpg = {
    active: false,
    canvas: null,
    ctx: null,
    player: { x: 160, y: 150, dir: 'down', walking: false, speed: 1.1 },
    keys: {},
    walkDist: 0,
    nearNpc: null,
    inDialogue: false,
    showingDesc: false,
    descNpc: null,
    dialogueState: null,
    score: 0,
    zoneIdx: 0,
    zones: {},
    speedMultiplier: 1,
    path: null,
    pending: null,
    doorArmed: true,
    entering: false,
    cursorMode: 'walk',
    hover: null,
    timeOverride: null,
    walkers: [],
    particles: [],
    view: null,
    labelZone: null,
    npcTag: null,
    lastT: 0,
  };

  // ── Sprites: player + full-body NPCs built from the same 16×24 template ──
  function rowsToCanvas(rows, pal) {
    const c = document.createElement('canvas');
    c.width = rows[0].length; c.height = rows.length;
    const g = c.getContext('2d');
    rows.forEach((row, y) => [...row].forEach((ch, x) => {
      const col = pal[ch];
      if (col) { g.fillStyle = col; g.fillRect(x, y, 1, 1); }
    }));
    return c;
  }

  function buildPlayerSprites() {
    const set = {};
    for (const dir in PLAYER_FRAMES) set[dir] = PLAYER_FRAMES[dir].map(f => rowsToCanvas(f, PLAYER_COLORS));
    return set;
  }

  function styleRows(frame, look, hat, dir, blink) {
    let g = frame.map(r => [...r].map(ch => {
      if (ch === 'G') return look.glasses ? 'G' : 'S';
      if (ch === 'J') return look.beard ? 'H' : 'S';
      if (ch === 'E' && blink) return 'S';
      return ch;
    }));
    const set = (x, y, v, only) => {
      const r = g[y];
      if (r && x >= 0 && x < r.length && (!only || only.includes(r[x]))) r[x] = v;
    };
    const back = dir === 'left' ? [10, 11] : [4, 5];
    switch (look.style) {
      case 'bald':
        for (let y = 0; y < (dir === 'up' ? 6 : 2); y++) g[y] = g[y].map(ch => ch === 'H' ? 'S' : ch);
        break;
      case 'long': case 'bob': {
        const end = look.style === 'long' ? 14 : 10;
        for (let y = 2; y <= end; y++) {
          if (dir === 'down') {
            set(3, y, 'H', '.'); set(12, y, 'H', '.');
            if (y >= 10) { set(4, y, 'H', '.B'); set(11, y, 'H', '.B'); }
          } else if (dir === 'up') {
            for (let x = 3; x <= 12; x++) set(x, y, 'H', '.Bb');
          } else back.forEach(x => set(x, y, 'H', '.Bb'));
        }
        break;
      }
      case 'twintails':
        for (let y = 3; y <= 10; y++) {
          if (dir === 'down' || dir === 'up') [2, 3, 12, 13].forEach(x => set(x, y, 'H', '.'));
          else set(dir === 'left' ? 12 : 3, y, 'H', '.');
        }
        break;
      case 'messy': set(5, 0, 'H', '.'); set(10, 0, 'H', '.'); set(3, 1, 'H', '.'); break;
      case 'bowl': if (dir === 'down') for (let x = 5; x <= 10; x++) set(x, 2, 'H'); break;
    }
    if (look.skirt) {
      for (let y = 17; y <= 19; y++) g[y] = g[y].map(ch => ch === 'P' ? 'L' : ch);
      for (let y = 20; y < g.length; y++) {
        g[y] = g[y].map(ch => ch === 'P' ? (look.long ? 'L' : 'S') : ch);
        if (look.long) {
          const r = g[y], a = r.findIndex(c => c !== '.'), b = r.length - 1 - [...r].reverse().findIndex(c => c !== '.');
          if (a >= 0) for (let x = a; x <= b; x++) if (r[x] === '.') r[x] = 'L';
        }
      }
    }
    if (look.child) g = g.filter((_, y) => y !== 12 && y !== 15 && y !== 18);
    if (hat) {
      for (let y = 0; y < 2; y++) g[y] = g[y].map(ch => ch === 'H' || ch === 'S' ? 'K' : ch);
      if (hat.wide) for (let x = 2; x <= 13; x++) set(x, 1, 'K');
      for (let i = 0; i < (hat.tall || 0); i++) g.unshift([...(hat.tall >= 3 ? '......KKKK......' : '.....KKKKKK.....')]);
    } else if (look.style === 'bun') g.unshift([...'.......HH.......']);
    return g.map(r => r.join(''));
  }

  const spriteCache = {};
  function spriteSet(key, look, hat) {
    if (spriteCache[key]) return spriteCache[key];
    const sk = SKIN[look.skin] || SKIN.fair, hr = HAIR[look.hair] || HAIR.black, of = OUTFIT[look.outfit] || OUTFIT.blue;
    const pal = {
      '.': null, S: sk.b, n: sk.s, m: '#9A4A40', E: '#1A0E08', H: hr.b, G: '#2A2A2A',
      B: of.b, b: of.s, P: look.pants || '#2A2A34', L: look.skirt || of.s, s: '#1E1612', K: hat ? hat.c : '#FFFFFF',
    };
    const set = {};
    for (const dir of ['down', 'up', 'left', 'right']) {
      set[dir] = PLAYER_FRAMES[dir].map(f => rowsToCanvas(styleRows(f, look, hat, dir, false), pal));
      set[dir + '_blink'] = rowsToCanvas(styleRows(PLAYER_FRAMES[dir][0], look, hat, dir, true), pal);
    }
    return spriteCache[key] = set;
  }

  function npcSprites(sc) {
    const type = VOICE_SPRITE_MAP[sc.voice] || 'salaryman';
    let look = NPC_LOOKS[type] || NPC_LOOKS.salaryman;
    const acc = inferAccessory(sc);
    if (acc === 'tonsure') look = { ...look, style: 'bald' };
    if (acc === 'sunglasses') look = { ...look, glasses: true };
    return spriteSet(type + '|' + (acc || ''), look, HATS[acc] || null);
  }

  function npcName(sc) {
    // Only use the part before the first comma if it looks like a name, never a description
    if (sc.char) {
      const before = sc.char.split(',')[0].trim();
      if (before.length <= 18 && !/^(A|An|The) /.test(before)) return before;
    }
    return sc.jp;
  }

  // ── Zone generation ──
  const FAV_DEFAULTS = ['ramen_ichi', 'sento', 'konbini3', 'temple', 'kissa', 'furuhon', 'izakaya', 'hanami'];
  function favZoneCount() { return Math.max(1, Math.ceil(S.favorites.length / SHOPS_PER_ZONE)); }

  function usedScenarioIds() {
    const used = new Set();
    Object.values(rpg.zones).forEach(z => z.shops.forEach(s => used.add(s.sc.id)));
    return used;
  }

  function zonePlan(idx) {
    const favIds = new Set(S.favorites.map(f => f.id));
    const fzc = favZoneCount();
    const used = usedScenarioIds();
    if (idx < fzc) {
      const list = S.favorites.slice(idx * SHOPS_PER_ZONE, (idx + 1) * SHOPS_PER_ZONE);
      FAV_DEFAULTS.map(id => SCENARIO_POOL.find(s => s.id === id))
        .filter(s => s && !favIds.has(s.id) && !used.has(s.id))
        .forEach(s => { if (list.length < SHOPS_PER_ZONE) list.push(s); });
      const name = idx === 0 ? '★ お気に入り通り — Favorites Street' : `★ お気に入り通り ${idx + 1} — Favorites Street`;
      return { list, favIds, street: { name, theme: 'shotengai' } };
    }
    const byId = new Map();
    [...SCENARIO_POOL, ...S.scenarios].forEach(s => { if (!byId.has(s.id)) byId.set(s.id, s); });
    let pool = [...byId.values()].filter(s => !used.has(s.id) && !favIds.has(s.id));
    if (!pool.length) pool = [...byId.values()].filter(s => !favIds.has(s.id));
    const n = idx - fzc;
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.abs((idx * 7919 + i * 31) % (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return { list: pool.slice(0, SHOPS_PER_ZONE), favIds, street: STREETS[n % STREETS.length] };
  }

  function buildZone(idx) {
    const { list, favIds, street } = zonePlan(idx);
    const theme = THEMES[street.theme] || THEMES.shotengai;
    const rand = mulberry32(idx * 9973 + 17);
    const zone = {
      idx, name: street.name, theme, shops: [], npcs: [], props: [],
      fx: [], lights: [], steamSrc: [], stars: [], petals: !!theme.petals, water: theme.front === 'water',
      walkBot: theme.front === 'water' ? 183 : 196, bg: null, control: null,
    };
    list.forEach((sc, i) => {
      const slot = SHOP_SLOTS[i];
      const style = shopStyle(sc);
      const flip = (i + idx) % 2 === 1;
      const doorW = style === 'temple' ? 18 : 14;
      const doorX = flip ? slot.x + slot.w - 14 - doorW : slot.x + 14;
      const h = style === 'festival' ? 46 : style === 'park' ? 40
        : style === 'office' ? 74 + Math.floor(rand() * 10) : 54 + Math.floor(rand() * 16);
      const shop = {
        sc, style, isFav: favIds.has(sc.id), x: slot.x, w: slot.w, top: FACADE_BASE - h, label: sc.jp,
        heart: /love.?hotel|ラブホ/i.test(`${sc.id} ${sc.en} ${sc.jp}`),
        door: { x: doorX, y: FACADE_BASE - 20, w: doorW, h: 20 },
        sign: style === 'festival'
          ? { x: slot.x + 8, y: FACADE_BASE - 46, w: slot.w - 16, h: 9 }
          : style === 'park'
            ? { x: slot.x + 10, y: FACADE_BASE - 21, w: slot.w - 20, h: 9 }
            : { x: slot.x + 3, y: FACADE_BASE - 34, w: slot.w - 6, h: 9 },
      };
      zone.shops.push(shop);
      zone.npcs.push({
        sc, scenarioId: sc.id, shop, x: flip ? slot.x + 18 : slot.x + slot.w - 18, y: NPC_Y,
        dir: 'down', lookDir: 'down', isFav: shop.isFav, label: npcName(sc), sprites: npcSprites(sc),
        nextBlink: 0, blinkUntil: 0, nextLook: 0,
      });
    });
    buildProps(zone, rand);
    buildControl(zone);
    return zone;
  }

  function getZone(idx) {
    if (!rpg.zones[idx]) rpg.zones[idx] = buildZone(idx);
    return rpg.zones[idx];
  }
  function currentZone() { return getZone(rpg.zoneIdx); }

  // ── Props: static sprites with a baseline for depth sorting ──
  const propCache = {};
  function propImage(key, w, h, paint) {
    if (propCache[key]) return propCache[key];
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    paint(c.getContext('2d'));
    return propCache[key] = c;
  }

  function makeProp(kind, x, y, rand) {
    const p = { kind, x, y, lights: [] };
    switch (kind) {
      case 'pole':
        p.img = propImage('pole', 12, 104, g => {
          px(g, 5, 2, 2, 102, '#5E5248'); px(g, 6, 2, 1, 102, '#7A6C60');
          px(g, 0, 6, 12, 2, '#4A4038'); px(g, 1, 4, 1, 2, '#D8D8D0'); px(g, 10, 4, 1, 2, '#D8D8D0');
          px(g, 7, 22, 4, 8, '#8A8E90'); px(g, 7, 22, 4, 1, '#A8ACAE');
          for (let yy = 40; yy < 96; yy += 8) px(g, (yy / 8) % 2 ? 4 : 7, yy, 1, 1, '#3A3028');
          px(g, 4, 70, 4, 6, '#E8E0C8'); px(g, 5, 72, 2, 1, '#3A6AA8');
        });
        p.ox = -6; p.oy = -104;
        p.block = { x: x - 2, y: y - 2, w: 4, h: 3 };
        p.look = ['電柱 (denchū)', 'A utility pole, tangled with wires. Very Japanese.'];
        break;
      case 'vending': {
        const body = ['#D83A30', '#2A5AB8', '#E8E8E0'][Math.floor(rand() * 3)];
        p.img = propImage('vending' + body, 10, 20, g => {
          px(g, 0, 0, 10, 20, body); px(g, 0, 0, 10, 1, shade(body, 30));
          px(g, 1, 2, 8, 8, '#CFE4F0');
          for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) px(g, 2 + k * 2, 3 + r * 3, 1, 2, SHELF[(r * 4 + k) % SHELF.length]);
          px(g, 1, 11, 8, 1, '#F0E060'); px(g, 2, 14, 6, 3, '#1A1A1A'); px(g, 1, 18, 8, 2, shade(body, -40));
        });
        p.ox = -5; p.oy = -20;
        p.block = { x: x - 5, y: y - 3, w: 10, h: 4 };
        p.look = ['自動販売機 (jidōhanbaiki)', 'Hot and cold drinks for ¥130. Japan has over four million of these.'];
        p.lights.push({ type: 'glow', x, y: y - 14, r: 12, c: '#C8E8FF' });
        break;
      }
      case 'lamp':
        p.img = propImage('lamp', 8, 34, g => {
          px(g, 3, 4, 2, 30, '#3A3E44'); px(g, 3, 4, 1, 30, '#5A5E66');
          px(g, 1, 2, 6, 2, '#2A2E34'); px(g, 1, 4, 6, 2, '#E8E4C8'); px(g, 2, 31, 4, 3, '#2A2E34');
        });
        p.ox = -4; p.oy = -34;
        p.block = { x: x - 2, y: y - 2, w: 4, h: 3 };
        p.look = ['街灯 (gaitō)', 'A street lamp. Moths will gather here tonight.'];
        p.lights.push({ type: 'glow', x, y: y - 29, r: 16, c: '#FFE0A0' }, { type: 'pool', x, y, r: 18, c: '#FFE0A0' });
        break;
      case 'rail':
        p.img = propImage('rail', 40, 8, g => {
          px(g, 0, 2, 2, 6, '#8A8E92'); px(g, 38, 2, 2, 6, '#8A8E92');
          px(g, 0, 1, 40, 2, '#E8ECEC'); px(g, 0, 3, 40, 1, '#A8ACAC'); px(g, 0, 5, 40, 1, '#C8CCCC');
        });
        p.ox = -20; p.oy = -8;
        p.block = { x: x - 20, y: y - 3, w: 40, h: 4 };
        p.look = ['ガードレール', 'A guard rail, freshly painted.'];
        break;
      case 'sakura':
        p.img = propImage('sakura', 44, 48, g => {
          px(g, 20, 26, 4, 22, '#5A3A28'); px(g, 21, 26, 1, 22, '#7A5238');
          px(g, 15, 24, 5, 2, '#5A3A28'); px(g, 24, 22, 6, 2, '#5A3A28');
          [[22, 14, 13], [10, 19, 9], [34, 19, 9], [15, 8, 8], [29, 8, 8]].forEach(([cx, cy, r]) => blob(g, cx, cy, r, ['#F0A8C0', '#D888A8', '#FCD0DC']));
        });
        p.ox = -22; p.oy = -48;
        p.block = { x: x - 2, y: y - 3, w: 4, h: 3 };
        p.look = ['桜 (sakura)', 'A cherry tree in full bloom. Petals drift on the breeze.'];
        break;
      case 'toro':
        p.img = propImage('toro', 12, 22, g => {
          px(g, 5, 0, 2, 1, '#9A9A94'); px(g, 2, 1, 8, 2, '#9A9A94'); px(g, 0, 3, 12, 3, '#8A8A84');
          px(g, 3, 6, 6, 5, '#7A7A74'); px(g, 4, 7, 4, 3, '#2A2A28');
          px(g, 2, 11, 8, 2, '#8A8A84'); px(g, 4, 13, 4, 6, '#7A7A74'); px(g, 1, 19, 10, 3, '#8A8A84');
        });
        p.ox = -6; p.oy = -22;
        p.block = { x: x - 5, y: y - 3, w: 10, h: 4 };
        p.look = ['灯籠 (tōrō)', 'A stone lantern, mossy at the base.'];
        p.lights.push({ type: 'glow', x, y: y - 13, r: 10, c: '#FFC870' });
        break;
      case 'plant': {
        const leaf = ['#3A7A3A', '#4A8A2A', '#2A6A4A'][Math.floor(rand() * 3)];
        p.img = propImage('plant' + leaf, 9, 12, g => {
          px(g, 1, 7, 7, 5, '#B05A3A'); px(g, 0, 7, 9, 1, '#C86A48');
          blob(g, 4, 4, 3, [leaf, shade(leaf, -25), shade(leaf, 30)]);
        });
        p.ox = -4; p.oy = -12;
        p.block = { x: x - 4, y: y - 3, w: 8, h: 3 };
        p.look = ['植木鉢 (uekibachi)', 'Potted plants, carefully tended by someone in the neighbourhood.'];
        break;
      }
      case 'bike': {
        const frame = ['#C83A3A', '#3A6AC8', '#E8E8E0', '#3A9A5A'][Math.floor(rand() * 4)];
        p.img = propImage('bike' + frame, 16, 10, g => {
          [[0, 2], [8, 2]].forEach(([ox, oy]) => {
            px(g, ox + 1, oy + 1, 6, 1, '#2A2A2A'); px(g, ox + 1, oy + 7, 6, 1, '#2A2A2A');
            px(g, ox, oy + 2, 1, 5, '#2A2A2A'); px(g, ox + 7, oy + 2, 1, 5, '#2A2A2A');
          });
          px(g, 4, 6, 8, 1, frame); px(g, 7, 2, 1, 5, frame); px(g, 11, 2, 1, 5, frame);
          px(g, 6, 1, 3, 1, '#1A1A1A'); px(g, 10, 1, 3, 1, '#4A4A4A'); px(g, 12, 2, 4, 3, '#A8A8A8');
        });
        p.ox = -8; p.oy = -10;
        p.block = { x: x - 7, y: y - 2, w: 14, h: 3 };
        p.look = ['自転車 (jitensha)', 'A mamachari with a front basket. Nobody bothers to lock it.'];
        break;
      }
      case 'bollard':
        p.img = propImage('bollard', 6, 8, g => {
          px(g, 1, 2, 4, 6, '#3A3A40'); px(g, 0, 0, 6, 3, '#4A4A52'); px(g, 1, 0, 4, 1, '#6A6A72');
        });
        p.ox = -3; p.oy = -8;
        p.block = { x: x - 3, y: y - 2, w: 6, h: 3 };
        p.look = ['係船柱 (keisenchū)', 'A mooring post. The air smells of salt and diesel.'];
        break;
    }
    return p;
  }

  function buildProps(zone, rand) {
    const th = zone.theme, P = zone.props;
    GAP_XS.forEach((x, i) => P.push(makeProp(i === 1 ? 'vending' : 'pole', x, i === 1 ? 120 : 116, rand)));
    if (th.front !== 'stone') [40, 280].forEach(x => P.push(makeProp('lamp', x, 182, rand)));
    if (th.front === 'rail') [34, 78, 122, 198, 242, 286].forEach(x => P.push(makeProp('rail', x, 197, rand)));
    if (th.front === 'sakura') [72, 248].forEach(x => P.push(makeProp('sakura', x, 192, rand)));
    if (th.front === 'stone') [52, 268].forEach(x => P.push(makeProp('toro', x, 188, rand)));
    if (th.front === 'plants') [22, 31, 118, 202, 289, 298].forEach(x => P.push(makeProp('plant', x, 195, rand)));
    if (th.front === 'bikes') [100, 114, 128, 214].forEach(x => P.push(makeProp('bike', x, 193, rand)));
    if (th.front === 'water') [70, 160, 250].forEach(x => P.push(makeProp('bollard', x, 184, rand)));
  }

  // ── Control screen: 0 = blocked, 1 = walkable, 2+n = door trigger for shop n ──
  function buildControl(zone) {
    const c = new Uint8Array(VIRT_W * VIRT_H);
    const fill = (x, y, w, h, v) => {
      for (let yy = Math.max(0, y); yy < Math.min(VIRT_H, y + h); yy++)
        c.fill(v, yy * VIRT_W + Math.max(0, x), yy * VIRT_W + Math.min(VIRT_W, x + w));
    };
    fill(0, WALK_TOP, VIRT_W, zone.walkBot - WALK_TOP + 1, 1);
    zone.shops.forEach((s, i) => fill(s.door.x, FACADE_BASE + 1, s.door.w, WALK_TOP - FACADE_BASE - 1, 2 + i));
    zone.props.forEach(p => p.block && fill(p.block.x, p.block.y, p.block.w, p.block.h, 0));
    zone.control = c;
  }

  function ctrlAt(zone, x, y) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= VIRT_W || y >= VIRT_H) return 0;
    return zone.control[y * VIRT_W + x];
  }

  function npcBlocks(zone, x, y) {
    return zone.npcs.some(n => Math.abs(x - n.x) < 6 && Math.abs(y - n.y) < 3);
  }

  function canMove(nx, ny) {
    const z = currentZone();
    if (!ctrlAt(z, nx - 2, ny) || !ctrlAt(z, nx + 2, ny)) return false;
    return !npcBlocks(z, nx, ny);
  }

  // ── Background painting (the "visual screen"), cached per zone ──
  function blob(g, cx, cy, r, cols) {
    for (let y = -r; y <= r; y++) for (let x = -r - 2; x <= r + 2; x++) {
      if ((x / (r + 2)) ** 2 + (y / r) ** 2 > 1) continue;
      let c = cols[0];
      if (y > r * 0.3 && ((x + y) & 1)) c = cols[1];
      else if (y < -r * 0.4 && (x * 3 + y) % 4 === 0) c = cols[2];
      px(g, Math.round(cx + x), Math.round(cy + y), 1, 1, c);
    }
  }

  function cloud(g, cx, cy, r) {
    const puffs = [[0, 0, r], [-r * 0.9, r * 0.25, r * 0.6], [r * 0.95, r * 0.25, r * 0.65], [r * 0.35, -r * 0.3, r * 0.6]];
    for (let y = Math.floor(cy - r); y <= cy + r * 0.7; y++) for (let x = Math.floor(cx - r * 1.7); x <= cx + r * 1.7; x++) {
      if (!puffs.some(([ox, oy, pr]) => ((x - cx - ox) / pr) ** 2 + ((y - cy - oy) / (pr * 0.55)) ** 2 <= 1)) continue;
      px(g, x, y, 1, 1, y - cy > r * 0.15 ? ((x + y) & 1 ? '#D2DEEA' : '#E4ECF4') : '#F6F9FC');
    }
  }

  const SKY = ['#4E7EC0', '#5C8CC8', '#6C9AD0', '#7EAAD8', '#92BADF', '#A8CAE6', '#BCD6EA'];
  function paintSky(g, rand) {
    px(g, 0, 0, VIRT_W, FACADE_BASE, SKY[SKY.length - 1]);
    SKY.forEach((c, i) => px(g, 0, i * 11, VIRT_W, 11, c));
    SKY.forEach((c, i) => { if (i) dither(g, 0, i * 11 - 2, VIRT_W, 2, SKY[i - 1]); });
    for (let i = 0; i < 3; i++) cloud(g, 20 + rand() * 280, 8 + rand() * 22, 9 + rand() * 10);
  }

  function ridge(g, base, amp, f, ph, c) {
    for (let x = 0; x < VIRT_W; x++) {
      const y = Math.round(base - amp * (0.6 * Math.sin(x * f + ph) + 0.3 * Math.sin(x * f * 2.3 + ph * 1.7) + 0.1 * Math.sin(x * f * 5.1)));
      px(g, x, y, 1, FACADE_BASE - y, c);
    }
  }

  function paintBackdrop(g, kind, rand, zone) {
    const ph = rand() * 10;
    if (kind === 'mountains' || kind === 'pagoda' || kind === 'sea') ridge(g, 58, 18, 0.018, ph, '#8EA4BE');
    if (kind === 'mountains' || kind === 'pagoda') ridge(g, 74, 14, 0.03, ph * 2, '#6A8A78');
    if (kind === 'pagoda') {
      const cx = 40 + Math.floor(rand() * 240);
      px(g, cx, 16, 1, 10, '#4A4A5A');
      for (let i = 0; i < 5; i++) {
        const y = 26 + i * 9, hw = 7 + i * 2;
        px(g, cx - hw + 3, y + 2, (hw - 3) * 2 + 1, 7, '#5A5A6A');
        px(g, cx - hw, y, hw * 2 + 1, 2, '#3E3E4C');
        px(g, cx - hw - 1, y - 1, 1, 1, '#3E3E4C'); px(g, cx + hw + 1, y - 1, 1, 1, '#3E3E4C');
      }
    }
    if (kind === 'sea') {
      px(g, 0, 64, VIRT_W, FACADE_BASE - 64, '#4A7AA4');
      for (let i = 0; i < 60; i++) px(g, Math.floor(rand() * VIRT_W), 66 + Math.floor(rand() * 40), 2 + Math.floor(rand() * 4), 1, '#7AA6C8');
      const bx = 40 + Math.floor(rand() * 240);
      px(g, bx, 70, 10, 2, '#F0F0F0'); px(g, bx + 3, 64, 1, 6, '#5A4A3A'); px(g, bx + 4, 64, 3, 4, '#E8E0D0');
    }
    if (kind === 'city') {
      for (let x = -10; x < VIRT_W;) {
        const w = 10 + Math.floor(rand() * 16), h = 30 + Math.floor(rand() * 40);
        px(g, x, FACADE_BASE - h - 20, w, h + 20, '#9AA8BA');
        x += w + Math.floor(rand() * 4);
      }
      for (let x = -6; x < VIRT_W;) {
        const w = 14 + Math.floor(rand() * 18), h = 24 + Math.floor(rand() * 30), top = FACADE_BASE - 20 - h;
        px(g, x, top, w, h + 20, '#7A889C');
        for (let wy = top + 3; wy < FACADE_BASE - 24; wy += 4) for (let wx = x + 2; wx < x + w - 2; wx += 3) {
          px(g, wx, wy, 1, 2, '#6A7890');
          if (rand() < 0.25) zone.lights.push({ type: 'dot', x: wx, y: wy, w: 1, h: 2, c: '#F0D890' });
        }
        x += w + 2 + Math.floor(rand() * 6);
      }
    }
  }

  function kawara(g, x, y, w, h) {
    px(g, x, y, w, h, '#3C4350');
    for (let r = 1; r < h; r += 2) px(g, x, y + r, w, 1, '#4C5463');
    for (let tx = x + 1; tx < x + w; tx += 3) px(g, tx, y + h - 1, 2, 1, '#252A32');
    px(g, x, y, w, 1, '#2A2F38');
  }

  function templeRoof(g, x, top, w) {
    for (let i = 0; i < 10; i++) {
      const inset = Math.max(0, 8 - i);
      px(g, x - 6 + inset, top - 10 + i, w + 12 - inset * 2, 1, i % 2 ? '#3A414C' : '#2E343E');
    }
    px(g, x - 8, top - 2, 2, 2, '#2E343E'); px(g, x + w + 6, top - 2, 2, 2, '#2E343E');
    px(g, x - 2, top - 12, w + 4, 2, '#22272F');
    px(g, x - 3, top - 14, 3, 3, '#C8A040'); px(g, x + w, top - 14, 3, 3, '#C8A040');
  }

  function thatch(g, x, top, w) {
    for (let i = 0; i < 12; i++) {
      const inset = Math.max(0, 10 - i);
      px(g, x - 4 + inset, top - 11 + i, w + 8 - inset * 2, 1, '#8A6A3A');
    }
    dither(g, x - 4, top - 4, w + 8, 4, '#6A4E2A');
    px(g, x - 4, top, w + 8, 1, '#4A3418');
  }

  function awning(g, x, y, w, cols) {
    for (let i = 0; i < w; i++) {
      const c = cols[Math.floor(i / 3) % 2];
      px(g, x + i, y, 1, 4, c);
      if (i % 2 === 0) px(g, x + i, y + 4, 1, 1, c);
    }
    px(g, x, y, w, 1, shade(cols[0], -30));
  }

  function win(g, zone, rand, x, y, w, h, shoji) {
    px(g, x - 1, y - 1, w + 2, h + 2, '#2A2420');
    if (shoji) {
      px(g, x, y, w, h, '#E0D6BC');
      for (let lx = x + 2; lx < x + w; lx += 3) px(g, lx, y, 1, h, '#8A7A60');
      px(g, x, y + Math.floor(h / 2), w, 1, '#8A7A60');
    } else {
      px(g, x, y, w, h, '#4A5A6A');
      px(g, x, y, 2, 1, '#8AA0B8'); px(g, x, y + 1, 1, 1, '#8AA0B8');
      px(g, x + Math.floor(w / 2), y, 1, h, '#2A2420');
    }
    zone.lights.push({ type: 'win', x, y, w, h, c: shoji ? '#F8D890' : '#F0D080', on: rand() < 0.75, lat: shoji });
  }

  function paintSign(g, shop, st) {
    const s = shop.sign, B = FACADE_BASE;
    if (shop.style === 'park' || shop.style === 'festival') {
      const postBot = shop.style === 'park' ? B - 6 : B - 38;
      px(g, s.x + 3, s.y + s.h, 2, postBot - s.y - s.h, '#5A3A22');
      px(g, s.x + s.w - 5, s.y + s.h, 2, postBot - s.y - s.h, '#5A3A22');
    }
    px(g, s.x - 1, s.y - 1, s.w + 2, s.h + 2, shop.isFav ? '#E8C050' : '#1A1410');
    px(g, s.x, s.y, s.w, s.h, st.sign);
    px(g, s.x, s.y, s.w, 1, shade(st.sign, 25));
    shop.signLight = { type: 'sign', x: s.x, y: s.y, w: s.w, h: s.h, c: st.sign };
  }

  function paintPark(g, shop, rand, zone) {
    const B = FACADE_BASE, { x, w, door } = shop;
    const pink = /hanami|cherry|sakura|桜|花見/i.test(`${shop.sc.id} ${shop.sc.en} ${shop.sc.jp}`);
    const cols = pink ? ['#F0A8C0', '#D888A8', '#FCD0DC'] : ['#4E8A3E', '#3A6E2E', '#6AA850'];
    [[x + 14, 11], [x + w / 2, 14], [x + w - 14, 11]].forEach(([cx, r]) => {
      px(g, Math.round(cx) - 1, B - 24, 3, 16, '#5A3A28');
      blob(g, cx, B - 30, r, cols);
    });
    px(g, x, B - 10, w, 10, '#5A8A44');
    px(g, x, B - 8, w, 6, '#36622A'); dither(g, x, B - 9, w, 2, '#4A7A36');
    px(g, door.x, B - 9, door.w, 9, '#C0B090');
    if (pink) zone.petals = true;
  }

  function paintStall(g, shop, st, zone) {
    const B = FACADE_BASE, sx = shop.x + 6, sw = shop.w - 12;
    px(g, sx, B - 34, sw, 22, '#2A1A14');
    px(g, sx, B - 36, 2, 36, '#6A4A2E'); px(g, sx + sw - 2, B - 36, 2, 36, '#6A4A2E');
    awning(g, sx - 3, B - 38, sw + 6, st.awning);
    px(g, sx, B - 12, sw, 12, '#8A6038'); px(g, sx, B - 12, sw, 1, '#A87A4A');
    for (let i = 0; i * 5 + 6 < sw; i++) px(g, sx + 3 + i * 5, B - 15, 3, 3, ['#E84020', '#F0F0F0', '#2A8AE0', '#F0C030'][i % 4]);
    zone.fx.push({ kind: 'lantern', x: sx - 2, y: B - 32, c: st.lanterns }, { kind: 'lantern', x: sx + sw - 1, y: B - 32, c: st.lanterns });
    zone.lights.push({ type: 'win', x: sx + 2, y: B - 32, w: sw - 4, h: 18, c: '#F0B060', on: true, big: true });
  }

  function paintShuttered(g, slot) {
    const B = FACADE_BASE, top = B - 56;
    px(g, slot.x, top, slot.w, 56, '#B8AC94');
    kawara(g, slot.x - 3, top - 6, slot.w + 6, 7);
    kawara(g, slot.x - 1, B - 25, slot.w + 2, 4);
    px(g, slot.x + 4, B - 21, slot.w - 8, 21, '#9A9C9E');
    for (let y = B - 20; y < B; y += 2) px(g, slot.x + 4, y, slot.w - 8, 1, '#7A7C7E');
  }

  function paintShop(g, shop, rand, zone) {
    const st = SHOP_STYLES[shop.style] || SHOP_STYLES.street;
    if (st.park) { paintPark(g, shop, rand, zone); paintSign(g, shop, st); return; }
    if (shop.style === 'festival') { paintStall(g, shop, st, zone); paintSign(g, shop, st); return; }
    const B = FACADE_BASE, { x, w, top, door: d } = shop;
    const upperBot = B - 34, gy = B - 21;
    const wood = st.roof === 'kawara' || st.roof === 'thatch';

    px(g, x, top, w, B - top, st.wall);
    if (wood) for (let bx = x + 2; bx < x + w; bx += 4) px(g, bx, top, 1, upperBot - top, shade(st.wall, -14));
    else speckle(g, x, top, w, B - top, shade(st.wall, -10), rand, 0.05);
    if (st.wall2 && wood) [x, x + w - 2].forEach(bx => px(g, bx, top, 2, B - top, st.wall2));

    if (st.grid) {
      for (let wy = top + 5; wy < upperBot - 6; wy += 9)
        for (let wx = x + 5; wx < x + w - 8; wx += 10) win(g, zone, rand, wx, wy, 7, 6, false);
    } else if (!st.neon && upperBot - top >= 16) {
      const wy = top + Math.max(4, Math.floor((upperBot - top - 10) / 2));
      win(g, zone, rand, x + 8, wy, 14, 9, wood);
      win(g, zone, rand, x + w - 22, wy, 14, 9, wood);
    }

    if (st.roof === 'kawara') kawara(g, x - 3, top - 6, w + 6, 7);
    else if (st.roof === 'temple') templeRoof(g, x, top, w);
    else if (st.roof === 'thatch') thatch(g, x, top, w);
    else {
      px(g, x - 1, top - 3, w + 2, 3, shade(st.wall, -30)); px(g, x - 1, top - 3, w + 2, 1, shade(st.wall, 10));
      if (rand() < 0.7) {
        const ax = x + 6 + Math.floor(rand() * (w - 20));
        px(g, ax, top - 9, 10, 6, '#B4B6B0'); px(g, ax + 1, top - 8, 4, 4, '#8A8C88');
      }
    }

    // Ground floor
    if (wood || st.roof === 'temple') px(g, x, gy, w, 21, st.roof === 'temple' ? st.wall : shade(st.wall, -18));
    const doorLeft = d.x < x + w / 2;
    const ox = doorLeft ? d.x + d.w + 4 : x + 4;
    const ow = doorLeft ? x + w - 4 - ox : d.x - 4 - ox;
    if (st.front === 'glass') {
      px(g, x + 3, gy, w - 6, 21, '#2A2C30');
      px(g, x + 4, gy + 1, w - 8, 19, st.glass || '#8FA8B8');
      for (let sy = gy + 4; sy < B - 3; sy += 5)
        for (let sx = x + 5; sx < x + w - 5; sx++) if (rand() < 0.5) px(g, sx, sy, 1, 2, SHELF[Math.floor(rand() * SHELF.length)]);
      for (let mx = x + 3; mx < x + w - 3; mx += 12) px(g, mx, gy, 1, 21, '#3A3C40');
      zone.lights.push({ type: 'win', x: x + 4, y: gy + 1, w: w - 8, h: 19, c: st.bright ? '#F8FFF8' : '#F0E0B0', on: true, big: true });
    } else if (st.front === 'window') {
      px(g, ox - 1, gy + 2, ow + 2, 15, '#2A2420'); px(g, ox, gy + 3, ow, 13, '#A8BCC4');
      for (let sy = gy + 6; sy < gy + 15; sy += 4) {
        px(g, ox, sy + 2, ow, 1, '#6A5A48');
        for (let sx = ox + 1; sx < ox + ow - 1; sx += 2) if (rand() < 0.7) px(g, sx, sy, 1, 2, SHELF[Math.floor(rand() * SHELF.length)]);
      }
      px(g, ox, gy + 3, ow, 1, '#D0E0E8');
      px(g, ox, B - 4, ow, 4, shade(st.wall, -40));
      zone.lights.push({ type: 'win', x: ox, y: gy + 3, w: ow, h: 13, c: '#F0D8A0', on: true, big: true });
    } else if (st.front === 'sliding' || st.front === 'noren') {
      px(g, ox, gy + 2, ow, 15, '#2A1C12');
      for (let bx = ox; bx < ox + ow; bx += 2) px(g, bx, gy + 2, 1, 15, '#8A6A44');
      zone.lights.push({ type: 'win', x: ox, y: gy + 2, w: ow, h: 15, c: '#F8D890', on: rand() < 0.85, lat: true });
    } else if (st.front === 'gate') {
      px(g, d.x - 4, gy - 3, 3, 24, '#B02A1A'); px(g, d.x + d.w + 1, gy - 3, 3, 24, '#B02A1A');
      px(g, d.x - 6, gy - 5, d.w + 12, 2, '#2A2420');
      px(g, x, B - 5, w, 5, '#8A8680');
    }
    if (st.crates) for (let cx = ox; cx + 8 <= ox + ow; cx += 10) {
      px(g, cx, B - 6, 8, 6, '#9A7A50'); px(g, cx + 1, B - 6, 6, 2, '#C8D0D8'); px(g, cx + 2, B - 6, 3, 1, '#E8ECF0');
    }

    // Door
    px(g, d.x - 1, d.y - 1, d.w + 2, d.h + 1, '#1A140E');
    if (st.front === 'glass') {
      px(g, d.x, d.y, d.w, d.h, st.bright ? '#F4FAF8' : shade(st.glass || '#8FA8B8', 20));
      px(g, d.x + Math.floor(d.w / 2), d.y, 1, d.h, '#3A3C40');
    } else if (st.front === 'sliding') {
      px(g, d.x, d.y, d.w, d.h, '#3A2A1C');
      for (let bx = d.x + 1; bx < d.x + d.w; bx += 2) px(g, bx, d.y, 1, d.h, '#9A7A50');
      px(g, d.x, d.y + 7, d.w, 1, '#9A7A50');
    } else if (st.front === 'gate') {
      px(g, d.x, d.y, d.w, d.h, '#1A1410');
      px(g, d.x, d.y + d.h - 3, d.w, 1, '#6A6460'); px(g, d.x, d.y + d.h - 1, d.w, 1, '#8A8480');
    } else {
      px(g, d.x, d.y, d.w, d.h, '#7A5434');
      dither(g, d.x, d.y + 10, d.w, d.h - 10, '#5A3A22');
    }
    zone.lights.push({ type: 'win', x: d.x, y: d.y, w: d.w, h: d.h, c: '#F0C878', on: true });

    // Eaves, awnings, stripes
    if (st.stripes) st.stripes.forEach((c, i) => px(g, x, B - 25 + i, w, 1, c));
    else if (st.awning) awning(g, x + 1, B - 25, w - 2, st.awning);
    else if (st.canopy) { px(g, x - 2, B - 25, w + 4, 3, st.canopy); px(g, x - 2, B - 22, w + 4, 1, shade(st.canopy, -30)); }
    else if (wood || st.roof === 'temple') kawara(g, x - 1, B - 25, w + 2, 4);
    else px(g, x + 1, B - 25, w - 2, 3, shade(st.wall, -35));

    if (st.chimney) {
      px(g, x + w - 12, top - 30, 7, 30, '#8A5A48');
      for (let cy = top - 26; cy < top; cy += 6) px(g, x + w - 12, cy, 7, 1, '#6A4034');
      px(g, x + w - 13, top - 32, 9, 2, '#5A3428');
      zone.steamSrc.push({ x: x + w - 9, y: top - 33, rate: 0.6 });
    }
    if (st.steam) {
      px(g, x + w - 13, top - 9, 6, 3, '#8A8A84');
      zone.steamSrc.push({ x: x + w - 10, y: top - 10, rate: 0.3 });
    }
    if (st.front === 'noren') zone.fx.push({ kind: 'noren', x: d.x - 1, y: d.y, w: d.w + 2, h: 9, c: st.noren, c2: st.noren2 });
    if (st.lanterns) zone.fx.push({ kind: 'lantern', x: d.x - 5, y: B - 20, c: st.lanterns }, { kind: 'lantern', x: d.x + d.w + 3, y: B - 20, c: st.lanterns });
    if (st.neon) zone.fx.push({ kind: 'neon', x: x + 5, y: top + 3, w: w - 10, h: Math.max(8, Math.min(14, upperBot - top - 6)), colors: st.neon, heart: shop.heart });
    paintSign(g, shop, st);
  }

  function paintGround(g, zone, rand) {
    const B = FACADE_BASE, th = zone.theme;
    const tiles = (y0, h, base, line) => {
      px(g, 0, y0, VIRT_W, h, base);
      for (let r = 0, y = y0; y < y0 + h; y += 5, r++) {
        px(g, 0, y, VIRT_W, 1, line);
        for (let x = (r % 2) * 7; x < VIRT_W; x += 14) px(g, x, y, 1, Math.min(5, y0 + h - y), line);
      }
    };
    tiles(B, 19, '#B4AC98', '#9C9482');
    px(g, 0, B, VIRT_W, 1, '#6A6252');
    dither(g, 0, B + 1, VIRT_W, 2, '#8A8270');
    px(g, 0, B + 19, VIRT_W, 2, '#5A5448');
    for (let x = 0; x < VIRT_W; x += 4) px(g, x, B + 19, 2, 1, '#3A362E');

    // Street paving: brick joints converge on the vanishing point
    const y0 = B + 21, y1 = 176, joint = shade(th.pave[1], -22);
    const rows = new Set();
    for (let y = y0, step = 3; y < y1; step *= 1.15) { rows.add(Math.round(y)); y += step; }
    let ri = 0;
    for (let y = y0; y < y1; y++) {
      if (rows.has(y)) { ri++; px(g, 0, y, VIRT_W, 1, joint); continue; }
      const t = (y - VP.y) / (200 - VP.y);
      let prev = null;
      for (let x = 0; x < VIRT_W; x++) {
        const ci = Math.floor((x - VP.x) / t / 16 + (ri % 2) * 0.5);
        px(g, x, y, 1, 1, prev !== null && ci !== prev ? joint : ((ci + ri) & 1 ? th.pave[0] : th.pave[1]));
        prev = ci;
      }
    }
    speckle(g, 0, y0, VIRT_W, y1 - y0, shade(th.pave[1], -14), rand, 0.04);
    if (th.vents) [100, 220].forEach(vx => {
      px(g, vx - 4, 150, 9, 4, '#4A4844');
      for (let i = 0; i < 9; i += 2) px(g, vx - 4 + i, 151, 1, 2, '#2A2826');
      zone.steamSrc.push({ x: vx, y: 149, rate: 0.5 });
    });

    // Front kerb + sidewalk (or harbour edge)
    px(g, 0, 176, VIRT_W, 2, '#C8C0AC'); px(g, 0, 178, VIRT_W, 1, '#7A7262');
    tiles(179, 21, '#ACA490', '#958D7A');
    px(g, 0, 180, VIRT_W, 3, '#D8B838');
    for (let x = 0; x < VIRT_W; x += 2) px(g, x, 181, 1, 1, '#B89820');
    if (zone.water) { px(g, 0, 184, VIRT_W, 2, '#8A8478'); px(g, 0, 186, VIRT_W, 14, '#2A5A80'); }
  }

  function paintWires(g, zone) {
    const poles = zone.props.filter(p => p.kind === 'pole').map(p => p.x);
    const pts = [-20, ...poles, VIRT_W + 20];
    [[-5, 18], [5, 18], [0, 24]].forEach(([dx, wy]) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i] + dx, bx = pts[i + 1] + dx, sag = (bx - ax) * 0.06;
        for (let x = Math.max(0, Math.ceil(ax)); x <= Math.min(VIRT_W - 1, bx); x++) {
          const t = (x - ax) / (bx - ax);
          px(g, x, Math.round(wy + sag * 4 * t * (1 - t)), 1, 1, '#2A2A2E');
        }
      }
    });
  }

  function paintLanternStrings(g, zone) {
    const anchors = [-20, ...zone.props.filter(p => p.kind === 'pole').map(p => p.x), VIRT_W + 20];
    for (let i = 0; i < anchors.length - 1; i++) {
      const ax = anchors[i], bx = anchors[i + 1];
      for (let x = Math.max(0, ax); x <= Math.min(VIRT_W - 1, bx); x++) {
        const t = (x - ax) / (bx - ax), y = Math.round(30 + 12 * 4 * t * (1 - t));
        px(g, x, y, 1, 1, '#3A2A1A');
        if ((x - ax) % 12 === 6) zone.fx.push({ kind: 'lantern', x: x - 1, y: y + 2, c: Math.floor(x / 12) % 2 ? '#D83020' : '#F0E8D0', small: true });
      }
    }
  }

  function paintZone(zone) {
    const cvs = document.createElement('canvas');
    cvs.width = VIRT_W; cvs.height = VIRT_H;
    const g = cvs.getContext('2d');
    const rand = mulberry32(zone.idx * 7919 + 3);
    zone.fx = []; zone.lights = []; zone.steamSrc = []; zone.stars = [];
    paintSky(g, rand);
    paintBackdrop(g, zone.theme.backdrop, rand, zone);
    [[0, 6], [76, 9], [155, 10], [235, 9], [314, 6]].forEach(([ax, aw]) => {
      px(g, ax, FACADE_BASE - 34, aw, 34, '#2E2A26');
      dither(g, ax, FACADE_BASE - 34, aw, 6, '#3E3A34');
    });
    SHOP_SLOTS.forEach((slot, i) => zone.shops[i] ? paintShop(g, zone.shops[i], rand, zone) : paintShuttered(g, slot));
    // Backdrop windows hidden behind the storefronts must not light up at night
    const covers = SHOP_SLOTS.map((slot, i) => ({ x: slot.x - 6, w: slot.w + 12, top: (zone.shops[i] ? zone.shops[i].top : FACADE_BASE - 56) - 16 }));
    zone.lights = zone.lights.filter(l => l.type !== 'dot' || (l.y < FACADE_BASE - 34 && !covers.some(c => l.x >= c.x && l.x < c.x + c.w && l.y + l.h > c.top)));
    paintGround(g, zone, rand);
    paintWires(g, zone);
    if (zone.theme.lanterns) paintLanternStrings(g, zone);
    const poles = zone.props.filter(p => p.kind === 'pole').map(p => p.x);
    for (let i = 0; i < 40; i++) {
      const sx = Math.floor(rand() * VIRT_W);
      if (!poles.some(x => Math.abs(x - sx) < 7)) zone.stars.push({ x: sx, y: Math.floor(rand() * 26), ph: rand() * 6 });
    }
    zone.props.forEach(p => p.lights.forEach(l => zone.lights.push(l)));
    zone.shops.forEach(s => s.signLight && zone.lights.push(s.signLight));
    zone.bg = cvs;
  }

  // ── Per-frame effects: noren, lanterns, neon, water ──
  function drawFx(ctx, f, t) {
    if (f.kind === 'noren') {
      const pw = Math.floor(f.w / 3);
      px(ctx, f.x - 1, f.y - 1, f.w + 2, 1, '#2A1C10');
      for (let i = 0; i < 3; i++) {
        const c = f.c2 && i === 2 ? f.c2 : f.c;
        const sway = Math.round(Math.sin(t / 650 + i * 1.3 + f.x) * 0.9);
        const x0 = f.x + i * pw;
        px(ctx, x0, f.y, pw - 1, 4, c);
        px(ctx, x0 + sway, f.y + 4, pw - 1, f.h - 4, c);
      }
      px(ctx, f.x + Math.floor(f.w / 2) - 1, f.y + 2, 2, 2, '#F0EEE8');
    } else if (f.kind === 'lantern') {
      const x = f.x + Math.round(Math.sin(t / 800 + f.x * 0.37) * 0.7), y = f.y;
      px(ctx, f.x + 1, y - 2, 1, 2, '#2A1A10');
      if (f.small) { px(ctx, x, y, 3, 4, f.c); px(ctx, x, y, 3, 1, '#1A1410'); return; }
      px(ctx, x, y, 3, 5, f.c); px(ctx, x - 1, y + 1, 5, 3, f.c);
      px(ctx, x, y, 3, 1, '#1A1410'); px(ctx, x, y + 4, 3, 1, '#1A1410');
    } else if (f.kind === 'neon') {
      const cyc = Math.floor(t / 1200);
      const flick = Math.sin(t * 0.013 + f.x) > 0.985;
      const c = flick ? '#4A4050' : f.colors[cyc % f.colors.length];
      const c2 = f.colors[(cyc + 1) % f.colors.length];
      px(ctx, f.x, f.y, f.w, 1, c); px(ctx, f.x, f.y + f.h - 1, f.w, 1, c);
      px(ctx, f.x, f.y, 1, f.h, c); px(ctx, f.x + f.w - 1, f.y, 1, f.h, c);
      // Marquee bulbs chase around the top edge (palette-cycling look)
      const step = Math.floor(t / 140);
      for (let i = 0; i < f.w - 4; i += 2) if ((i / 2 + step) % 3 === 0) px(ctx, f.x + 2 + i, f.y + 2, 1, 1, '#FFF0A0');
      const cx = f.x + Math.floor(f.w / 2), cy = f.y + Math.floor(f.h / 2);
      if (f.heart) {
        px(ctx, cx - 3, cy - 1, 2, 2, c2); px(ctx, cx + 1, cy - 1, 2, 2, c2);
        px(ctx, cx - 3, cy, 6, 2, c2); px(ctx, cx - 2, cy + 2, 4, 1, c2); px(ctx, cx - 1, cy + 3, 2, 1, c2);
      } else {
        for (let i = -10; i <= 10; i++) px(ctx, cx + i, cy + ((Math.floor((i + step) / 2) & 1) ? 0 : 1), 1, 1, c2);
      }
    }
  }

  function drawWater(ctx, t) {
    const off = Math.floor(t / 180);
    for (let y = 187; y < VIRT_H; y++) {
      const shift = (y & 1) ? off : -off;
      for (let x = (((y * 5 + shift) % 11) + 11) % 11; x < VIRT_W; x += 11)
        px(ctx, x, y, 2 + (y & 1), 1, (y + off) % 3 ? '#4A82AA' : '#8AB8D8');
    }
  }

  // ── Actors ──
  function drawActorImg(ctx, img, x, y, s) {
    const w = Math.round(img.width * s), h = Math.round(img.height * s);
    const sw = Math.round(10 * s), fx = Math.round(x), fy = Math.round(y);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(fx - (sw >> 1), fy - 1, sw, 2);
    ctx.fillRect(fx - (sw >> 1) + 1, fy - 2, sw - 2, 1);
    ctx.drawImage(img, fx - (w >> 1), fy - h, w, h);
  }

  function drawPlayer(ctx) {
    const p = rpg.player;
    if (!rpg.playerSprites) rpg.playerSprites = buildPlayerSprites();
    const frame = p.walking ? 1 + (Math.floor(rpg.walkDist / 6) % 2) : 0;
    drawActorImg(ctx, rpg.playerSprites[p.dir][frame], p.x, p.y, depthScale(p.y));
  }

  function drawNpc(ctx, n, now) {
    const blink = now < n.blinkUntil && n.dir !== 'up';
    const img = blink ? n.sprites[n.dir + '_blink'] : n.sprites[n.dir][0];
    const s = depthScale(n.y);
    drawActorImg(ctx, img, n.x, n.y, s);
    if (!rpg._convoCache) rpg._convoCache = loadAllConvos();
    if (rpg._convoCache[n.scenarioId]) {
      const bx = Math.round(n.x + 4 * s), by = Math.round(n.y - img.height * s - 4);
      px(ctx, bx, by, 5, 4, '#FFFFFF'); px(ctx, bx + 1, by + 4, 1, 1, '#FFFFFF');
      px(ctx, bx + 1, by + 1, 3, 2, '#4488CC');
    }
  }

  function updateNpcs(now) {
    const p = rpg.player;
    currentZone().npcs.forEach(n => {
      if (now > n.nextBlink) { n.blinkUntil = now + 140; n.nextBlink = now + 2200 + Math.random() * 3500; }
      const dx = p.x - n.x, dy = p.y - n.y;
      if (dx * dx + dy * dy < 45 * 45) {
        n.dir = Math.abs(dx) > Math.abs(dy) * 1.2 ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
      } else {
        if (now > n.nextLook) {
          n.lookDir = ['down', 'down', 'down', 'left', 'right'][Math.floor(Math.random() * 5)];
          n.nextLook = now + 2500 + Math.random() * 4000;
        }
        n.dir = n.lookDir;
      }
    });
  }

  const WALKER_TYPES = Object.keys(NPC_LOOKS);
  function updateWalkers(dt, now) {
    const W = rpg.walkers;
    if (W.length < 2 && now > (rpg.nextWalker || 0)) {
      const type = WALKER_TYPES[Math.floor(Math.random() * WALKER_TYPES.length)];
      const dir = Math.random() < 0.5 ? 1 : -1;
      W.push({
        sprites: spriteSet('walker|' + type, NPC_LOOKS[type], null),
        x: dir > 0 ? -10 : VIRT_W + 10, y: 136 + Math.floor(Math.random() * 36),
        vx: dir * (0.3 + Math.random() * 0.2), dist: 0,
      });
      rpg.nextWalker = now + 3000 + Math.random() * 6000;
    }
    for (let i = W.length - 1; i >= 0; i--) {
      const w = W[i], step = w.vx * dt * depthScale(w.y);
      w.x += step; w.dist += Math.abs(step);
      if (w.x < -16 || w.x > VIRT_W + 16) W.splice(i, 1);
    }
  }

  function drawWalker(ctx, w) {
    const img = w.sprites[w.vx > 0 ? 'right' : 'left'][1 + (Math.floor(w.dist / 5) % 2)];
    drawActorImg(ctx, img, w.x, w.y, depthScale(w.y));
  }

  // ── Particles: steam + sakura petals ──
  function updateParticles(dt, zone) {
    const P = rpg.particles;
    zone.steamSrc.forEach(s => {
      if (Math.random() < s.rate * dt * 0.25) P.push({ k: 's', x: s.x + Math.random() * 3 - 1, y: s.y, vx: 0.05 + Math.random() * 0.08, vy: -0.25 - Math.random() * 0.15, life: 0, max: 50 + Math.random() * 40 });
    });
    if (zone.petals && P.length < 70 && Math.random() < 0.1 * dt)
      P.push({ k: 'p', x: Math.random() * VIRT_W - 40, y: -2, vx: 0.25 + Math.random() * 0.2, vy: 0.3 + Math.random() * 0.2, ph: Math.random() * 6, life: 0, max: 900 });
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.life += dt;
      p.x += p.vx * dt + (p.k === 'p' ? Math.sin(p.life * 0.05 + p.ph) * 0.3 : 0);
      p.y += p.vy * dt;
      if (p.life > p.max || p.y > VIRT_H || p.x > VIRT_W + 4) P.splice(i, 1);
    }
  }

  function drawParticles(ctx) {
    rpg.particles.forEach(p => {
      const x = Math.round(p.x), y = Math.round(p.y);
      if (p.k === 's') {
        const big = p.life > p.max * 0.4 ? 2 : 1;
        ctx.globalAlpha = (1 - p.life / p.max) * 0.55;
        px(ctx, x, y, big, big, '#F2F2F2');
      } else {
        ctx.globalAlpha = 1;
        px(ctx, x, y, 1, 1, p.ph > 3 ? '#F8C0D4' : '#F0A0BC');
        if (Math.sin(p.life * 0.1 + p.ph) > 0.3) px(ctx, x + 1, y, 1, 1, '#F8D0DC');
      }
    });
    ctx.globalAlpha = 1;
  }

  // ── Time of day + lighting ──
  const TINTS = { dawn: '#F0D0C8', dusk: '#E8A080', night: '#38457A' };
  function timePhase() {
    if (rpg.timeOverride) return rpg.timeOverride;
    const d = new Date(), h = d.getHours() + d.getMinutes() / 60;
    if (h >= 20 || h < 5) return 'night';
    if (h >= 17) return 'dusk';
    if (h < 7) return 'dawn';
    return 'day';
  }

  const haloCache = {};
  // Concentric stepped rings rather than a smooth gradient, to stay in the pixel-art palette look
  function haloImg(c, r) {
    const key = c + r;
    if (haloCache[key]) return haloCache[key];
    const cv = document.createElement('canvas');
    cv.width = cv.height = r * 2 + 1;
    const g = cv.getContext('2d');
    g.fillStyle = c;
    const bands = [0.18, 0.38, 0.65];
    for (let y = 0; y <= r * 2; y++) for (let x = 0; x <= r * 2; x++) {
      const d = Math.hypot(x - r, y - r) / r;
      if (d >= 1) continue;
      g.globalAlpha = bands[Math.min(2, Math.floor((1 - d) * 3))];
      g.fillRect(x, y, 1, 1);
    }
    return haloCache[key] = cv;
  }

  function drawHalo(ctx, x, y, r, c, a, squash) {
    r = Math.round(r);
    const img = haloImg(c, r), h = Math.round((r * 2 + 1) * (squash || 1));
    ctx.globalAlpha = a;
    ctx.drawImage(img, Math.round(x - r), Math.round(y - h / 2), r * 2 + 1, h);
  }

  // Tint the background and light the facades; runs before actors so lights never cover them
  function lightBackground(ctx, zone, phase, t) {
    ctx.globalCompositeOperation = 'multiply';
    px(ctx, 0, 0, VIRT_W, VIRT_H, TINTS[phase]);
    ctx.globalCompositeOperation = 'source-over';
    if (phase === 'dawn') return;
    const night = phase === 'night', k = night ? 1 : 0.55;
    if (night) {
      zone.stars.forEach(s => {
        if (Math.sin(t / 700 + s.ph) > -0.6) px(ctx, s.x, s.y, 1, 1, Math.sin(t / 400 + s.ph * 2) > 0.7 ? '#FFFFFF' : '#C8D0E8');
      });
      px(ctx, 290, 9, 6, 8, '#F4F0D8'); px(ctx, 289, 10, 8, 6, '#F4F0D8'); px(ctx, 292, 11, 2, 2, '#D8D4BC');
    }
    zone.lights.forEach(l => {
      if (l.type === 'dot') { ctx.globalAlpha = k; px(ctx, l.x, l.y, l.w, l.h, l.c); }
      else if (l.type === 'sign') { ctx.globalAlpha = k * 0.85; px(ctx, l.x, l.y, l.w, l.h, l.c); }
      else if (l.type === 'win' && l.on) {
        ctx.globalAlpha = k * (l.big ? 0.55 : 0.9);
        px(ctx, l.x, l.y, l.w, l.h, l.c);
        if (l.lat) {
          ctx.globalAlpha = k;
          for (let lx = l.x + 2; lx < l.x + l.w; lx += 3) px(ctx, lx, l.y, 1, l.h, '#7A5A30');
        }
      }
    });
    ctx.globalCompositeOperation = 'lighter';
    zone.lights.forEach(l => {
      if (l.type === 'pool') drawHalo(ctx, l.x, l.y, l.r, l.c, k * 0.25, 0.35);
      else if (l.type === 'win' && l.on && l.big) drawHalo(ctx, l.x + l.w / 2, l.y + l.h, l.w / 2 + 4, l.c, k * 0.15, 0.4);
    });
    zone.fx.forEach(f => {
      if (f.kind === 'lantern') drawHalo(ctx, f.x + 1, f.y + 2, f.small ? 5 : 8, '#FF9050', k * 0.4);
      else if (f.kind === 'neon') drawHalo(ctx, f.x + f.w / 2, f.y + f.h / 2, Math.max(f.w, f.h) / 2 + 6, f.colors[Math.floor(t / 1200) % f.colors.length], k * 0.25);
    });
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = k;
    zone.fx.forEach(f => { if (f.kind === 'lantern' || f.kind === 'neon') drawFx(ctx, f, t); });
    ctx.globalAlpha = 1;
  }

  // Multiply-tint only the sprite pixels of the actor layer (keeps its alpha)
  function tintLayer(phase) {
    const L = rpg.layers, g = L.tint.getContext('2d');
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, VIRT_W, VIRT_H);
    g.drawImage(L.actors, 0, 0);
    g.globalCompositeOperation = 'multiply';
    px(g, 0, 0, VIRT_W, VIRT_H, TINTS[phase]);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(L.actors, 0, 0);
    g.globalCompositeOperation = 'source-over';
    return L.tint;
  }

  // Raised light sources (lamp heads, vending machines) glow over whatever stands near them
  function drawFrontGlows(ctx, zone, phase) {
    if (phase === 'day' || phase === 'dawn') return;
    const k = phase === 'night' ? 1 : 0.55;
    ctx.globalCompositeOperation = 'lighter';
    zone.lights.forEach(l => { if (l.type === 'glow') drawHalo(ctx, l.x, l.y, l.r, l.c, k * 0.35); });
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  function drawArrows(ctx, t) {
    ctx.globalAlpha = 0.55 + Math.sin(t / 300) * 0.35;
    for (let i = 0; i < 5; i++) px(ctx, 312 + i, 150 + i, 1, 9 - i * 2, '#F0D070');
    if (rpg.zoneIdx > 0) for (let i = 0; i < 5; i++) px(ctx, 7 - i, 150 + i, 1, 9 - i * 2, '#F0D070');
    ctx.globalAlpha = 1;
  }

  function render(now) {
    const ctx = rpg.ctx, zone = currentZone(), phase = timePhase();
    if (!zone.bg) paintZone(zone);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(zone.bg, 0, 0);
    if (zone.water) drawWater(ctx, now);
    zone.fx.forEach(f => drawFx(ctx, f, now));
    if (phase !== 'day') lightBackground(ctx, zone, phase, now);

    // Actors and props go on their own layer so they can be tinted without facade lights on top
    if (!rpg.layers) {
      const mk = () => { const c = document.createElement('canvas'); c.width = VIRT_W; c.height = VIRT_H; return c; };
      rpg.layers = { actors: mk(), tint: mk() };
    }
    const actx = phase === 'day' ? ctx : rpg.layers.actors.getContext('2d');
    if (actx !== ctx) { actx.clearRect(0, 0, VIRT_W, VIRT_H); actx.imageSmoothingEnabled = false; }
    // Priority: everything with a baseline is painted back-to-front by Y
    const list = [];
    zone.props.forEach(p => list.push({ y: p.y, draw: () => actx.drawImage(p.img, p.x + p.ox, p.y + p.oy) }));
    zone.npcs.forEach(n => list.push({ y: n.y, draw: () => drawNpc(actx, n, now) }));
    rpg.walkers.forEach(w => list.push({ y: w.y, draw: () => drawWalker(actx, w) }));
    list.push({ y: rpg.player.y + 0.5, draw: () => drawPlayer(actx) });
    list.sort((a, b) => a.y - b.y).forEach(d => d.draw());
    drawParticles(actx);
    if (actx !== ctx) ctx.drawImage(tintLayer(phase), 0, 0);

    drawFrontGlows(ctx, zone, phase);
    drawArrows(ctx, now);
  }

  // ── Integer-scaled viewport + crisp DOM labels ──
  function fitViewport() {
    const vp = document.getElementById('rpgViewport');
    const W = vp.clientWidth, H = vp.clientHeight;
    if (rpg.view && rpg.view.W === W && rpg.view.H === H) return;
    const dpr = window.devicePixelRatio || 1;
    let best = null;
    // Integer device-pixel scale; allow up to 1.2× taller pixels like the original 320×200 on a 4:3 CRT
    for (let sx = 1; sx * VIRT_W <= W * dpr; sx++) {
      for (let sy = sx; sy <= Math.round(sx * 1.2); sy++) {
        if (sy * VIRT_H > H * dpr) break;
        if (!best || sx * sy > best.sx * best.sy || (sx * sy === best.sx * best.sy && sy > best.sy)) best = { sx, sy };
      }
    }
    let cssW, cssH;
    if (best) { cssW = best.sx * VIRT_W / dpr; cssH = best.sy * VIRT_H / dpr; }
    else { const s = Math.min(W / VIRT_W, H / VIRT_H); cssW = VIRT_W * s; cssH = VIRT_H * s; }
    const left = Math.floor((W - cssW) / 2), top = Math.floor((H - cssH) / 2);
    const layer = document.getElementById('rpgLabels');
    [rpg.canvas, layer].forEach(el => Object.assign(el.style, { left: left + 'px', top: top + 'px', width: cssW + 'px', height: cssH + 'px' }));
    layer.style.setProperty('--u', (cssH / VIRT_H) + 'px');
    rpg.view = { W, H, sx: cssW / VIRT_W, sy: cssH / VIRT_H };
    rpg.labelZone = null;
  }

  function layoutLabels() {
    const layer = document.getElementById('rpgLabels'), v = rpg.view, zone = currentZone();
    if (!layer || !v) return;
    layer.innerHTML = '';
    zone.shops.forEach(shop => {
      const st = SHOP_STYLES[shop.style] || SHOP_STYLES.street, s = shop.sign;
      const text = (shop.isFav ? '★' : '') + shop.label;
      const units = [...text].reduce((n, ch) => n + (ch.charCodeAt(0) < 0x2000 ? 0.55 : 1), 0) || 1;
      const size = Math.min((s.h - 1) * v.sy, (s.w - 4) * v.sx / units);
      const el = document.createElement('div');
      el.className = 'rpg-sign-text';
      el.textContent = text;
      el.style.left = (s.x + s.w / 2) * v.sx + 'px';
      el.style.top = (s.y + s.h / 2 + 0.5) * v.sy + 'px';
      el.style.fontSize = size.toFixed(1) + 'px';
      el.style.color = shop.isFav ? '#FFE070' : st.signText;
      layer.appendChild(el);
    });
    rpg.npcTag = document.createElement('div');
    rpg.npcTag.className = 'rpg-npc-tag';
    layer.appendChild(rpg.npcTag);
    rpg.labelZone = zone;
  }

  function updateNpcTag() {
    const tag = rpg.npcTag, v = rpg.view, h = rpg.hover;
    if (!tag || !v) return;
    const npc = rpg.nearNpc || (h && h.type === 'npc' ? h.obj : null) || (h && h.type === 'shop' ? h.npc : null);
    if (!npc || rpg.showingDesc || rpg.entering) { tag.classList.remove('show'); return; }
    const name = (npc.isFav ? '★ ' : '') + npc.label;
    if (tag.textContent !== name) tag.textContent = name;
    const top = npc.y - npc.sprites.down[0].height * depthScale(npc.y) - 6;
    tag.style.left = npc.x * v.sx + 'px';
    tag.style.top = top * v.sy + 'px';
    tag.classList.add('show');
  }

  // ── Pathfinding (A* on a 4px grid over the control screen) ──
  const GC = 4, GW = VIRT_W / GC, GH = VIRT_H / GC;
  const NEIGH = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  function cellFree(cx, cy) { return cx >= 0 && cy >= 0 && cx < GW && cy < GH && canMove(cx * GC + 2, cy * GC + 2); }
  function nearestFree(cx, cy) {
    for (let r = 0; r < 12; r++)
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++)
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r && cellFree(cx + dx, cy + dy)) return { x: cx + dx, y: cy + dy };
    return null;
  }
  function heapPush(h, n) {
    h.push(n);
    for (let i = h.length - 1; i > 0;) {
      const p = (i - 1) >> 1;
      if (h[p][0] <= h[i][0]) break;
      [h[p], h[i]] = [h[i], h[p]]; i = p;
    }
  }
  function heapPop(h) {
    const top = h[0], last = h.pop();
    if (h.length) {
      h[0] = last;
      for (let i = 0; ;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < h.length && h[l][0] < h[m][0]) m = l;
        if (r < h.length && h[r][0] < h[m][0]) m = r;
        if (m === i) break;
        [h[m], h[i]] = [h[i], h[m]]; i = m;
      }
    }
    return top;
  }
  function lineFree(ax, ay, bx, by) {
    const n = Math.ceil(Math.hypot(bx - ax, by - ay));
    for (let i = 1; i <= n; i++) if (!canMove(ax + (bx - ax) * i / n, ay + (by - ay) * i / n)) return false;
    return true;
  }
  function findPath(sx, sy, tx, ty) {
    const s = nearestFree(Math.floor(sx / GC), Math.floor(sy / GC));
    const goal = nearestFree(Math.floor(tx / GC), Math.floor(ty / GC));
    if (!s || !goal) return null;
    const N = GW * GH, gScore = new Float32Array(N).fill(Infinity), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const si = s.y * GW + s.x, gi = goal.y * GW + goal.x;
    const hfn = i => { const dx = Math.abs(i % GW - goal.x), dy = Math.abs(Math.floor(i / GW) - goal.y); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
    const heap = [[0, si]];
    gScore[si] = 0;
    while (heap.length) {
      const cur = heapPop(heap)[1];
      if (cur === gi) break;
      if (closed[cur]) continue;
      closed[cur] = 1;
      const cx = cur % GW, cy = Math.floor(cur / GW);
      for (const [ox, oy, cost] of NEIGH) {
        const nx = cx + ox, ny = cy + oy;
        if (!cellFree(nx, ny)) continue;
        if (ox && oy && (!cellFree(cx + ox, cy) || !cellFree(cx, cy + oy))) continue;
        const ni = ny * GW + nx, ng = gScore[cur] + cost;
        if (ng < gScore[ni]) { gScore[ni] = ng; came[ni] = cur; heapPush(heap, [ng + hfn(ni), ni]); }
      }
    }
    if (gi !== si && came[gi] < 0) return null;
    const cells = [];
    for (let i = gi; i !== si && i >= 0; i = came[i]) cells.push(i);
    const pts = cells.reverse().map(i => ({ x: (i % GW) * GC + 2, y: Math.floor(i / GW) * GC + 2 }));
    if (canMove(tx, ty)) pts.push({ x: tx, y: ty });
    // String-pull: skip waypoints that are in direct line of sight
    const out = [];
    let ax = sx, ay = sy, i = 0;
    while (i < pts.length) {
      let j = i;
      while (j + 1 < pts.length && lineFree(ax, ay, pts[j + 1].x, pts[j + 1].y)) j++;
      out.push(pts[j]);
      ax = pts[j].x; ay = pts[j].y; i = j + 1;
    }
    return out;
  }

  function walkTo(x, y, action) {
    hideDescription();
    const z = currentZone();
    x = Math.max(3, Math.min(317, x));
    y = Math.max(FACADE_BASE + 1, Math.min(z.walkBot, y));
    const path = findPath(rpg.player.x, rpg.player.y, x, y);
    rpg.path = path && path.length ? path : null;
    rpg.pending = rpg.path ? action || null : null;
    if (!rpg.path && action && action.type === 'talk' && rpg.nearNpc === action.npc) startNpcDialogue(action.npc);
  }
  function walkToDoor(shop) { walkTo(shop.door.x + shop.door.w / 2, FACADE_BASE + 3, { type: 'door', shop }); }
  function walkToNpc(npc, talk) { walkTo(npc.x, npc.y + 9, talk ? { type: 'talk', npc } : null); }

  function runPending(a) {
    if (a.type === 'talk') { rpg.player.dir = 'up'; startNpcDialogue(a.npc); }
  }

  // ── Mouse: Sierra-style Walk / Look / Talk cursors ──
  function toVirt(e) {
    const r = rpg.canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * VIRT_W, y: (e.clientY - r.top) / r.height * VIRT_H };
  }

  function hitTest(x, y) {
    const zone = currentZone();
    const inBox = (bx, by, bw, bh) => x >= bx && x < bx + bw && y >= by && y < by + bh;
    for (const n of [...zone.npcs].sort((a, b) => b.y - a.y)) {
      const s = depthScale(n.y), img = n.sprites.down[0], w = img.width * s, h = img.height * s;
      if (inBox(n.x - w / 2, n.y - h, w, h)) return { type: 'npc', obj: n };
    }
    for (const p of [...zone.props].sort((a, b) => b.y - a.y))
      if (inBox(p.x + p.ox, p.y + p.oy, p.img.width, p.img.height)) return { type: 'prop', obj: p };
    for (const s of zone.shops)
      if (inBox(s.x, s.top - 8, s.w, FACADE_BASE - s.top + 12)) return { type: 'shop', obj: s, npc: zone.npcs.find(n => n.shop === s) };
    return null;
  }

  function onCanvasMouseDown(e) {
    if (!rpg.active || rpg.inDialogue || rpg.entering) return;
    if (e.button === 2) { e.preventDefault(); cycleCursor(); return; }
    if (e.button !== 0) return;
    if (rpg.showingDesc) { hideDescription(); return; }
    const { x, y } = toVirt(e), hit = hitTest(x, y), mode = rpg.cursorMode;
    if (mode === 'look') {
      if (!hit) narrate(currentZone().name, 'Shops line the far side of the street. Somewhere, a radio is playing.');
      else if (hit.type === 'npc') showDescription(hit.obj);
      else if (hit.type === 'shop') hit.npc ? showDescription(hit.npc) : narrate(hit.obj.label, '');
      else narrate(hit.obj.look[0], hit.obj.look[1]);
    } else if (mode === 'talk') {
      const npc = hit && (hit.type === 'npc' ? hit.obj : hit.type === 'shop' ? hit.npc : null);
      if (npc) walkToNpc(npc, true);
      else narrate('…', hit ? "It doesn't have much to say." : "There's nobody there to talk to.");
    } else if (hit && hit.type === 'shop') walkToDoor(hit.obj);
    else if (hit && hit.type === 'npc') walkToNpc(hit.obj, false);
    else walkTo(x, y);
  }

  function onCanvasMouseMove(e) {
    if (!rpg.active || rpg.inDialogue) return;
    const { x, y } = toVirt(e);
    rpg.hover = hitTest(x, y);
  }

  function setCursorMode(mode) {
    rpg.cursorMode = mode;
    const vp = document.getElementById('rpgViewport');
    vp.classList.remove('cur-walk', 'cur-look', 'cur-talk');
    vp.classList.add('cur-' + mode);
    document.querySelectorAll('.rpg-mode').forEach(el => el.classList.toggle('active', el.dataset.mode === mode));
  }
  function cycleCursor() {
    const m = ['walk', 'look', 'talk'];
    setCursorMode(m[(m.indexOf(rpg.cursorMode) + 1) % m.length]);
  }

  // ── Player movement, zone changes and door triggers ──
  function changeZone(idx, x) {
    const p = rpg.player;
    rpg.zoneIdx = idx; p.x = x;
    rpg.nearNpc = null; rpg.path = null; rpg.pending = null; rpg.hover = null;
    rpg.walkers = []; rpg.particles = []; rpg.labelZone = null;
    if (!canMove(p.x, p.y)) {
      const c = nearestFree(Math.floor(p.x / GC), Math.floor(p.y / GC));
      if (c) { p.x = c.x * GC + 2; p.y = c.y * GC + 2; }
    }
    updateLocationLabel();
  }

  function enterShop(shop) {
    const npc = currentZone().npcs.find(n => n.shop === shop);
    if (!npc) return;
    rpg.entering = true; rpg.path = null; rpg.pending = null; rpg.keys = {};
    hideDescription();
    ditherDissolve(() => {
      rpg.entering = false;
      rpg.doorArmed = false;
      Object.assign(rpg.player, { x: shop.door.x + shop.door.w / 2, y: WALK_TOP + 6, dir: 'down' });
      startNpcDialogue(npc);
    });
  }

  function updatePlayer(dt) {
    const p = rpg.player;
    p.walking = false;
    if (rpg.entering) return;
    const spd = p.speed * rpg.speedMultiplier * dt * depthScale(p.y);
    const k = rpg.keys;
    let dx = (k.ArrowRight || k.KeyD ? 1 : 0) - (k.ArrowLeft || k.KeyA ? 1 : 0);
    let dy = (k.ArrowDown || k.KeyS ? 1 : 0) - (k.ArrowUp || k.KeyW ? 1 : 0);
    if (dx || dy) {
      rpg.path = null; rpg.pending = null;
      if (rpg.showingDesc) hideDescription();
      p.dir = dx < 0 ? 'left' : dx > 0 ? 'right' : dy < 0 ? 'up' : 'down';
      dx *= spd; dy *= spd * 0.7; // depth moves cover more ground, so they're slower
    } else if (rpg.path) {
      const wp = rpg.path[0], ex = wp.x - p.x, ey = wp.y - p.y, d = Math.hypot(ex, ey);
      if (d > 0.01) p.dir = Math.abs(ex) > Math.abs(ey) ? (ex < 0 ? 'left' : 'right') : (ey < 0 ? 'up' : 'down');
      if (d <= spd) {
        if (canMove(wp.x, wp.y)) { p.x = wp.x; p.y = wp.y; rpg.walkDist += d; p.walking = true; }
        rpg.path.shift();
        if (!rpg.path.length) {
          const a = rpg.pending;
          rpg.path = null; rpg.pending = null;
          if (a) runPending(a);
        }
      } else { dx = ex / d * spd; dy = ey / d * spd; }
    }
    if (dx || dy) {
      const ox = p.x, oy = p.y;
      if (canMove(p.x + dx, p.y)) p.x += dx;
      if (canMove(p.x, p.y + dy)) p.y += dy;
      const moved = Math.hypot(p.x - ox, p.y - oy);
      if (moved > 0.01) { p.walking = true; rpg.walkDist += moved; }
      else if (rpg.path) { rpg.path = null; rpg.pending = null; }
    }
    if (p.x > 316) { changeZone(rpg.zoneIdx + 1, 6); return; }
    if (p.x < 4 && rpg.zoneIdx > 0) { changeZone(rpg.zoneIdx - 1, 314); return; }
    const zone = currentZone(), code = ctrlAt(zone, p.x, p.y);
    if (code >= 2) {
      const targeted = rpg.pending && rpg.pending.shop === zone.shops[code - 2];
      if (rpg.doorArmed && (!rpg.path || targeted)) enterShop(zone.shops[code - 2]);
    } else rpg.doorArmed = true;
  }

  // ── Find scenario by ID (from pool or generated) ──
  function findScenario(id) {
    return S.scenarios.find(s => s.id === id)
      || S.favorites.find(s => s.id === id)
      || SCENARIO_POOL.find(s => s.id === id);
  }

  // ── Check if near an NPC ──
  function checkNpcProximity() {
    const p = rpg.player;
    let closest = null, best = 24;
    currentZone().npcs.forEach(n => {
      const d = Math.hypot(p.x - n.x, (p.y - n.y) * 1.3);
      if (d < best) { best = d; closest = n; }
    });
    rpg.nearNpc = closest;
    document.getElementById('rpgInteract').classList.toggle('active',
      !!closest && !rpg.inDialogue && !rpg.showingDesc && !rpg.entering);
  }

  // ── Narrator box (Look) ──
  function narrate(title, text, char, hint) {
    rpg.showingDesc = true;
    rpg.descNpc = null;
    document.getElementById('rpgDescTitle').textContent = title || '';
    const ch = document.getElementById('rpgDescChar');
    ch.textContent = char || '';
    ch.style.display = char ? '' : 'none';
    document.getElementById('rpgDescText').textContent = text || '';
    document.getElementById('rpgDescHint').textContent = hint || 'Click or ESC to close';
    document.getElementById('rpgDescOverlay').classList.add('active');
    document.getElementById('rpgInteract').classList.remove('active');
  }

  function showDescription(npc) {
    const sc = findScenario(npc.scenarioId) || npc.sc;
    if (!sc) return;
    narrate(sc.jp + ' — ' + sc.en, sc.ctx, sc.char, 'ENTER to talk · ESC to close');
    rpg.descNpc = npc;
  }

  function hideDescription() {
    rpg.showingDesc = false;
    rpg.descNpc = null;
    document.getElementById('rpgDescOverlay').classList.remove('active');
  }

  // ── Game loop ──
  function gameLoop(now) {
    if (!rpg.active) return;
    now = now || performance.now();
    const dt = rpg.lastT ? Math.min(3, (now - rpg.lastT) / (1000 / 60)) : 1;
    rpg.lastT = now;

    // Only simulate/draw the streetscape when not in splitscreen chat
    if (!rpg.inDialogue) {
      fitViewport();
      updatePlayer(dt);
      const zone = currentZone();
      updateNpcs(now);
      updateWalkers(dt, now);
      updateParticles(dt, zone);
      checkNpcProximity();
      render(now);
      if (rpg.labelZone !== zone) layoutLabels();
      updateNpcTag();
    }

    requestAnimationFrame(gameLoop);
  }

  // ── Location label ──
  function updateLocationLabel() {
    document.getElementById('rpgLocationLabel').textContent = currentZone().name;
  }

  // ── Start dialogue with NPC (splitscreen mode) ──
  function startNpcDialogue(npc) {
    const sc = findScenario(npc.scenarioId);
    if (!sc) return;

    rpg.inDialogue = true;
    rpg.path = null;
    rpg.pending = null;
    rpg.keys = {};
    hideDescription();

    // Load any saved conversation for this scenario
    const savedConvo = loadConvo(npc.scenarioId);
    rpg.dialogueState = {
      scenarioId: npc.scenarioId,
      scenario: sc,
      convo: [],
      phase: 'loading',
    };

    document.getElementById('rpgInteract').classList.remove('active');
    document.getElementById('rpgLocationLabel').style.display = 'none';

    // Show splitscreen view — scene background on left, chat on right
    const sceneView = document.getElementById('rpgSceneView');
    const sceneHalf = document.getElementById('rpgSceneHalf');
    const chatName = document.getElementById('rpgChatCharName');
    const chatMessages = document.getElementById('rpgChatMessages');
    const chatInput = document.getElementById('rpgChatInput');

    // Render the scenario background SVG into the scene half
    sceneHalf.innerHTML = renderScene(sc) +
      `<div class="rpg-scene-label">${escHtml(sc.jp)} — ${escHtml(sc.en)}</div>`;
    chatName.textContent = escHtml(sc.char);
    chatInput.value = '';

    sceneView.classList.add('active');
    updateFavBtn();

    // Build system prompt — buildSysPrompt sets S.sysPrompt (no return value)
    buildSysPrompt(sc);
    rpg.dialogueState.sysPrompt = S.sysPrompt;

    if (savedConvo && savedConvo.length > 0) {
      // Restore saved conversation — rebuild display annotations
      rpg.dialogueState.convo = savedConvo.map(m => {
        const o = { role: m.role, content: m.content };
        if (m.divider) o.divider = true;
        else if (m.role === 'assistant') o.display = safeAnnotated(buildAnnotated(m.content));
        return o;
      });
      // If conversation has episodes, rebuild system prompt with continuity
      if (savedConvo.some(m => m.divider)) {
        const lastDivIdx = savedConvo.reduce((acc, m, i) => m.divider ? i : acc, -1);
        const preEpisode = savedConvo.slice(0, lastDivIdx).filter(m => !m.divider);
        if (preEpisode.length > 0) {
          const recentPre = preEpisode.slice(-10).map(m => `${m.role}: ${m.content}`).join('\n');
          rpg.dialogueState.sysPrompt += `\n\nEPISODE CONTINUITY — This is NOT the first meeting. The student and your character have an ongoing relationship.\nPrevious conversation excerpt:\n${recentPre}\nReference previous interactions naturally. Show that the relationship has progressed.`;
        }
      }
      rpg.dialogueState.phase = 'chat';
      rpgRenderChatMessages();
      setTimeout(() => document.getElementById('rpgChatInput').focus(), 100);
    } else {
      // Fresh conversation — get opening line
      chatMessages.innerHTML = '<div style="color:#5a5a7a;font-size:12px;text-align:center;padding:20px;font-family:Nunito Sans,sans-serif">Starting conversation...</div>';

      claude(
        [{ role: 'user', content: 'Start the scene. Greet me in character with one short line at my level.' }],
        rpg.dialogueState.sysPrompt,
        800, null, CHAT_OPTS
      ).then(reply => {
        const { correction: corr, clean } = extractCorrection(reply);
        const msg = { role: 'assistant', content: clean, correction: corr, display: safeAnnotated(buildAnnotated(clean)) };
        rpg.dialogueState.convo.push(msg);
        rpg.dialogueState.phase = 'chat';
        rpgRenderChatMessages();
        saveConvo(npc.scenarioId, rpg.dialogueState.convo);
        setTimeout(() => document.getElementById('rpgChatInput').focus(), 100);
      }).catch(err => {
        chatMessages.innerHTML = '<div style="color:#cc4444;font-size:12px;text-align:center;padding:20px;font-family:Nunito Sans,sans-serif">Connection error. Press ESC to go back.</div>';
      });
    }
  }

  // ── Render chat messages in splitscreen ──
  window.rpgRenderChatMessages = function rpgRenderChatMessages() {
    const ds = rpg.dialogueState;
    if (!ds) return;
    const chatMessages = document.getElementById('rpgChatMessages');

    // Temporarily swap global state so renderMessages() renders RPG conversation
    const savedConvo = S.convo;
    const savedScenario = S.scenario;
    const savedSierra = S.sierraMode;
    S.convo = ds.convo;
    S.scenario = ds.scenario;
    S.sierraMode = true;

    chatMessages.innerHTML = renderMessages();
    restoreAudioPlayer();

    // Restore global state
    S.convo = savedConvo;
    S.scenario = savedScenario;
    S.sierraMode = savedSierra;

    // Auto-scroll to bottom
    chatMessages.scrollTop = chatMessages.scrollHeight;
  };

  // Helper: extract correction from Claude reply
  function extractCorrection(reply) {
    const corrRx = /\[Corrections?:\s*([\s\S]*?)\]?\s*$/i;
    const match = reply.match(corrRx);
    return {
      correction: match ? match[1].replace(/\[\[([^\[\]|]+)\|[^\[\]]+\]\]/g, '$1').trim() : null,
      clean: reply.replace(corrRx, '').trim(),
    };
  }

  // ── Send player message in splitscreen chat ──
  window.rpgSendChatMsg = function() {
    const input = document.getElementById('rpgChatInput');
    let txt = input.value.trim();
    if (!txt || !rpg.dialogueState) return;

    // Convert romaji to hiragana
    if (/^[a-zA-Z\s.,!?]+$/.test(txt) && typeof wanakana !== 'undefined') {
      txt = wanakana.toHiragana(txt, { IMEMode: true });
    }

    const ds = rpg.dialogueState;
    ds.convo.push({ role: 'user', content: txt });
    input.value = '';
    saveConvo(ds.scenarioId, ds.convo);

    // Show user message + loading indicator
    rpgRenderChatMessages();
    const chatMessages = document.getElementById('rpgChatMessages');
    chatMessages.innerHTML += '<div style="color:#5a5a7a;font-size:12px;padding:8px;font-family:Nunito Sans,sans-serif"><span class="spin" style="display:inline-block;width:12px;height:12px;border:1px solid #2a2a3a;border-top-color:#5a5a7a;border-radius:50%;animation:spin 0.6s linear infinite;vertical-align:middle;margin-right:6px"></span>...</div>';
    chatMessages.scrollTop = chatMessages.scrollHeight;

    // Build messages for Claude — send last 30 real messages (skip episode dividers)
    const recentConvo = ds.convo.filter(m => !m.divider).slice(-30);
    const messages = recentConvo.map(m => ({ role: m.role, content: m.content }));

    // Vocab reinforcement: same one-word nudge as regular sendMsg
    const nudge = vocabNudge(ds.convo);
    if (nudge) messages.push({ role: 'user', content: nudge });
    messages.push({ role: 'user', content: correctionScope(txt) });
    messages.push({ role: 'user', content: lengthHint() });

    claude(messages, ds.sysPrompt, 500, null, CHAT_OPTS).then(reply => {
      const { correction: corr, clean } = extractCorrection(reply);
      if (corr) logMistake({ src: 'r', wrote: txt, fix: corr });
      const msg = { role: 'assistant', content: clean, correction: corr, display: safeAnnotated(buildAnnotated(clean)) };
      ds.convo.push(msg);
      // Rolling trim — keep last MAX_MSGS_PER_CONVO in memory
      if (ds.convo.length > MAX_MSGS_PER_CONVO) {
        ds.convo = ds.convo.slice(-MAX_MSGS_PER_CONVO);
      }
      rpgRenderChatMessages();
      saveConvo(ds.scenarioId, ds.convo);
    }).catch(err => {
      ds.convo.push({ role: 'assistant', content: 'すみません、エラーが発生しました。もう一度お願いします。', display: '<span style="color:#cc4444">Error — try again</span>' });
      rpgRenderChatMessages();
    });
  };

  // ── Fast forward — skip to next meeting/episode ──
  window.rpgFastForward = function() {
    const ds = rpg.dialogueState;
    if (!ds || ds.phase !== 'chat') return;
    fastForward({
      sc: ds.scenario,
      btnId: 'rpgFfBtn',
      getConvo: () => ds.convo,
      pushMsg: msg => {
        const full = { ...msg };
        if (msg.role === 'assistant' && msg.content) {
          full.display = safeAnnotated(buildAnnotated(msg.content));
        }
        ds.convo.push(full);
        if (ds.convo.length > MAX_MSGS_PER_CONVO) ds.convo = ds.convo.slice(-MAX_MSGS_PER_CONVO);
        if (!msg.divider) ds.sysPrompt = S.sysPrompt;
      },
      updateView: () => {
        rpgRenderChatMessages();
        saveConvo(ds.scenarioId, ds.convo);
        setTimeout(() => document.getElementById('rpgChatInput')?.focus(), 100);
      },
    });
  };

  // ── Leave chat / close splitscreen ──
  // Update the ☆/★ favourite button to reflect current state
  function updateFavBtn() {
    const btn = document.getElementById('rpgFavBtn');
    if (!btn || !rpg.dialogueState) return;
    const isFav = S.favorites.some(f => f.id === rpg.dialogueState.scenarioId);
    btn.innerHTML = IC.star;
    btn.classList.toggle('active', isFav);
    btn.title = isFav ? 'Remove from favourites' : 'Add to favourites';
  }

  window.rpgToggleFavorite = function() {
    if (!rpg.dialogueState) return;
    const sc = rpg.dialogueState.scenario;
    const id = rpg.dialogueState.scenarioId;
    // Temporarily set S.scenario so toggleFavorite can capture convo
    const prevScenario = S.scenario;
    const prevConvo = S.convo;
    S.scenario = sc;
    S.convo = rpg.dialogueState.convo;
    toggleFavorite(id);
    S.scenario = prevScenario;
    S.convo = prevConvo;
    updateFavBtn();
    refreshFavorites();
  };

  // Re-mark favourites in the current street; regenerate other favourite streets lazily
  function refreshFavorites() {
    const favIds = new Set(S.favorites.map(f => f.id)), fzc = favZoneCount();
    Object.keys(rpg.zones).forEach(k => { if (+k < fzc && +k !== rpg.zoneIdx) delete rpg.zones[k]; });
    const z = rpg.zones[rpg.zoneIdx];
    if (!z) return;
    z.shops.forEach(s => { s.isFav = favIds.has(s.sc.id); });
    z.npcs.forEach(n => { n.isFav = favIds.has(n.scenarioId); });
    z.bg = null;
    rpg.labelZone = null;
  }

  window.rpgLeaveChat = function() {
    closeDialogue();
  };

  // ── Close dialogue ──
  function closeDialogue() {
    cancelSpeech();
    rpg.inDialogue = false;
    rpg.dialogueState = null;
    document.getElementById('rpgSceneView').classList.remove('active');
    document.getElementById('rpgLocationLabel').style.display = '';
    document.getElementById('rpgStatusMsg').textContent = 'Use arrow keys to walk. Approach characters to talk.';
  }

  // ── Keyboard handling ──
  function onKeyDown(e) {
    if (!rpg.active) return;

    // Don't capture keys when typing in chat input
    if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') {
      if (e.code === 'Escape') {
        e.target.blur();
        e.preventDefault();
      }
      return;
    }

    if (rpg.entering) { e.preventDefault(); return; }
    rpg.keys[e.code] = true;

    if (e.code === 'Escape') {
      if (rpg.showingDesc) {
        hideDescription();
      } else if (rpg.inDialogue) {
        closeDialogue();
      } else {
        rpgExit();
      }
      e.preventDefault();
      return;
    }

    // Space: show character description
    if (e.code === 'Space') {
      if (rpg.showingDesc) {
        hideDescription();
      } else if (rpg.nearNpc && !rpg.inDialogue) {
        showDescription(rpg.nearNpc);
      }
      e.preventDefault();
      return;
    }

    // Enter: start conversation (from description or proximity)
    if (e.code === 'Enter' && !e.shiftKey) {
      const target = rpg.showingDesc ? rpg.descNpc : null;
      if (target) {
        hideDescription();
        if (rpg.nearNpc === target) startNpcDialogue(target);
        else walkToNpc(target, true);
      } else if (rpg.nearNpc && !rpg.inDialogue) {
        hideDescription();
        startNpcDialogue(rpg.nearNpc);
      }
      e.preventDefault();
      return;
    }

    // Prevent page scroll
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
  }

  function onKeyUp(e) {
    rpg.keys[e.code] = false;
  }

  // ── Conversation persistence ──
  // Store only role+content, cap at 50 messages per scenario to manage size
  const CONVO_KEY = 'renshuu_rpg_convos';
  const MAX_MSGS_PER_CONVO = 50;

  function loadAllConvos() {
    try { return JSON.parse(localStorage.getItem(CONVO_KEY)) || {}; }
    catch { return {}; }
  }

  function saveConvo(scenarioId, convo) {
    const all = loadAllConvos();
    // Store only role + content (strip display, correction, etc to save space)
    const trimmed = convo.slice(-MAX_MSGS_PER_CONVO).map(m => {
      const o = { role: m.role, content: m.content };
      if (m.divider) o.divider = true;
      return o;
    });
    all[scenarioId] = trimmed;
    localStorage.setItem(CONVO_KEY, JSON.stringify(all));
    rpg._convoCache = all; // refresh cache for speech bubble indicators
    // Sync back to favorite if one exists (keeps regular mode in sync)
    const fav = S.favorites && S.favorites.find(f => f.id === scenarioId);
    if (fav) {
      fav.convo = trimmed;
      saveFavorites();
    }
  }

  function loadConvo(scenarioId) {
    // Favorite conversations from regular mode always take priority
    const fav = S.favorites && S.favorites.find(f => f.id === scenarioId);
    if (fav && fav.convo && fav.convo.length > 0) {
      const imported = fav.convo.map(m => ({ role: m.role, content: m.content }));
      // Sync into RPG storage so it stays current
      const all = loadAllConvos();
      all[scenarioId] = imported.slice(-MAX_MSGS_PER_CONVO);
      localStorage.setItem(CONVO_KEY, JSON.stringify(all));
      rpg._convoCache = all;
      return imported;
    }
    const all = loadAllConvos();
    return all[scenarioId] || null;
  }

  function clearAllConvos() {
    localStorage.removeItem(CONVO_KEY);
    rpg._convoCache = {};
  }

  // ── Reset: wipe conversations, regenerate scenarios & zones ──
  window.rpgReset = function() {
    if (!confirm('Reset all conversations and regenerate the town?')) return;
    clearAllConvos();
    // Clear session scenarios so they regenerate
    sessionStorage.removeItem('renshuu_scenarios');
    sessionStorage.removeItem('renshuu_eng_scenarios');
    rpg.zones = {};
    rpg.zoneIdx = 0;
    rpg.nearNpc = null;
    rpg.path = null;
    rpg.pending = null;
    rpg.walkers = [];
    rpg.particles = [];
    rpg.labelZone = null;
    Object.assign(rpg.player, { x: 160, y: 150, dir: 'down' });
    if (rpg.inDialogue) closeDialogue();
    updateLocationLabel();
  };

  // ── Dithering dissolve transition ──
  const BAYER8 = [
     0,32, 8,40, 2,34,10,42,
    48,16,56,24,50,18,58,26,
    12,44, 4,36,14,46, 6,38,
    60,28,52,20,62,30,54,22,
     3,35,11,43, 1,33, 9,41,
    51,19,59,27,49,17,57,25,
    15,47, 7,39,13,45, 5,37,
    63,31,55,23,61,29,53,21
  ];

  function ditherDissolve(onComplete) {
    const cvs = document.createElement('canvas');
    cvs.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;z-index:10000;image-rendering:pixelated;pointer-events:none';
    const W = 160, H = 100;
    cvs.width = W;
    cvs.height = H;
    document.body.appendChild(cvs);
    const ctx = cvs.getContext('2d');

    const totalSteps = 64;
    let step = 0;
    const img = ctx.createImageData(W, H);

    function frame() {
      const threshold = step;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const bval = BAYER8[(y & 7) * 8 + (x & 7)];
          if (bval < threshold) {
            const idx = (y * W + x) * 4;
            img.data[idx] = 0;
            img.data[idx + 1] = 0;
            img.data[idx + 2] = 0;
            img.data[idx + 3] = 255;
          }
        }
      }
      ctx.putImageData(img, 0, 0);
      step += 2;
      if (step <= totalSteps) {
        requestAnimationFrame(frame);
      } else {
        onComplete();
        setTimeout(() => cvs.remove(), 400);
      }
    }
    requestAnimationFrame(frame);
  }

  // ── Launch RPG world ──
  function rpgInit() {
    const world = document.getElementById('rpgWorld');
    world.classList.add('active');
    rpg.active = true;
    window._rpg = rpg;

    rpg.canvas = document.getElementById('rpgCanvas');
    rpg.ctx = rpg.canvas.getContext('2d');
    rpg.canvas.width = VIRT_W;
    rpg.canvas.height = VIRT_H;
    rpg.ctx.imageSmoothingEnabled = false;

    Object.assign(rpg.player, { x: 160, y: 150, dir: 'down', walking: false });
    Object.assign(rpg, {
      score: 0, zones: {}, zoneIdx: 0, view: null, labelZone: null, walkers: [], particles: [],
      path: null, pending: null, doorArmed: true, entering: false, hover: null, lastT: 0,
    });
    world.classList.toggle('crt-on', localStorage.getItem('renshuu_rpg_crt') === '1');
    setCursorMode(rpg.cursorMode);
    updateTimeBtn();
    updateCrtBtn();
    updateLocationLabel();

    document.getElementById('rpgScore').textContent = 'Score: 0 of 100';
    document.getElementById('rpgStatusMsg').textContent = 'Use arrow keys to walk. Approach characters to talk.';

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', onResize);
    if (!rpg.mouseBound) {
      rpg.canvas.addEventListener('mousedown', onCanvasMouseDown);
      rpg.canvas.addEventListener('mousemove', onCanvasMouseMove);
      rpg.canvas.addEventListener('mouseleave', () => { rpg.hover = null; });
      rpg.canvas.addEventListener('contextmenu', e => e.preventDefault());
      document.getElementById('rpgDescOverlay').addEventListener('click', hideDescription);
      rpg.mouseBound = true;
    }

    requestAnimationFrame(gameLoop);
  }

  function onResize() { rpg.view = null; }

  window.rpgLaunch = function() {
    ditherDissolve(rpgInit);
  };

  // ── Exit RPG world ──
  window.rpgExit = function() {
    rpg.active = false;
    rpg.keys = {};
    const world = document.getElementById('rpgWorld');
    world.classList.remove('active');
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('resize', onResize);
    if (rpg.inDialogue) closeDialogue();
  };

  // ── Toggle speed ──
  window.rpgToggleSpeed = function() {
    rpg.speedMultiplier = rpg.speedMultiplier === 1 ? 2.5 : 1;
    document.getElementById('rpgStatusMsg').textContent =
      rpg.speedMultiplier > 1 ? 'Speed: FAST' : 'Speed: Normal';
  };

  window.rpgSetCursor = setCursorMode;

  window.rpgCycleTime = function() {
    const opts = [null, 'day', 'dusk', 'night', 'dawn'];
    rpg.timeOverride = opts[(opts.indexOf(rpg.timeOverride) + 1) % opts.length];
    updateTimeBtn();
  };
  function updateTimeBtn() {
    const t = rpg.timeOverride;
    document.getElementById('rpgTimeBtn').textContent = 'Time: ' + (t ? t[0].toUpperCase() + t.slice(1) : 'Auto');
  }

  window.rpgToggleCrt = function() {
    const world = document.getElementById('rpgWorld');
    const on = !world.classList.contains('crt-on');
    world.classList.toggle('crt-on', on);
    localStorage.setItem('renshuu_rpg_crt', on ? '1' : '0');
    updateCrtBtn();
  };
  function updateCrtBtn() {
    document.getElementById('rpgCrtBtn').textContent = 'CRT: ' + (document.getElementById('rpgWorld').classList.contains('crt-on') ? 'On' : 'Off');
  }

})();
