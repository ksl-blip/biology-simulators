(function () {
  'use strict';

  const DATA = Array.isArray(window.MC_QUESTIONS) ? window.MC_QUESTIONS : [];
  const $ = (id) => document.getElementById(id);
  const STORAGE = {
    wrong: 'aristo_mc_wrong_v1',
    best: 'aristo_mc_best_v1',
    history: 'aristo_mc_history_v1',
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
    hintShown: false,
    wrongKeys: loadSet(STORAGE.wrong),
  };

  function loadSet(key) {
    try {
      const raw = localStorage.getItem(key);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch { return new Set(); }
  }
  function saveSet(key, set) {
    try { localStorage.setItem(key, JSON.stringify([...set])); } catch {}
  }
  function keyOf(q) { return q.lang + ':' + q.id; }
  function loadNum(key, fallback = 0) {
    try { const v = Number(localStorage.getItem(key)); return Number.isFinite(v) ? v : fallback; } catch { return fallback; }
  }
  function saveNum(key, v) { try { localStorage.setItem(key, String(v)); } catch {} }

  const BOOK_ORDER = ['1A', '1B', '2A', '2B', '2C', '3', '4', '5', '6', '7', '8'];
  function bookRank(b) { const i = BOOK_ORDER.indexOf(b); return i < 0 ? 99 : i; }

  function initStats() {
    const zh = DATA.filter(q => q.lang === 'ZH').length;
    const en = DATA.filter(q => q.lang === 'EN').length;
    const img = DATA.filter(q => q.hasImage).length;
    $('stat-total').textContent = DATA.length.toLocaleString();
    $('stat-zh').textContent = zh.toLocaleString();
    $('stat-en').textContent = en.toLocaleString();
    $('stat-img').textContent = img.toLocaleString();
  }

  function populateBooks() {
    const books = [...new Set(DATA.map(q => q.book).filter(Boolean))].sort((a, b) => bookRank(a) - bookRank(b));
    const sel = $('f-book');
    sel.innerHTML = '<option value="ALL">全部冊</option>' + books.map(b => `<option value="${b}">${b}</option>`).join('');
  }

  function filteredPool(useChapter = true) {
    const lang = $('f-lang').value;
    const book = $('f-book').value;
    const chapter = useChapter ? $('f-chapter').value : 'ALL';
    const diff = $('f-diff').value;
    return DATA.filter(q => {
      if (lang !== 'BOTH' && q.lang !== lang) return false;
      if (book !== 'ALL' && q.book !== book) return false;
      if (chapter !== 'ALL' && String(q.ch) !== String(chapter)) return false;
      if (diff !== 'ALL' && q.difficulty !== diff) return false;
      return true;
    });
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
    const pool = filteredPool();
    $('available-count').textContent = `符合條件：${pool.length.toLocaleString()} 題`;
    const wrongBtn = $('btn-review-wrong');
    const wrongCount = wrongKeysInData().length;
    if (wrongCount > 0) {
      wrongBtn.classList.remove('hidden');
      wrongBtn.textContent = `錯題重練（${wrongCount} 題）`;
    } else {
      wrongBtn.classList.add('hidden');
    }
  }

  function wrongKeysInData() {
    return DATA.filter(q => state.wrongKeys.has(keyOf(q)));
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

  function startQuiz(pool, options = {}) {
    if (!pool.length) {
      alert('沒有符合條件的題目，請調整篩選。');
      return;
    }
    const countSel = $('f-count').value;
    const shuffleOn = $('f-shuffle').checked;
    let questions = shuffleOn ? shuffle(pool) : pool.slice();
    if (options.limit) {
      questions = questions.slice(0, Math.min(options.limit, questions.length));
    } else if (countSel !== 'ALL') {
      questions = questions.slice(0, Math.min(Number(countSel) || 10, questions.length));
    }
    state.questions = questions;
    state.idx = 0;
    state.score = 0;
    state.correct = 0;
    state.answers = [];
    state.selected = null;
    state.answered = false;
    state.timed = $('f-timer').checked;
    state.config = {
      lang: $('f-lang').value,
      book: $('f-book').value,
      chapter: $('f-chapter').value,
      diff: $('f-diff').value,
      count: options.limit ? 'wrong' : countSel,
    };
    state.quizStart = Date.now();
    saveNum(STORAGE.best, loadNum(STORAGE.best, 0));
    showScreen('quiz');
    renderQuestion();
  }

  function clearTimer() {
    if (state.timerId) { clearInterval(state.timerId); state.timerId = null; }
  }

  function startTimer(limit) {
    clearTimer();
    state.timerLimit = limit;
    state.timerDeadline = Date.now() + limit * 1000;
    const bar = $('timer-fill');
    const txt = $('timer-text');
    if (!state.timed) {
      bar.style.width = '100%'; bar.className = 'timer-fill'; txt.textContent = '練習模式';
      return;
    }
    updateTimerUI();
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

  function updateTimerUI(remainOverride) {
    const limit = state.timerLimit || 1;
    const remain = remainOverride != null ? remainOverride : Math.max(0, (state.timerDeadline - Date.now()) / 1000);
    const pct = Math.max(0, Math.min(100, (remain / limit) * 100));
    const bar = $('timer-fill');
    bar.style.width = pct + '%';
    bar.className = 'timer-fill' + (remain <= 5 ? ' danger' : remain <= 10 ? ' warn' : '');
    $('timer-text').textContent = `⏱ ${Math.ceil(remain)}s`;
  }

  function cleanStem(stem) {
    return String(stem || '').replace(/\[圖片\]/g, '').replace(/\n{3,}/g, '\n\n').trim();
  }

  function renderQuestion() {
    const q = state.questions[state.idx];
    if (!q) { showResult(); return; }
    state.selected = null;
    state.answered = false;
    state.hintShown = false;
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

    const gi = String(q.groupInstruction || '').trim();
    const giBox = $('group-instruction');
    if (gi) { giBox.textContent = gi; giBox.classList.remove('hidden'); } else giBox.classList.add('hidden');

    $('q-stem').textContent = cleanStem(q.question);

    const imgBox = $('q-images');
    const missingBox = $('image-missing');
    const imgs = Array.isArray(q.images) ? q.images.filter(Boolean) : [];
    if (imgs.length) {
      imgBox.innerHTML = imgs.map(name => `<img src="images/${encodeURIComponent(name)}" alt="${escapeHtml(q.id)} 圖片" loading="lazy">`).join('');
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

    startTimer(q.timeLimit || 45);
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

    const key = keyOf(q);
    if (!isCorrect) state.wrongKeys.add(key);
    else state.wrongKeys.delete(key);
    saveSet(STORAGE.wrong, state.wrongKeys);

    state.answers.push({
      id: q.id, lang: q.lang, question: cleanStem(q.question), options: q.options,
      answer: q.answer, answerText: ansText, explanation: expl, your: letter || (timedOut ? '⏱ 超時' : '—'),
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
    const answered = state.answers.filter(a => !a.skipped).length;
    const correct = state.correct;
    const acc = total ? Math.round((correct / total) * 100) : 0;
    const seconds = Math.max(0, Math.round((Date.now() - state.quizStart) / 1000));
    const best = loadNum(STORAGE.best, 0);
    const isBest = state.score > best;
    if (isBest) saveNum(STORAGE.best, state.score);
    $('result-score').textContent = state.score.toLocaleString();
    $('result-correct').textContent = `${correct}/${total}`;
    $('result-acc').textContent = acc + '%';
    $('result-time').textContent = `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
    $('result-pill').textContent = isBest && state.score > 0 ? '🎉 新紀錄' : '挑戰完成';
    $('result-title').textContent = acc >= 80 ? '好叻！' : acc >= 60 ? '唔錯！' : '繼續努力！';
    $('result-sub').textContent = `答對 ${correct} 題，共 ${total} 題${answered < total ? `（略過 ${total - answered} 題）` : ''}。`;
    $('result-best').textContent = `本機最佳：${Math.max(best, state.score).toLocaleString()} 分`;

    const review = state.answers.filter(a => !a.correct).slice(0, 80);
    $('review-list').innerHTML = review.length ? review.map((a, i) => {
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
    updateAvailable();
  }

  function handleKey(e) {
    if (!$('screen-quiz').classList.contains('active')) return;
    if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (!state.answered) {
      const map = { a: 'A', b: 'B', c: 'C', d: 'D', '1': 'A', '2': 'B', '3': 'C', '4': 'D' };
      if (map[k]) { e.preventDefault(); submitAnswer(map[k], false); }
      if (k === 'h') { const b = $('btn-hint'); if (!b.classList.contains('hidden')) b.click(); }
    } else {
      if (k === 'enter' || k === ' ') { e.preventDefault(); $('btn-next').click(); }
    }
  }

  function bindEvents() {
    $('f-lang').addEventListener('change', () => { populateChapters(); updateAvailable(); });
    $('f-book').addEventListener('change', () => { populateChapters(); updateAvailable(); });
    $('f-chapter').addEventListener('change', updateAvailable);
    $('f-diff').addEventListener('change', updateAvailable);
    $('f-count').addEventListener('change', updateAvailable);

    $('setup-form').addEventListener('submit', e => {
      e.preventDefault();
      startQuiz(filteredPool());
    });

    $('btn-review-wrong').addEventListener('click', () => {
      const wrong = wrongKeysInData();
      if (!wrong.length) { updateAvailable(); return; }
      const limit = 50;
      startQuiz(wrong, { limit: Math.min(limit, wrong.length) });
    });

    $('btn-hint').addEventListener('click', () => {
      const el = $('hint-text');
      if (el.classList.contains('hidden')) el.classList.remove('hidden');
      else el.classList.add('hidden');
    });
    $('btn-next').addEventListener('click', nextQuestion);
    $('btn-skip').addEventListener('click', skipQuestion);
    $('btn-home').addEventListener('click', goHome);
    $('btn-back-home').addEventListener('click', goHome);
    $('btn-again').addEventListener('click', () => {
      if (state.config && state.config.count === 'wrong') {
        const wrong = wrongKeysInData();
        if (wrong.length) startQuiz(wrong, { limit: Math.min(50, wrong.length) });
        else goHome();
      } else {
        startQuiz(filteredPool());
      }
    });
    document.addEventListener('keydown', handleKey);
  }

  function init() {
    if (!DATA.length) {
      document.body.innerHTML = '<p style="padding:24px;font-family:sans-serif">題庫載入失敗。</p>';
      return;
    }
    initStats();
    populateBooks();
    populateChapters();
    bindEvents();
    updateAvailable();
    showScreen('start');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
