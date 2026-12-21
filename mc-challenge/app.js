(function () {
  'use strict';

  let DATA = Array.isArray(window.MC_QUESTIONS) ? window.MC_QUESTIONS : [];
  const $ = (id) => document.getElementById(id);
  const STORAGE = {
    progress: 'aristo_mc_progress_v2',
    profile: 'aristo_mc_profile_v2',
    completions: 'aristo_mc_completions_v2',
    best: 'aristo_mc_best_v1',
    legacyWrong: 'aristo_mc_wrong_v1',
  };

  const state = {
    questions: [],
    idx: 0,
    score: 0,
    correct: 0,
    answers: [],
    selected: null,
    answered: false,
    timed: true,
    config: null,
    timerId: null,
    timerDeadline: 0,
    timerLimit: 0,
    quizStart: 0,
    count: 10,
    scope: 'all',
    profile: '同學',
    progress: {},
    completions: 0,
    completedThisQuiz: false,
  };

  function safeGet(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : raw;
    } catch { return fallback; }
  }
  function safeSet(key, value) {
    try { localStorage.setItem(key, String(value)); } catch {}
  }
  function loadProgress() {
    try {
      const obj = JSON.parse(safeGet(STORAGE.progress, '{}'));
      return obj && typeof obj === 'object' ? obj : {};
    } catch { return {}; }
  }
  function saveProgress() {
    try { localStorage.setItem(STORAGE.progress, JSON.stringify(state.progress)); } catch {}
  }
  function loadProfile() {
    try { return JSON.parse(safeGet(STORAGE.profile, '"同學"')) || '同學'; } catch { return '同學'; }
  }
  function saveProfile() { safeSet(STORAGE.profile, JSON.stringify(state.profile)); }
  function loadNum(key, fallback = 0) {
    const v = Number(safeGet(key, fallback));
    return Number.isFinite(v) ? v : fallback;
  }
  function saveNum(key, v) { safeSet(key, v); }
  function keyOf(q) { return q.lang + ':' + q.id; }
  function recOf(q) { return state.progress[keyOf(q)]; }
  function ensureRec(q) {
    const k = keyOf(q);
    if (!state.progress[k] || typeof state.progress[k] !== 'object') {
      state.progress[k] = { attempts: 0, correct: 0, wrong: 0, streak: 0, inReview: false, marked: false, lastSeen: 0 };
    }
    const r = state.progress[k];
    if (typeof r.attempts !== 'number') r.attempts = 0;
    if (typeof r.correct !== 'number') r.correct = 0;
    if (typeof r.wrong !== 'number') r.wrong = 0;
    if (typeof r.streak !== 'number') r.streak = 0;
    if (typeof r.inReview !== 'boolean') r.inReview = false;
    if (typeof r.marked !== 'boolean') r.marked = false;
    return r;
  }
  function isInReview(q) { const r = recOf(q); return !!(r && r.inReview); }
  function isMarked(q) { const r = recOf(q); return !!(r && r.marked); }
  function isUntried(q) { const r = recOf(q); return !r || (r.attempts || 0) === 0; }

  function totalStats() {
    let attempts = 0, correct = 0, review = 0, marked = 0;
    for (const r of Object.values(state.progress)) {
      if (!r || typeof r !== 'object') continue;
      attempts += Number(r.attempts) || 0;
      correct += Number(r.correct) || 0;
      if (r.inReview) review += 1;
      if (r.marked) marked += 1;
    }
    return { attempts, correct, review, marked, accuracy: attempts ? Math.round((correct / attempts) * 100) : 0 };
  }

  const BOOK_ORDER = ['1A', '1B', '2A', '2B', '2C', '3', '4', '5', '6', '7', '8'];
  function bookRank(b) { const i = BOOK_ORDER.indexOf(b); return i < 0 ? 99 : i; }

  function normalizeImageUrl(name) {
    const s = String(name == null ? '' : name).trim();
    if (!s) return '';
    if (/^data:/i.test(s)) return s;
    if (/^https?:\/\//i.test(s)) {
      const m = s.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([A-Za-z0-9_-]+)/);
      if (m) return `https://drive.google.com/thumbnail?id=${m[1]}&sz=w1200`;
      return s;
    }
    return 'images/' + encodeURIComponent(s);
  }

  function cellVal(cell) {
    if (!cell) return '';
    if (typeof cell.v === 'string') return cell.v.trim();
    if (cell.f != null && cell.f !== '') return String(cell.f).trim();
    if (cell.v != null) return String(cell.v).trim();
    return '';
  }

  function parseGvizTable(gviz) {
    const table = gviz && gviz.table;
    if (!table) return [];
    let cols = (table.cols || []).map(c => String((c && (c.label || c.id)) || '').trim());
    let rawRows = (table.rows || []).slice();
    if (cols.filter(Boolean).length < 5 && rawRows.length) {
      cols = (rawRows[0].c || []).map(cellVal);
      rawRows = rawRows.slice(1);
    }
    const col = {};
    cols.forEach((name, i) => { if (name && col[name] == null) col[name] = i; });
    const get = (cells, name) => {
      const i = col[name];
      if (i == null) return '';
      const cell = cells[i];
      return cell ? cellVal(cell) : '';
    };
    const records = [];
    for (const row of rawRows) {
      const cells = row.c || [];
      const id = get(cells, '題目ID') || get(cells, 'id');
      const question = get(cells, '題幹') || get(cells, 'question');
      if (!id || !question) continue;
      const langRaw = (get(cells, '語言') || get(cells, 'lang')).toUpperCase();
      const lang = langRaw === 'EN' || langRaw === 'ZH' ? langRaw : (/[\u4e00-\u9fff]/.test(question) ? 'ZH' : 'EN');
      const book = get(cells, '冊') || get(cells, 'book');
      const ch = get(cells, '章號') || get(cells, '課次') || get(cells, 'ch');
      const difficulty = get(cells, '難度') || '中';
      const diffMap = { '易': 1, '中': 2, '難': 3 };
      const diffScore = Number(get(cells, '難度分')) || diffMap[difficulty] || 2;
      const timeLimit = 60;
      const points = Number(get(cells, '分數')) || (diffScore === 1 ? 100 : diffScore === 3 ? 200 : 150);
      const opts = { A: get(cells, 'A'), B: get(cells, 'B'), C: get(cells, 'C'), D: get(cells, 'D') };
      const answer = (get(cells, '正解') || get(cells, '答案')).toUpperCase();
      const answerText = get(cells, '正解文字') || opts[answer] || '';
      const images = [];
      const imageCols = ['題幹圖片URL', '選項A圖片URL', '選項B圖片URL', '選項C圖片URL', '選項D圖片URL',
        '圖片連結1', '圖片連結2', '圖片連結', '圖片URL', '圖片檔名', '題幹圖片檔名',
        '選項A圖片檔名', '選項B圖片檔名', '選項C圖片檔名', '選項D圖片檔名'];
      for (const cname of imageCols) {
        const raw = get(cells, cname);
        if (!raw) continue;
        for (const part of raw.split(/[;\n]+/).map(x => x.trim()).filter(Boolean)) {
          if (!images.includes(part)) images.push(part);
        }
      }
      const hasImage = (get(cells, '有圖') === '有') || images.length > 0 || Object.values(opts).some(v => v.includes('[圖片選項]'));
      records.push({
        id, lang, book, ch, chEn: get(cells, '章節_EN'), chZh: get(cells, '章節_ZH'),
        version: get(cells, '版本'), difficulty, diffScore, timeLimit, points,
        question, options: opts, answer, answerText,
        hint: get(cells, '提示'), explanation: get(cells, '解題'),
        groupInstruction: get(cells, '題組指示'), groupData: get(cells, '題組資料/表格') || get(cells, '題組資料'),
        hasImage, images, skill: get(cells, '評核技能') || get(cells, '技巧'),
        skillScore: get(cells, '評核分數'), tag: get(cells, '標籤'), sourceFile: get(cells, '來源檔'),
      });
    }
    return records;
  }

  function loadSheetData(sheetId, sheetName, gid, timeoutMs = 9000) {
    return new Promise(resolve => {
      if (!sheetId) { resolve(null); return; }
      const cb = '__mcSheet_' + Math.random().toString(36).slice(2);
      const script = document.createElement('script');
      let done = false;
      const finish = (data) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { delete window[cb]; } catch { window[cb] = undefined; }
        if (script.parentNode) script.parentNode.removeChild(script);
        resolve(data);
      };
      const timer = setTimeout(() => finish(null), timeoutMs);
      window[cb] = (gviz) => {
        try { finish(parseGvizTable(gviz)); } catch { finish(null); }
      };
      const base = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/gviz/tq?tqx=out:json;responseHandler=${cb}&headers=1&t=${Date.now()}`;
      script.src = gid ? `${base}&gid=${encodeURIComponent(gid)}` : `${base}&sheet=${encodeURIComponent(sheetName || '題目')}`;
      script.onerror = () => finish(null);
      document.head.appendChild(script);
    });
  }

  function getSheetConfig() {
    const p = new URLSearchParams(location.search);
    const cfg = window.MC_SHEET_CONFIG || {};
    return {
      sheetId: p.get('sheet') || cfg.sheetId || '',
      sheetName: p.get('sheetName') || cfg.sheetName || '遊戲題庫',
      gid: p.get('gid') || cfg.gid || '',
    };
  }

  function setSheetStatus(html, cls) {
    const el = $('sheet-status');
    if (!el) return;
    if (!html) { el.classList.add('hidden'); return; }
    el.innerHTML = html;
    el.className = 'sheet-status ' + (cls || '');
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function showScreen(name) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    $('screen-' + name).classList.add('active');
    $('btn-home').classList.toggle('hidden', name === 'start');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderProfile() {
    $('profile-name').textContent = state.profile || '同學';
  }

  function renderDashboard() {
    const s = totalStats();
    $('stat-acc').textContent = s.accuracy + '%';
    $('stat-completions').textContent = String(state.completions);
    $('stat-review').textContent = String(s.review);
    $('stat-marked').textContent = String(s.marked);
    $('stat-total').textContent = DATA.length.toLocaleString();
    const banner = $('review-banner');
    if (s.review > 0) {
      banner.textContent = `你有 ${s.review} 題曾是錯題仍未掌握，系統已安排在往後測驗中優先重現。`;
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }
    $('bank-summary').innerHTML = `題庫共 <span id="stat-total">${DATA.length.toLocaleString()}</span> 題；答錯而未連續答對兩次嘅題目會優先再出。`;
  }

  function populateBooks() {
    const books = [...new Set(DATA.map(q => q.book).filter(Boolean))].sort((a, b) => bookRank(a) - bookRank(b));
    const sel = $('f-book');
    const old = sel.value;
    sel.innerHTML = '<option value="ALL">全部冊</option>' + books.map(b => `<option value="${b}">${b}</option>`).join('');
    if ([...sel.options].some(o => o.value === old)) sel.value = old;
  }

  function filteredPool() {
    const lang = $('f-lang').value;
    const book = $('f-book').value;
    const chapter = $('f-chapter').value;
    const diff = $('f-diff').value;
    return DATA.filter(q => {
      if (lang !== 'BOTH' && q.lang !== lang) return false;
      if (book !== 'ALL' && q.book !== book) return false;
      if (chapter !== 'ALL' && String(q.ch) !== String(chapter)) return false;
      if (diff !== 'ALL' && q.difficulty !== diff) return false;
      return true;
    });
  }

  function scopedPool(base) {
    if (state.scope === 'review') return base.filter(isInReview);
    if (state.scope === 'marked') return base.filter(isMarked);
    if (state.scope === 'new') return base.filter(isUntried);
    return base;
  }

  function populateChapters() {
    const lang = $('f-lang').value;
    const book = $('f-book').value;
    const items = DATA.filter(q => (lang === 'BOTH' || q.lang === lang) && (book === 'ALL' || q.book === book));
    const map = new Map();
    for (const q of items) {
      const ch = String(q.ch || '');
      if (!ch) continue;
      if (!map.has(ch)) {
        const title = q.lang === 'EN' ? (q.chEn || q.chZh || '') : (q.chZh || q.chEn || '');
        map.set(ch, { ch, title });
      }
    }
    const chapters = [...map.values()].sort((a, b) => Number(a.ch) - Number(b.ch));
    const sel = $('f-chapter');
    const old = sel.value;
    sel.innerHTML = '<option value="ALL">全部章節</option>' + chapters.map(c => `<option value="${c.ch}">第 ${c.ch} 章${c.title ? ' · ' + escapeHtml(c.title) : ''}</option>`).join('');
    if ([...sel.options].some(o => o.value === old)) sel.value = old;
  }

  function updateAvailable() {
    const pool = scopedPool(filteredPool());
    $('available-count').textContent = `可出題：${pool.length.toLocaleString()} 題`;
    const btn = $('btn-start');
    if (btn) btn.disabled = pool.length === 0;
  }

  function refreshDataViews() {
    if (!DATA.length) return;
    renderDashboard();
    populateBooks();
    populateChapters();
    updateAvailable();
  }

  function pickQuestions(pool, count) {
    if (!pool.length) return [];
    const shuffleOn = $('f-shuffle').checked;
    const n = Math.min(count, pool.length);
    if (state.scope === 'all') {
      const reviewPool = pool.filter(isInReview);
      const normalPool = pool.filter(q => !isInReview(q));
      if (reviewPool.length && normalPool.length) {
        const reviewTake = Math.min(reviewPool.length, Math.max(1, Math.ceil(n * 0.6)));
        const rp = shuffleOn ? shuffle(reviewPool) : reviewPool.slice();
        const np = shuffleOn ? shuffle(normalPool) : normalPool.slice();
        const picked = rp.slice(0, reviewTake).concat(np.slice(0, n - reviewTake));
        if (picked.length < n) {
          const extra = rp.slice(reviewTake).concat(np.slice(n - reviewTake));
          picked.push(...extra.slice(0, n - picked.length));
        }
        return shuffleOn ? shuffle(picked) : picked;
      }
    }
    const arr = shuffleOn ? shuffle(pool) : pool.slice();
    return arr.slice(0, n);
  }

  function startQuiz(pool, options = {}) {
    if (!pool.length) {
      alert('沒有符合條件的題目，請調整篩選或出題範圍。');
      return;
    }
    const count = options.limit || state.count || 10;
    const questions = pickQuestions(pool, count);
    state.questions = questions;
    state.idx = 0;
    state.score = 0;
    state.correct = 0;
    state.answers = [];
    state.selected = null;
    state.answered = false;
    state.timed = $('f-timer').checked;
    state.completedThisQuiz = false;
    state.config = {
      count,
      scope: state.scope,
      lang: $('f-lang').value,
      book: $('f-book').value,
      chapter: $('f-chapter').value,
      diff: $('f-diff').value,
      timed: state.timed,
      shuffle: $('f-shuffle').checked,
      limit: options.limit || null,
    };
    state.quizStart = Date.now();
    showScreen('quiz');
    renderQuestion();
  }

  function clearTimer() {
    if (state.timerId) { clearInterval(state.timerId); state.timerId = null; }
  }

  function startTimer(seconds) {
    clearTimer();
    state.timerLimit = seconds;
    if (!state.timed) {
      $('timer-fill').style.width = '100%';
      $('timer-fill').className = 'timer-fill';
      $('timer-text').textContent = '練習模式';
      return;
    }
    state.timerDeadline = Date.now() + seconds * 1000;
    updateTimerUI(seconds);
    state.timerId = setInterval(() => {
      if (state.answered) return;
      const remain = Math.max(0, (state.timerDeadline - Date.now()) / 1000);
      updateTimerUI(remain);
      if (remain <= 0) {
        clearTimer();
        submitAnswer(null, true);
      }
    }, 100);
  }

  function updateTimerUI(remain) {
    const limit = state.timerLimit || 60;
    const pct = Math.max(0, Math.min(100, (remain / limit) * 100));
    const bar = $('timer-fill');
    bar.style.width = pct + '%';
    bar.className = 'timer-fill' + (remain <= 5 ? ' danger' : remain <= 10 ? ' warn' : '');
    $('timer-text').textContent = `⏱ ${Math.ceil(remain)}s`;
  }

  function cleanStem(stem) {
    return String(stem || '').replace(/\[圖片\]/g, '').replace(/\n{3,}/g, '\n\n').trim();
  }

  function renderBookmarkButton(q) {
    const btn = $('btn-bookmark');
    const marked = isMarked(q);
    btn.textContent = marked ? '★ 已標記' : '☆ 標記';
    btn.classList.toggle('active', marked);
    btn.disabled = false;
  }

  function renderQuestion() {
    const q = state.questions[state.idx];
    if (!q) { showResult(); return; }
    state.selected = null;
    state.answered = false;
    clearTimer();

    $('q-progress-text').textContent = `第 ${state.idx + 1} / ${state.questions.length} 題`;
    $('lang-badge').textContent = q.lang === 'EN' ? 'English' : '中文';
    $('score-now').textContent = state.score.toLocaleString();
    $('progress-fill').style.width = `${(state.idx / state.questions.length) * 100}%`;

    const chips = [];
    if (q.book) chips.push(q.book);
    if (q.ch) chips.push((q.lang === 'EN' ? 'Ch ' : '第 ') + q.ch + (q.lang === 'EN' ? '' : ' 章'));
    if (q.difficulty) chips.push(q.difficulty);
    if (q.version) chips.push(q.version);
    if (q.skill) chips.push(q.skill);
    if (q.tag) chips.push(q.tag);
    $('q-meta').innerHTML = chips.map(c => {
      const diffCls = ['易', '中', '難'].includes(c) ? ` diff-${c}` : '';
      return `<span class="meta-chip${diffCls}">${escapeHtml(c)}</span>`;
    }).join('');
    renderBookmarkButton(q);

    const gi = String(q.groupInstruction || '').trim();
    const giBox = $('group-instruction');
    if (gi) { giBox.textContent = gi; giBox.classList.remove('hidden'); } else giBox.classList.add('hidden');

    $('q-stem').textContent = cleanStem(q.question);

    const imgBox = $('q-images');
    const missingBox = $('image-missing');
    const imgs = Array.isArray(q.images) ? q.images.filter(Boolean) : [];
    if (imgs.length) {
      imgBox.innerHTML = imgs.map(name => `<img src="${escapeHtml(normalizeImageUrl(name))}" alt="${escapeHtml(q.id)} 圖片" loading="lazy">`).join('');
      imgBox.classList.remove('hidden');
      missingBox.classList.add('hidden');
    } else {
      imgBox.innerHTML = '';
      imgBox.classList.add('hidden');
      missingBox.classList.toggle('hidden', !q.hasImage);
    }
    $('btn-skip').classList.toggle('hidden', !(q.hasImage && !imgs.length));

    const gd = String(q.groupData || '').trim();
    const gdBox = $('group-data');
    if (gd) { gdBox.textContent = gd; gdBox.classList.remove('hidden'); } else gdBox.classList.add('hidden');

    const optBox = $('q-options');
    optBox.innerHTML = '';
    ['A', 'B', 'C', 'D'].forEach(letter => {
      const raw = String((q.options && q.options[letter]) || '');
      let display = raw;
      if (!display || display.includes('[圖片選項]') || display === '[圖片]') display = '🖼️ 圖片選項（圖片待補）';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-btn';
      btn.dataset.letter = letter;
      btn.innerHTML = `<span class="option-letter">${letter}</span><span class="option-text">${escapeHtml(display)}</span>`;
      btn.addEventListener('click', () => submitAnswer(letter, false));
      optBox.appendChild(btn);
    });

    const hintBtn = $('btn-hint');
    const hintText = $('hint-text');
    const hint = String(q.hint || '').trim();
    hintBtn.classList.toggle('hidden', !hint);
    hintBtn.disabled = !hint;
    hintText.textContent = hint;
    hintText.classList.add('hidden');

    const fb = $('feedback');
    fb.className = 'feedback hidden';
    fb.innerHTML = '';
    $('btn-next').classList.add('hidden');
    $('btn-next').textContent = state.idx === state.questions.length - 1 ? '查看結果 →' : '下一題 →';

    startTimer(60);
  }

  function submitAnswer(letter, timedOut) {
    if (state.answered) return;
    const q = state.questions[state.idx];
    state.answered = true;
    clearTimer();
    state.selected = letter;
    const isCorrect = !timedOut && letter === q.answer;
    if (isCorrect) {
      state.correct += 1;
      state.score += Number(q.points) || 100;
    }
    $('score-now').textContent = state.score.toLocaleString();

    const optButtons = [...document.querySelectorAll('.option-btn')];
    optButtons.forEach(btn => {
      btn.disabled = true;
      const l = btn.dataset.letter;
      if (l === q.answer) btn.classList.add('correct');
      if (letter && l === letter && !isCorrect) btn.classList.add('wrong');
      if (letter === l) btn.classList.add('selected');
    });

    // progress / spaced repetition
    const rec = ensureRec(q);
    rec.attempts += 1;
    rec.lastSeen = Date.now();
    if (isCorrect) {
      rec.correct += 1;
      rec.streak = (rec.streak || 0) + 1;
      if (rec.streak >= 2) rec.inReview = false;
    } else {
      rec.wrong += 1;
      rec.streak = 0;
      rec.inReview = true;
    }
    saveProgress();

    const fb = $('feedback');
    fb.className = 'feedback ' + (isCorrect ? 'good' : 'bad');
    const head = timedOut ? '⏱ 超時！' : isCorrect ? `✅ 答啱！+${Number(q.points) || 100} 分` : '❌ 答錯咗';
    const ansText = String(q.answerText || (q.options && q.options[q.answer]) || '').replace('[圖片選項]', '圖片選項');
    const yourText = letter ? `${letter} — ${String((q.options && q.options[letter]) || '').replace('[圖片選項]', '圖片選項')}` : '（未作答）';
    const expl = String(q.explanation || '').trim();
    fb.innerHTML = `
      <div class="feedback-head">${head}</div>
      <div class="feedback-answer">正解：<strong>${escapeHtml(q.answer)}</strong> — ${escapeHtml(ansText)}${letter && !isCorrect ? `<br>你揀咗：${escapeHtml(yourText)}` : ''}</div>
      ${expl ? `<div class="feedback-explain">${escapeHtml(expl)}</div>` : ''}
    `;
    fb.classList.remove('hidden');

    state.answers.push({
      id: q.id, lang: q.lang, question: cleanStem(q.question), options: q.options,
      answer: q.answer, answerText: ansText, explanation: expl,
      your: letter || (timedOut ? '⏱ 超時' : '—'),
      correct: isCorrect, timedOut, q,
    });
    $('btn-next').classList.remove('hidden');
  }

  function skipQuestion() {
    if (state.answered) return;
    const q = state.questions[state.idx];
    clearTimer();
    state.answered = true;
    state.answers.push({
      id: q.id, lang: q.lang, question: cleanStem(q.question), options: q.options,
      answer: q.answer, answerText: q.answerText, explanation: q.explanation || '',
      your: '略過（圖片待補）', correct: false, timedOut: false, skipped: true, q,
    });
    nextQuestion();
  }

  function nextQuestion() {
    if (state.idx >= state.questions.length - 1) {
      showResult();
      return;
    }
    state.idx += 1;
    renderQuestion();
  }

  function showResult() {
    clearTimer();
    const total = state.questions.length;
    const correct = state.correct;
    const acc = total ? Math.round((correct / total) * 100) : 0;
    const seconds = Math.max(0, Math.round((Date.now() - state.quizStart) / 1000));
    const best = loadNum(STORAGE.best, 0);
    const isBest = state.score > best;
    if (isBest) saveNum(STORAGE.best, state.score);
    if (!state.completedThisQuiz) {
      state.completedThisQuiz = true;
      state.completions += 1;
      saveNum(STORAGE.completions, state.completions);
    }
    $('result-score').textContent = state.score.toLocaleString();
    $('result-correct').textContent = `${correct}/${total}`;
    $('result-acc').textContent = acc + '%';
    $('result-time').textContent = `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
    $('result-pill').textContent = isBest && state.score > 0 ? '🎉 新紀錄' : '挑戰完成';
    $('result-title').textContent = acc >= 80 ? '好叻！' : acc >= 60 ? '唔錯！' : '繼續努力！';
    $('result-sub').textContent = `答對 ${correct} 題，共 ${total} 題。`;
    $('result-best').textContent = `本機最佳：${Math.max(best, state.score).toLocaleString()} 分`;

    const review = state.answers.filter(a => !a.correct).slice(0, 80);
    $('review-list').innerHTML = review.length ? review.map(a => {
      const ansTxt = String(a.answerText || (a.options && a.options[a.answer]) || '').replace('[圖片選項]', '圖片選項');
      return `<div class="review-card">
        <h4>${a.skipped ? '略過' : a.timedOut ? '超時' : '答錯'} · ${escapeHtml(a.id)}</h4>
        <p>${escapeHtml(a.question)}</p>
        <p class="ans">正解：${escapeHtml(a.answer)} — ${escapeHtml(ansTxt)}</p>
        <p class="your">你：${escapeHtml(a.your)}</p>
        ${a.explanation ? `<p>${escapeHtml(a.explanation)}</p>` : ''}
      </div>`;
    }).join('') : '<div class="card" style="text-align:center;color:#5b6b65">🎉 全部答對，冇錯題！</div>';
    showScreen('result');
  }

  function goHome() {
    clearTimer();
    showScreen('start');
    renderDashboard();
    updateAvailable();
  }

  function toggleBookmark() {
    const q = state.questions[state.idx];
    if (!q) return;
    const rec = ensureRec(q);
    rec.marked = !rec.marked;
    saveProgress();
    renderBookmarkButton(q);
  }

  function handleKey(e) {
    if (!$('screen-quiz').classList.contains('active')) return;
    if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (!state.answered) {
      const map = { a: 'A', b: 'B', c: 'C', d: 'D', '1': 'A', '2': 'B', '3': 'C', '4': 'D' };
      if (map[k]) { e.preventDefault(); submitAnswer(map[k], false); }
      if (k === 'h') { const b = $('btn-hint'); if (!b.classList.contains('hidden')) b.click(); }
    } else if (k === 'enter' || k === ' ') {
      e.preventDefault();
      $('btn-next').click();
    }
  }

  function bindEvents() {
    $('f-lang').addEventListener('change', () => { populateChapters(); updateAvailable(); });
    $('f-book').addEventListener('change', () => { populateChapters(); updateAvailable(); });
    $('f-chapter').addEventListener('change', updateAvailable);
    $('f-diff').addEventListener('change', updateAvailable);

    $('count-pills').querySelectorAll('.choice-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        $('count-pills').querySelectorAll('.choice-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.count = Number(btn.dataset.count) || 10;
        updateAvailable();
      });
    });
    $('scope-pills').querySelectorAll('.choice-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        $('scope-pills').querySelectorAll('.choice-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.scope = btn.dataset.scope || 'all';
        updateAvailable();
      });
    });

    $('setup-form').addEventListener('submit', e => {
      e.preventDefault();
      const pool = scopedPool(filteredPool());
      startQuiz(pool);
    });

    $('btn-edit-name').addEventListener('click', () => {
      const name = window.prompt('輸入你的稱呼（例如：陳同學）', state.profile || '同學');
      if (name !== null) {
        state.profile = String(name).trim().slice(0, 20) || '同學';
        saveProfile();
        renderProfile();
      }
    });

    $('btn-hint').addEventListener('click', () => {
      const el = $('hint-text');
      if (el.classList.contains('hidden')) el.classList.remove('hidden');
      else el.classList.add('hidden');
    });
    $('btn-bookmark').addEventListener('click', toggleBookmark);
    $('btn-next').addEventListener('click', nextQuestion);
    $('btn-skip').addEventListener('click', skipQuestion);
    $('btn-home').addEventListener('click', goHome);
    $('btn-back-home').addEventListener('click', goHome);
    $('btn-again').addEventListener('click', () => {
      if (!state.config) { goHome(); return; }
      const pool = scopedPool(filteredPool());
      if (!pool.length) { goHome(); return; }
      startQuiz(pool, { limit: state.config.count });
    });
    document.addEventListener('keydown', handleKey);
  }

  async function initLiveSheet() {
    const cfg = getSheetConfig();
    if (!cfg.sheetId) {
      setSheetStatus(`內建題庫 · ${DATA.length.toLocaleString()} 題`, 'bundled');
      return;
    }
    setSheetStatus('⏳ 連線 Google Sheet…', '');
    const rows = await loadSheetData(cfg.sheetId, cfg.sheetName, cfg.gid);
    if (rows && rows.length) {
      DATA = rows;
      refreshDataViews();
      setSheetStatus(`🌐 Google Sheet 即時題庫 · ${rows.length.toLocaleString()} 題`, 'live');
    } else {
      setSheetStatus('使用內建題庫（Google Sheet 暫時讀取失敗）', 'bundled');
    }
  }

  function init() {
    if (!DATA.length) {
      document.body.innerHTML = '<p style="padding:24px;font-family:sans-serif">題庫載入失敗。</p>';
      return;
    }
    state.progress = loadProgress();
    state.profile = loadProfile();
    state.completions = loadNum(STORAGE.completions, 0);
    state.count = 10;
    state.scope = 'all';
    renderProfile();
    renderDashboard();
    populateBooks();
    populateChapters();
    bindEvents();
    updateAvailable();
    showScreen('start');
    initLiveSheet();
  }

  if (new URLSearchParams(location.search).has('debug')) {
    window.MC_APP_DEBUG = {
      parseGvizTable, loadSheetData,
      getData: () => DATA,
      getProgress: () => state.progress,
      getState: () => state,
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
