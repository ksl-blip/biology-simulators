(function () {
  'use strict';

  let DATA = Array.isArray(window.MC_QUESTIONS) ? window.MC_QUESTIONS : [];
  let DATA_MAP = new Map();
  const $ = (id) => document.getElementById(id);
  const ASSET_VERSION = '20261228e';

  const STORAGE = {
    profiles: 'aristo_mc_profiles_v3',
    active: 'aristo_mc_active_v3',
    roster: 'aristo_mc_roster_v3',
    legacyProgress: 'aristo_mc_progress_v2',
    legacyProfile: 'aristo_mc_profile_v2',
    legacyCompletions: 'aristo_mc_completions_v2',
    legacyBest: 'aristo_mc_best_v1',
    legacyHistory: 'aristo_mc_history_v1',
    accounts: 'aristo_mc_accounts_v1',
    session: 'aristo_mc_session_v1',
    whitelist: 'aristo_mc_teacher_whitelist_v1',
    loginAllowlist: 'aristo_mc_login_allowlist_v1',
    loginAllowSeeded: 'aristo_mc_login_allowlist_seeded_v2',
  };

  const state = {
    // quiz
    questions: [],
    idx: 0,
    score: 0,
    correct: 0,
    answers: [],
    selected: null,
    answered: false,
    timed: true,
    mode: 'quick',
    config: null,
    timerId: null,
    timerDeadline: 0,
    timerLimit: 0,
    quizStart: 0,
    mockSelections: [],
    completedThisQuiz: false,
    // setup
    count: 10,
    scope: 'all',
    // profiles
    profiles: {},
    roster: [],
    profile: '同學',
    progress: {},
    completions: 0,
    best: 0,
    history: [],
    mockReports: {},
    totalTimeSec: 0,
  };

  // ---------- storage / profiles ----------
  function safeGet(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : raw;
    } catch { return fallback; }
  }
  function safeSet(key, value) {
    try { localStorage.setItem(key, String(value)); } catch {}
  }
  function safeJson(key, fallback) {
    try {
      const raw = safeGet(key, null);
      return raw === null ? fallback : JSON.parse(raw);
    } catch { return fallback; }
  }
  function makeProfile(name) {
    return { class: '', progress: {}, completions: 0, best: 0, history: [], mockReports: {}, mockDetail: {}, totalTimeSec: 0 };
  }
  function ensureProfileShape(p) {
    if (!p || typeof p !== 'object') p = makeProfile('');
    if (typeof p.class !== 'string') p.class = '';
    if (!p.progress || typeof p.progress !== 'object') p.progress = {};
    if (!Array.isArray(p.history)) p.history = [];
    if (!p.mockReports || typeof p.mockReports !== 'object') p.mockReports = {};
    if (!p.mockDetail || typeof p.mockDetail !== 'object') p.mockDetail = {};
    p.completions = Number(p.completions) || 0;
    p.best = Number(p.best) || 0;
    p.totalTimeSec = Number(p.totalTimeSec) || 0;
    return p;
  }
  function loadPersistentData() {
    let profiles = safeJson(STORAGE.profiles, null);
    let roster = safeJson(STORAGE.roster, []);
    let active = safeGet(STORAGE.active, '');
    if (!Array.isArray(roster)) roster = [];
    if (!profiles || typeof profiles !== 'object' || !Object.keys(profiles).length) {
      // migrate old v1/v2 local data if present
      profiles = {};
      let oldName = '同學';
      try {
        const oldNameRaw = safeGet(STORAGE.legacyProfile, '');
        if (oldNameRaw) {
          const parsed = JSON.parse(oldNameRaw);
          if (typeof parsed === 'string' && parsed.trim()) oldName = parsed.trim();
        }
      } catch {}
      const p = makeProfile(oldName);
      p.progress = safeJson(STORAGE.legacyProgress, {}) || {};
      p.completions = Number(safeGet(STORAGE.legacyCompletions, 0)) || 0;
      p.best = Number(safeGet(STORAGE.legacyBest, 0)) || 0;
      profiles[oldName] = p;
      active = oldName;
    }
    for (const name of Object.keys(profiles)) ensureProfileShape(profiles[name]);
    if (!active || !profiles[active]) {
      active = roster[0]?.name || Object.keys(profiles)[0] || '同學';
      if (!profiles[active]) profiles[active] = makeProfile(active);
    }
    state.profiles = profiles;
    state.roster = roster.filter(r => r && typeof r.name === 'string').map(r => ({ name: r.name.trim(), class: String(r.class || '').trim() })).filter(r => r.name);
    state.profile = active;
    for (const r of state.roster) {
      if (!state.profiles[r.name]) state.profiles[r.name] = makeProfile(r.name);
      ensureProfileShape(state.profiles[r.name]);
      if (r.class && !state.profiles[r.name].class) state.profiles[r.name].class = r.class;
    }
    loadActiveProfileToState();
    savePersistentMeta();
  }
  function loadActiveProfileToState() {
    const p = ensureProfileShape(state.profiles[state.profile] || (state.profiles[state.profile] = makeProfile(state.profile)));
    state.progress = p.progress;
    state.completions = p.completions;
    state.best = p.best;
    state.history = p.history;
    state.mockReports = p.mockReports;
    // migrate old book-based all-books report key if present
    if (state.mockReports['全部冊'] && !state.mockReports['all']) {
      state.mockReports['all'] = { ...state.mockReports['全部冊'], fullScore: state.mockReports['全部冊'].fullScore || 36 };
    }
    state.totalTimeSec = p.totalTimeSec;
  }
  function savePersistentMeta() {
    try {
      localStorage.setItem(STORAGE.profiles, JSON.stringify(state.profiles));
      localStorage.setItem(STORAGE.roster, JSON.stringify(state.roster));
      localStorage.setItem(STORAGE.active, state.profile);
    } catch {}
  }
  function saveActiveProfile() {
    const p = ensureProfileShape(state.profiles[state.profile] || (state.profiles[state.profile] = makeProfile(state.profile)));
    p.progress = state.progress;
    p.completions = state.completions;
    p.best = state.best;
    p.history = state.history;
    p.mockReports = state.mockReports;
    p.totalTimeSec = state.totalTimeSec;
    savePersistentMeta();
  }
  function switchProfile(name) {
    const clean = String(name || '').trim().slice(0, 40);
    if (!clean) return;
    if (clean === state.profile) return;
    saveActiveProfile();
    if (!state.profiles[clean]) state.profiles[clean] = makeProfile(clean);
    ensureProfileShape(state.profiles[clean]);
    const rosterEntry = state.roster.find(r => r.name === clean);
    if (rosterEntry?.class && !state.profiles[clean].class) state.profiles[clean].class = rosterEntry.class;
    state.profile = clean;
    loadActiveProfileToState();
    saveActiveProfile();
  }
  function classOf(name) {
    const p = state.profiles[name];
    const r = state.roster.find(x => x.name === name);
    return String((p && p.class) || (r && r.class) || '').trim();
  }

  function keyOf(q) { return q.lang + ':' + q.id; }
  function recOf(q, progress = state.progress) { return progress[keyOf(q)]; }
  function ensureRec(q, progress = state.progress) {
    const k = keyOf(q);
    if (!progress[k] || typeof progress[k] !== 'object') {
      progress[k] = { attempts: 0, correct: 0, wrong: 0, streak: 0, inReview: false, marked: false, lastSeen: 0, choices: { A: 0, B: 0, C: 0, D: 0, timeout: 0, skipped: 0 } };
    }
    const r = progress[k];
    if (typeof r.attempts !== 'number') r.attempts = 0;
    if (typeof r.correct !== 'number') r.correct = 0;
    if (typeof r.wrong !== 'number') r.wrong = 0;
    if (typeof r.streak !== 'number') r.streak = 0;
    if (typeof r.inReview !== 'boolean') r.inReview = false;
    if (typeof r.marked !== 'boolean') r.marked = false;
    if (!r.choices || typeof r.choices !== 'object') r.choices = { A: 0, B: 0, C: 0, D: 0, timeout: 0, skipped: 0 };
    for (const k2 of ['A', 'B', 'C', 'D', 'timeout', 'skipped']) if (typeof r.choices[k2] !== 'number') r.choices[k2] = 0;
    return r;
  }
  function isInReview(q) { const r = recOf(q); return !!(r && r.inReview); }
  function isMarked(q) { const r = recOf(q); return !!(r && r.marked); }
  function isUntried(q) { const r = recOf(q); return !r || (r.attempts || 0) === 0; }

  function totalStats(progress = state.progress) {
    let attempts = 0, correct = 0, review = 0, marked = 0;
    for (const r of Object.values(progress || {})) {
      if (!r || typeof r !== 'object') continue;
      attempts += Number(r.attempts) || 0;
      correct += Number(r.correct) || 0;
      if (r.inReview) review += 1;
      if (r.marked) marked += 1;
    }
    return { attempts, correct, review, marked, accuracy: attempts ? Math.round((correct / attempts) * 100) : 0 };
  }

  // ---------- helpers ----------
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
  function formatDuration(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    if (sec < 60) return `${sec} 秒`;
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return `${h} 小時 ${m} 分`;
    return `${m} 分 ${s} 秒`;
  }
  function formatDateTime(ts) {
    if (!ts) return '—';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '—';
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function formatClock(sec) {
    sec = Math.max(0, Math.ceil(sec));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  const BOOK_ORDER = ['1A', '1B', '2A', '2B', '2C', '3', '4', '5', '6', '7', '8'];
  function bookRank(b) { const i = BOOK_ORDER.indexOf(b); return i < 0 ? 99 : i; }
  function booksList() {
    return [...new Set(DATA.map(q => q.book).filter(Boolean))].sort((a, b) => bookRank(a) - bookRank(b));
  }

  const SKILL_CANON = {
    '明白基本概念': '明白基本概念', '明白基礎概念': '明白基本概念',
    'Understanding basic concepts': '明白基本概念', 'Understanding basic concept': '明白基本概念',
    '實驗技巧': '實驗技巧', 'Practical skills': '實驗技巧',
    '運用概念': '運用概念', 'Applying concepts': '運用概念',
    '運算技巧': '運算技巧', 'Mathematical skills': '運算技巧', 'Mathematic skills': '運算技巧',
    '數據分析': '數據分析', 'Analysing data': '數據分析', '分析數據': '數據分析',
    '批判思考': '批判思考', 'Critical thinking': '批判思考',
  };
  function skillLabel(q) {
    const raw = String(q.skill || q.skillRaw || '').trim();
    return SKILL_CANON[raw] || raw || '未分類';
  }
  function chapterLabel(q) {
    return String(q.chZh || q.chEn || (q.ch ? `第${q.ch}章` : '未分類')).trim();
  }

  function normalizeImageUrl(name) {
    const s = String(name == null ? '' : name).trim();
    if (!s) return '';
    if (/^data:/i.test(s)) return s;
    if (/^https?:\/\//i.test(s)) {
      const m = s.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([A-Za-z0-9_-]+)/);
      if (m) return `https://drive.google.com/thumbnail?id=${m[1]}&sz=1200`;
      return s;
    }
    return 'images/' + encodeURIComponent(s) + '?v=' + ASSET_VERSION;
  }

  // ---------- Google Sheet live sync ----------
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
      const chZh = get(cells, '章節_ZH');
      const chEn = get(cells, '章節_EN');
      const difficulty = get(cells, '難度') || '中';
      const diffMap = { '易': 1, '中': 2, '難': 3 };
      const diffScore = Number(get(cells, '難度分')) || diffMap[difficulty] || 2;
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
        id, gameId: get(cells, '遊戲ID'), lang, book, ch, chNum: get(cells, '課次'),
        chEn, chZh, version: get(cells, '版本'), year: get(cells, '年份'),
        questionNo: get(cells, '題號'), level: get(cells, '關卡'), status: get(cells, '狀態'),
        difficulty, diffScore, timeLimit: 60, points,
        question, options: opts, answer, answerText,
        hint: get(cells, '提示'), explanation: get(cells, '解題'),
        groupInstruction: get(cells, '題組指示'),
        groupData: get(cells, '題組資料/表格') || get(cells, '題組資料'),
        hasImage, images,
        skill: get(cells, '評核技能') || get(cells, '技巧'),
        skillRaw: get(cells, '技巧'), skillScore: get(cells, '評核分數'),
        tag: get(cells, '標籤'), cityAccuracy: get(cells, '全港答對率'),
        wrongReasons: { A: get(cells, '錯項 A 原因'), B: get(cells, '錯項 B 原因'), C: get(cells, '錯項 C 原因'), D: get(cells, '錯項 D 原因') },
        sourceFile: get(cells, '來源檔'),
      });
    }
    return records;
  }
  function loadSheetData(sheetId, sheetName, gid, timeoutMs = 9000) {
    return new Promise(resolve => {
      if (!sheetId) { resolve(null); return; }
      const script = document.createElement('script');
      let done = false;
      const gns = window.google = window.google || {};
      gns.visualization = gns.visualization || {};
      gns.visualization.Query = gns.visualization.Query || {};
      const prevSetResponse = gns.visualization.Query.setResponse;
      const finish = (data) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try {
          if (prevSetResponse) gns.visualization.Query.setResponse = prevSetResponse;
          else delete gns.visualization.Query.setResponse;
        } catch {}
        if (script.parentNode) script.parentNode.removeChild(script);
        resolve(data);
      };
      const timer = setTimeout(() => finish(null), timeoutMs);
      gns.visualization.Query.setResponse = (gviz) => {
        try { finish(parseGvizTable(gviz)); } catch { finish(null); }
      };
      const base = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/gviz/tq?tqx=out:json&headers=1&t=${Date.now()}`;
      script.src = gid ? `${base}&gid=${encodeURIComponent(gid)}` : `${base}&sheet=${encodeURIComponent(sheetName || '遊戲題庫')}`;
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
  function rebuildDataMap() {
    DATA_MAP = new Map();
    for (const q of DATA) DATA_MAP.set(keyOf(q), q);
  }

  function applyExplanationOverrides() {
    const map = window.MC_EXPLANATIONS || {};
    for (const q of DATA) {
      if (!String(q.explanation || '').trim()) {
        const ex = map[keyOf(q)];
        if (ex) q.explanation = ex;
      }
    }
  }

  // ---------- screens / setup ----------
  function showScreen(name) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const el = $('screen-' + name);
    if (el) el.classList.add('active');
    $('btn-home').classList.toggle('hidden', name === 'start');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderProfile() {
    $('profile-name').textContent = state.profile || '同學';
    const cls = classOf(state.profile);
    const studentNo = getStudentNoForProfile(state.profile);
    const parts = [];
    if (cls) parts.push(`班別：${cls}`);
    if (studentNo) parts.push(`學生編號：${studentNo}`);
    $('profile-sub').textContent = parts.length ? parts.join(' · ') : '班別：未設定（老師匯入名單後會自動顯示）';
  }

  function renderDashboard() {
    const s = totalStats();
    $('stat-acc').textContent = s.accuracy + '%';
    $('stat-completions').textContent = String(state.completions);
    $('stat-review').textContent = String(s.review);
    $('stat-marked').textContent = String(s.marked);
    $('bank-summary').innerHTML = `題庫共 <span id="stat-total">${DATA.length.toLocaleString()}</span> 題；答錯而未連續答對兩次嘅題目會優先再出。`;
    const banner = $('review-banner');
    if (s.review > 0) {
      banner.textContent = `你有 ${s.review} 題曾是錯題仍未掌握，系統已安排在往後測驗中優先重現。`;
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }
  }

  function populateBooks() {
    const books = booksList();
    const sel = $('f-book');
    const old = sel.value;
    sel.innerHTML = '<option value="ALL">全部冊</option>' + books.map(b => `<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`).join('');
    if ([...sel.options].some(o => o.value === old)) sel.value = old;
  }

  function mockChapterList(lang) {
    const items = DATA.filter(q => lang === 'BOTH' || q.lang === lang);
    const map = new Map();
    for (const q of items) {
      const ch = String(q.ch || '').trim();
      if (!ch) continue;
      let e = map.get(ch);
      if (!e) {
        const title = chapterTitleClean(lang === 'EN' ? (q.chEn || q.chZh || '') : (q.chZh || q.chEn || ''));
        e = { ch, title, count: 0 };
        map.set(ch, e);
      }
      e.count += 1;
    }
    return [...map.values()].sort((a, b) => Number(a.ch) - Number(b.ch));
  }

  function populateMockChapters() {
    const sel = $('mock-chapter');
    if (!sel) return;
    const lang = $('mock-lang') ? $('mock-lang').value : 'ZH';
    const old = sel.value;
    const chapters = mockChapterList(lang);
    const total = chapters.reduce((sum, c) => sum + c.count, 0);
    sel.innerHTML = `<option value="ALL">全部課題（${total} 題）</option>` + chapters.map(c =>
      `<option value="${escapeHtml(c.ch)}">第 ${escapeHtml(c.ch)} 章${c.title ? ' · ' + escapeHtml(c.title) : ''}（${c.count} 題）</option>`
    ).join('');
    if ([...sel.options].some(o => o.value === old)) sel.value = old;
  }

  function mockChapterLabel(chapter) {
    if (!chapter || chapter === 'ALL') return '全部課題';
    const q = DATA.find(x => String(x.ch) === String(chapter));
    const title = q ? chapterTitleClean(q.chZh || q.chEn || '') : '';
    return `第 ${chapter} 章${title ? ' · ' + title : ''}`;
  }

  function chapterTitleClean(title) {
    return String(title || '').replace(/^第\s*\d+\s*章[\s·:：\-]*/u, '').trim();
  }

  function mockReportKey(chapter) {
    return (!chapter || chapter === 'ALL') ? 'all' : 'ch' + chapter;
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
        const title = (q.lang === 'EN' ? (q.chEn || q.chZh || '') : (q.chZh || q.chEn || ''));
        map.set(ch, { ch, title });
      }
    }
    const chapters = [...map.values()].sort((a, b) => Number(a.ch) - Number(b.ch));
    const sel = $('f-chapter');
    const old = sel.value;
    sel.innerHTML = '<option value="ALL">全部章節</option>' + chapters.map(c => `<option value="${escapeHtml(c.ch)}">第 ${escapeHtml(c.ch)} 章${c.title ? ' · ' + escapeHtml(c.title) : ''}</option>`).join('');
    if ([...sel.options].some(o => o.value === old)) sel.value = old;
  }

  function updateAvailable() {
    const pool = scopedPool(filteredPool());
    $('available-count').textContent = `可出題：${pool.length.toLocaleString()} 題`;
    const btn = $('btn-start');
    if (btn) btn.disabled = pool.length === 0;
  }

  function refreshDataViews() {
    applyExplanationOverrides();
    rebuildDataMap();
    if (!DATA.length) return;
    renderDashboard();
    populateBooks();
    populateChapters();
    populateMockChapters();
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
    state.mode = 'quick';
    state.questions = questions;
    state.idx = 0;
    state.score = 0;
    state.correct = 0;
    state.answers = [];
    state.selected = null;
    state.answered = false;
    state.timed = $('f-timer').checked;
    state.completedThisQuiz = false;
    state.mockSelections = [];
    state.config = {
      mode: 'quick', count, scope: state.scope,
      lang: $('f-lang').value, book: $('f-book').value, chapter: $('f-chapter').value,
      diff: $('f-diff').value, timed: state.timed, shuffle: $('f-shuffle').checked,
      limit: options.limit || null,
    };
    state.quizStart = Date.now();
    showScreen('quiz');
    renderQuestion();
  }

  function startMockQuiz(chapter, lang) {
    chapter = chapter || $('mock-chapter').value || 'ALL';
    lang = lang || $('mock-lang').value || 'ZH';
    const pool = DATA.filter(q => (lang === 'BOTH' || q.lang === lang) && (chapter === 'ALL' || String(q.ch) === String(chapter)));
    if (!pool.length) {
      alert('此課題／語言沒有題目，請改用其他課題或語言。');
      return;
    }
    const questions = shuffle(pool).slice(0, Math.min(36, pool.length));
    state.mode = 'mock';
    state.questions = questions;
    state.idx = 0;
    state.score = 0;
    state.correct = 0;
    state.answers = [];
    state.selected = null;
    state.answered = false;
    state.completedThisQuiz = false;
    state.mockSelections = new Array(questions.length).fill(null);
    state.config = { mode: 'mock', chapter, lang, count: questions.length, fullScore: questions.length };
    state.quizStart = Date.now();
    showScreen('quiz');
    renderQuestion();
    startMockTimer();
  }

  // ---------- timers ----------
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
  function startMockTimer() {
    clearTimer();
    state.timerLimit = 36 * 60;
    state.timerDeadline = Date.now() + state.timerLimit * 1000;
    updateMockTimerUI(state.timerLimit);
    state.timerId = setInterval(() => {
      if (state.completedThisQuiz) return;
      const remain = Math.max(0, (state.timerDeadline - Date.now()) / 1000);
      updateMockTimerUI(remain);
      if (remain <= 0) {
        clearTimer();
        finishMock('timeout');
      }
    }, 250);
  }
  function updateMockTimerUI(remain) {
    const pct = Math.max(0, Math.min(100, (remain / (36 * 60)) * 100));
    const bar = $('timer-fill');
    bar.style.width = pct + '%';
    bar.className = 'timer-fill' + (remain <= 60 ? ' danger' : remain <= 300 ? ' warn' : '');
    $('timer-text').textContent = `⏱ ${formatClock(remain)}`;
  }

  // ---------- question rendering ----------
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

  function isImageOptionPlaceholderText(text) {
    const s = String(text == null ? '' : text).trim();
    if (!s) return true;
    if (/\[(?:圖片選項?|圖片|image|img)[^\]]*\]/i.test(s)) return true;
    if (/^(?:\[[^\]]*\]\s*)+$/.test(s)) return true;
    return false;
  }
  function isPlaceholderOptionText(text, letter) {
    const s = String(text == null ? '' : text).trim();
    if (!s) return true;
    if (isImageOptionPlaceholderText(s)) return true;
    if (letter && s === letter) return true;
    return false;
  }
  function optionTextForDisplay(q, letter) {
    const raw = String((q && q.options && q.options[letter]) || '').trim();
    if (isPlaceholderOptionText(raw, letter)) return '';
    return raw.replace('[圖片選項]', '圖片選項');
  }
  function answerTextForDisplay(q) {
    const raw = String((q && (q.answerText || (q.options && q.options[q.answer]))) || '').trim();
    const optRaw = q && q.answer ? String((q.options && q.options[q.answer]) || '').trim() : '';
    if (isPlaceholderOptionText(raw, q && q.answer) || isPlaceholderOptionText(optRaw, q && q.answer)) return '';
    return raw.replace('[圖片選項]', '圖片選項');
  }
  function renderQuestion() {
    const q = state.questions[state.idx];
    if (!q) { if (state.mode === 'mock') finishMock('complete'); else showResult(); return; }
    const isMock = state.mode === 'mock';
    state.selected = isMock ? (state.mockSelections[state.idx] || null) : null;
    state.answered = false;
    if (!isMock) clearTimer();

    $('q-progress-text').textContent = `第 ${state.idx + 1} / ${state.questions.length} 題`;
    $('lang-badge').textContent = q.lang === 'EN' ? 'English' : '中文';
    $('mode-badge').textContent = isMock ? '模擬卷' : '練習';
    $('mode-badge').className = 'badge' + (isMock ? ' mode-mock' : '');
    $('score-label').textContent = isMock ? '已答' : '得分';
    $('score-now').textContent = isMock
      ? String(state.mockSelections.filter(Boolean).length)
      : state.score.toLocaleString();
    $('progress-fill').style.width = `${(state.idx / state.questions.length) * 100}%`;

    const chips = [];
    if (q.book) chips.push(q.book);
    if (q.ch) chips.push((q.lang === 'EN' ? 'Ch ' : '第 ') + q.ch + (q.lang === 'EN' ? '' : ' 章'));
    if (q.difficulty) chips.push(q.difficulty);
    if (q.version) chips.push(q.version);
    if (q.skill) chips.push(q.skill);
    if (q.tag) chips.push(q.tag);
    const idChip = `<span class="meta-chip q-id-chip" title="發現錯誤時請提供此題目編號">題目編號：${escapeHtml(q.id)}</span>`;
    $('q-meta').innerHTML = idChip + chips.map(c => {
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
    const skipBtn = $('btn-skip');
    const imgKey = keyOf(q);
    const hideImg = !!(window.MC_HIDE_IMAGE && window.MC_HIDE_IMAGE[imgKey]);
    const hasImageFlag = !!q.hasImage && !hideImg;
    let imgs = (!hideImg && Array.isArray(q.images)) ? q.images.filter(Boolean) : [];
    if (!imgs.length && !hideImg) {
      const set = window.MC_OPTION_IMAGE_SETS && window.MC_OPTION_IMAGE_SETS[imgKey];
      if (Array.isArray(set) && set.length) imgs = set.slice();
      else if (hasImageFlag) imgs = [`ARISTO-${q.lang}-${q.id}.webp`];
    }
    imgBox.innerHTML = '';
    if (imgs.length) {
      imgBox.classList.remove('hidden');
      missingBox.classList.add('hidden');
      skipBtn.classList.add('hidden');
      let failed = 0;
      const showMissing = () => {
        if (failed >= imgs.length) {
          imgBox.classList.add('hidden');
          missingBox.classList.toggle('hidden', !hasImageFlag);
          skipBtn.classList.toggle('hidden', !hasImageFlag);
        }
      };
      imgs.forEach(name => {
        const im = document.createElement('img');
        im.loading = 'lazy';
        im.alt = q.id + ' 圖片';
        im.src = normalizeImageUrl(name);
        im.addEventListener('error', () => {
          failed += 1;
          im.remove();
          showMissing();
        });
        imgBox.appendChild(im);
      });
    } else {
      imgBox.classList.add('hidden');
      missingBox.classList.toggle('hidden', !hasImageFlag);
      skipBtn.classList.toggle('hidden', !hasImageFlag);
    }

    const gd = String(q.groupData || '').trim();
    const gdBox = $('group-data');
    if (gd) { gdBox.textContent = gd; gdBox.classList.remove('hidden'); } else gdBox.classList.add('hidden');

    const optBox = $('q-options');
    optBox.innerHTML = '';
    ['A', 'B', 'C', 'D'].forEach(letter => {
      const display = optionTextForDisplay(q, letter);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-btn';
      btn.dataset.letter = letter;
      if (isMock && state.selected === letter) btn.classList.add('selected');
      if (display) {
        btn.innerHTML = `<span class="option-letter">${letter}</span><span class="option-text">${escapeHtml(display)}</span>`;
      } else {
        btn.classList.add('option-image-only');
        btn.innerHTML = `<span class="option-letter">${letter}</span>`;
        btn.setAttribute('aria-label', `選項 ${letter}`);
      }
      if (isMock) btn.addEventListener('click', () => selectMockOption(letter));
      else btn.addEventListener('click', () => submitAnswer(letter, false));
      optBox.appendChild(btn);
    });

    const hintBtn = $('btn-hint');
    const hintText = $('hint-text');
    const hint = String(q.hint || '').trim();
    hintBtn.classList.toggle('hidden', isMock || !hint);
    hintBtn.disabled = !hint;
    hintText.textContent = hint;
    hintText.classList.add('hidden');

    const fb = $('feedback');
    fb.className = 'feedback hidden';
    fb.innerHTML = '';
    const nextBtn = $('btn-next');
    if (isMock) {
      nextBtn.classList.toggle('hidden', !state.selected);
      nextBtn.textContent = state.idx === state.questions.length - 1 ? '提交模擬卷 →' : '下一題 →';
    } else {
      nextBtn.classList.add('hidden');
      nextBtn.textContent = state.idx === state.questions.length - 1 ? '查看結果 →' : '下一題 →';
    }

    if (!isMock) startTimer(60);
  }

  function selectMockOption(letter) {
    if (state.mode !== 'mock') return;
    state.selected = letter;
    state.mockSelections[state.idx] = letter;
    document.querySelectorAll('.option-btn').forEach(btn => {
      btn.classList.toggle('selected', btn.dataset.letter === letter);
    });
    const nextBtn = $('btn-next');
    nextBtn.classList.remove('hidden');
    nextBtn.textContent = state.idx === state.questions.length - 1 ? '提交模擬卷 →' : '下一題 →';
    $('score-now').textContent = String(state.mockSelections.filter(Boolean).length);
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

    document.querySelectorAll('.option-btn').forEach(btn => {
      btn.disabled = true;
      const l = btn.dataset.letter;
      if (l === q.answer) btn.classList.add('correct');
      if (letter && l === letter && !isCorrect) btn.classList.add('wrong');
      if (letter === l) btn.classList.add('selected');
    });

    const rec = ensureRec(q);
    rec.attempts += 1;
    rec.lastSeen = Date.now();
    if (isCorrect) {
      rec.correct += 1;
      rec.streak = (rec.streak || 0) + 1;
      if (rec.streak >= 2) rec.inReview = false;
      if (letter) rec.choices[letter] += 1;
    } else {
      rec.wrong += 1;
      rec.streak = 0;
      rec.inReview = true;
      if (timedOut || !letter) rec.choices.timeout += 1;
      else rec.choices[letter] += 1;
    }
    saveActiveProfile();

    const fb = $('feedback');
    fb.className = 'feedback ' + (isCorrect ? 'good' : 'bad');
    const head = timedOut ? '⏱ 超時！' : isCorrect ? `✅ 答啱！+${Number(q.points) || 100} 分` : '❌ 答錯咗';
    const ansText = answerTextForDisplay(q);
    const yourDisp = letter ? optionTextForDisplay(q, letter) : '';
    const yourText = letter ? (yourDisp ? `${letter} — ${yourDisp}` : letter) : '（未作答）';
    const expl = String(q.explanation || '').trim();
    fb.innerHTML = `
      <div class="feedback-head">${head}</div>
      <div class="feedback-answer">正解：<strong>${escapeHtml(q.answer)}</strong>${ansText ? ` — ${escapeHtml(ansText)}` : ''}${letter && !isCorrect ? `<br>你揀咗：${escapeHtml(yourText)}` : ''}</div>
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
    const q = state.questions[state.idx];
    if (state.mode === 'mock') {
      if (state.completedThisQuiz) return;
      state.mockSelections[state.idx] = null;
      nextQuestion();
      return;
    }
    if (state.answered) return;
    clearTimer();
    state.answered = true;
    state.answers.push({
      id: q.id, lang: q.lang, question: cleanStem(q.question), options: q.options,
      answer: q.answer, answerText: answerTextForDisplay(q), explanation: q.explanation || '',
      your: '略過（圖片待補）', correct: false, timedOut: false, skipped: true, q,
    });
    nextQuestion();
  }

  function nextQuestion() {
    if (state.idx >= state.questions.length - 1) {
      if (state.mode === 'mock') finishMock('complete');
      else showResult();
      return;
    }
    state.idx += 1;
    renderQuestion();
  }

  // ---------- mock finish / results ----------
  function buildMockReviewEntries(reason) {
    const entries = [];
    for (let i = 0; i < state.questions.length; i++) {
      const q = state.questions[i];
      const letter = state.mockSelections[i] || null;
      const isCorrect = !!letter && letter === q.answer;
      const ansText = answerTextForDisplay(q);
      const yourDisp = letter ? optionTextForDisplay(q, letter) : '';
      entries.push({
        id: q.id, lang: q.lang, question: cleanStem(q.question), options: q.options,
        answer: q.answer, answerText: ansText, explanation: String(q.explanation || '').trim(),
        your: letter ? (yourDisp ? `${letter} — ${yourDisp}` : letter) : (reason === 'timeout' ? '⏱ 逾時未作答' : '未作答'),
        correct: isCorrect, timedOut: false, skipped: !letter, q,
      });
    }
    return entries;
  }

  function recordMockDetail(q, correct, letter) {
    const p = state.profiles[state.profile];
    if (!p) return;
    if (!p.mockDetail || typeof p.mockDetail !== 'object') p.mockDetail = {};
    const key = keyOf(q);
    const rec = p.mockDetail[key] || { attempts: 0, correct: 0, choices: { A: 0, B: 0, C: 0, D: 0, timeout: 0, skipped: 0 } };
    rec.attempts += 1;
    if (correct) rec.correct += 1;
    if (!rec.choices) rec.choices = { A: 0, B: 0, C: 0, D: 0, timeout: 0, skipped: 0 };
    if (letter) rec.choices[letter] += 1; else rec.choices.skipped += 1;
    p.mockDetail[key] = rec;
  }

  function persistMockReport(reason) {
    const totalQ = state.questions.length;
    const seconds = Math.max(0, Math.round((Date.now() - state.quizStart) / 1000));
    let correct = 0;
    for (let i = 0; i < state.questions.length; i++) {
      const q = state.questions[i];
      const letter = state.mockSelections[i] || null;
      const ok = !!letter && letter === q.answer;
      if (ok) correct += 1;
      if (state.questions.length <= 60) {
        // record distribution for teacher dashboard (all attempts)
        recordMockDetail(q, ok, letter);
      }
    }
    state.correct = correct;
    state.score = correct;
    state.completedThisQuiz = true;
    const chapter = state.config?.chapter || 'ALL';
    const reportKey = mockReportKey(chapter);
    const label = mockChapterLabel(chapter);
    if (!state.mockReports[reportKey]) state.mockReports[reportKey] = { attempts: 0, best: 0, last: 0, totalCorrect: 0, totalTimeSec: 0, lastDate: 0, fullScore: totalQ };
    const rep = state.mockReports[reportKey];
    rep.fullScore = Math.max(Number(rep.fullScore) || 0, totalQ);
    rep.attempts += 1;
    rep.last = correct;
    rep.best = Math.max(Number(rep.best) || 0, correct);
    rep.totalCorrect += correct;
    rep.totalTimeSec += seconds;
    rep.lastDate = Date.now();
    state.completions += 1;
    state.totalTimeSec += seconds;
    state.history.push({
      ts: Date.now(), mode: 'mock', label, lang: state.config?.lang || 'ZH',
      scope: 'mock', count: totalQ, correct, score: correct, timeSec: seconds, fullScore: totalQ, reason,
    });
    state.answers = buildMockReviewEntries(reason);
    saveActiveProfile();
    showResult();
  }

  function finishMock(reason) {
    if (state.completedThisQuiz) return;
    clearTimer();
    persistMockReport(reason);
  }

  function startMockFromDataButton() {
    const chapter = $('mock-chapter').value || 'ALL';
    const lang = $('mock-lang').value || 'ZH';
    showScreen('start');
    state.mode = 'quick';
    startMockQuiz(chapter, lang);
  }

  function showResult() {
    clearTimer();
    const total = state.questions.length;
    const correct = state.correct;
    const acc = total ? Math.round((correct / total) * 100) : 0;
    const seconds = Math.max(0, Math.round((Date.now() - state.quizStart) / 1000));
    const isMock = state.mode === 'mock';
    let isNewBestQuick = false;

    if (!isMock) {
      if (!state.completedThisQuiz) {
        state.completedThisQuiz = true;
        state.completions += 1;
        state.totalTimeSec += seconds;
        isNewBestQuick = state.score > state.best;
        if (isNewBestQuick) state.best = state.score;
        state.history.push({
          ts: Date.now(), mode: 'quick', label: `${state.config?.lang || 'ZH'} / ${state.config?.scope || 'all'}`,
          lang: state.config?.lang || 'ZH', scope: state.config?.scope || 'all',
          count: total, correct, score: state.score, timeSec: seconds, fullScore: null,
        });
        saveActiveProfile();
      }
    }

    if (isMock) {
      $('result-pill').textContent = '模擬卷完成';
      $('result-score').textContent = `${correct}/${total}`;
      $('result-title').textContent = acc >= 80 ? '好叻！' : acc >= 60 ? '唔錯！' : '繼續努力！';
      const answered = state.mockSelections.filter(Boolean).length;
      $('result-sub').textContent = `答對 ${correct} 題，共 ${total} 題${answered < total ? `（未作答 ${total - answered} 題）` : ''}。`;
      const chapter = state.config?.chapter || 'ALL';
      const label = mockChapterLabel(chapter);
      const rep = state.mockReports[mockReportKey(chapter)];
      $('result-best').textContent = rep ? `模擬卷最佳（${label}）：${rep.best}/${rep.fullScore || total} 分` : '';
    } else {
      $('result-pill').textContent = isNewBestQuick && state.score > 0 ? '🎉 新紀錄' : '挑戰完成';
      $('result-score').textContent = state.score.toLocaleString();
      $('result-title').textContent = acc >= 80 ? '好叻！' : acc >= 60 ? '唔錯！' : '繼續努力！';
      $('result-sub').textContent = `答對 ${correct} 題，共 ${total} 題。`;
      $('result-best').textContent = `本機最佳：${state.best.toLocaleString()} 分`;
    }
    $('result-correct').textContent = `${correct}/${total}`;
    $('result-acc').textContent = acc + '%';
    $('result-time').textContent = formatDuration(seconds);

    const review = state.answers.filter(a => !a.correct).slice(0, 120);
    $('review-list').innerHTML = review.length ? review.map(a => {
      const ansTxt = answerTextForDisplay(a.q || { answer: a.answer, answerText: a.answerText, options: a.options });
      return `<div class="review-card">
        <h4>${a.skipped ? '未作答' : a.timedOut ? '超時' : '答錯'} · ${escapeHtml(a.id)}</h4>
        <p>${escapeHtml(a.question)}</p>
        <p class="ans">正解：${escapeHtml(a.answer)}${ansTxt ? ` — ${escapeHtml(ansTxt)}` : ''}</p>
        <p class="your">你：${escapeHtml(a.your)}</p>
        ${a.explanation ? `<p>${escapeHtml(a.explanation)}</p>` : ''}
      </div>`;
    }).join('') : '<div class="card" style="text-align:center;color:#5b6b65">🎉 全部答對，冇錯題！</div>';
    showScreen('result');
  }

  function abandonMockIfNeeded() {
    if (state.mode === 'mock' && !state.completedThisQuiz && state.questions.length) {
      clearTimer();
      persistMockReport('abandoned');
      state.mode = 'quick';
    }
  }

  function goHome() {
    if ($('screen-quiz').classList.contains('active')) abandonMockIfNeeded();
    clearTimer();
    showScreen('start');
    renderProfile();
    renderDashboard();
    updateAvailable();
  }

  function toggleBookmark() {
    const q = state.questions[state.idx];
    if (!q) return;
    const rec = ensureRec(q);
    rec.marked = !rec.marked;
    saveActiveProfile();
    renderBookmarkButton(q);
  }

  // ---------- My Data ----------
  function breakdown(progress) {
    const chMap = new Map();
    const skillMap = new Map();
    for (const [key, rec] of Object.entries(progress || {})) {
      const attempts = Number(rec && rec.attempts) || 0;
      if (!attempts) continue;
      const q = DATA_MAP.get(key);
      if (!q) continue;
      const correct = Number(rec.correct) || 0;
      const ch = chapterLabel(q);
      const sk = skillLabel(q);
      for (const [map, label] of [[chMap, ch], [skillMap, sk]]) {
        const cur = map.get(label) || { label, attempts: 0, correct: 0 };
        cur.attempts += attempts;
        cur.correct += correct;
        map.set(label, cur);
      }
    }
    const finish = map => [...map.values()].map(x => ({ ...x, accuracy: Math.round((x.correct / x.attempts) * 100) }));
    return { chapters: finish(chMap), skills: finish(skillMap) };
  }
  function renderBars(rows, sortFn) {
    if (!rows.length) return '<div class="empty-state">未有作答數據。</div>';
    const sorted = [...rows].sort(sortFn);
    return sorted.map(r => {
      const pct = Math.max(0, Math.min(100, r.accuracy));
      return `<div class="chart-row${pct < 60 ? ' low' : ''}">
        <div class="chart-label" title="${escapeHtml(r.label)}">${escapeHtml(r.label)} (${r.correct}/${r.attempts})</div>
        <div class="chart-bar-track"><div class="chart-bar-fill" style="width:${pct}%"></div></div>
        <div class="chart-val">${pct}%</div>
      </div>`;
    }).join('');
  }
  function pairKeyOf(q) {
    const id = String(q && q.id || '');
    return id.length > 3 ? id.slice(3) : id;
  }
  function activeMockDetail() {
    const p = state.profiles[state.profile];
    return (p && p.mockDetail && typeof p.mockDetail === 'object') ? p.mockDetail : {};
  }
  function buildCoverage() {
    const pairs = new Map();
    for (const q of DATA) {
      const pk = pairKeyOf(q);
      if (!pk) continue;
      if (!pairs.has(pk)) pairs.set(pk, { key: pk, q, book: q.book || '未分類', ch: String(q.ch || ''), chapter: chapterLabel(q) });
    }
    const attempted = new Set();
    const collect = source => {
      for (const [key, rec] of Object.entries(source || {})) {
        if (!rec || (Number(rec.attempts) || 0) <= 0) continue;
        const q = DATA_MAP.get(key);
        if (q) attempted.add(pairKeyOf(q));
      }
    };
    collect(state.progress);
    collect(activeMockDetail());
    const bookMap = new Map();
    const chMap = new Map();
    for (const p of pairs.values()) {
      const done = attempted.has(p.key);
      const targets = [
        [bookMap, { key: p.book, label: p.book }],
        [chMap, { key: p.ch, label: p.chapter, ch: p.ch }],
      ];
      for (const [map, meta] of targets) {
        const cur = map.get(meta.key) || { ...meta, total: 0, done: 0 };
        cur.total += 1;
        if (done) cur.done += 1;
        map.set(meta.key, cur);
      }
    }
    const books = [...bookMap.values()].sort((a, b) => {
      const ia = BOOK_ORDER.indexOf(a.label), ib = BOOK_ORDER.indexOf(b.label);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.label.localeCompare(b.label);
    });
    const chapters = [...chMap.values()].sort((a, b) => {
      const na = parseInt(a.ch, 10), nb = parseInt(b.ch, 10);
      if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
      return String(a.ch).localeCompare(String(b.ch));
    });
    return { total: pairs.size, done: attempted.size, books, chapters };
  }
  function renderCoverage() {
    const el = $('coverage-report');
    if (!el) return;
    const cov = buildCoverage();
    if ($('coverage-total')) $('coverage-total').textContent = cov.total.toLocaleString();
    const pct = cov.total ? Math.round((cov.done / cov.total) * 100) : 0;
    const booksHtml = cov.books.map(b => {
      const p = b.total ? Math.round((b.done / b.total) * 100) : 0;
      return `<div class="coverage-book-row"><strong>${escapeHtml(b.label)}</strong><div class="chart-bar-track"><div class="chart-bar-fill" style="width:${p}%"></div></div><span class="cov-num">${b.done}/${b.total} · ${p}%</span></div>`;
    }).join('');
    el.innerHTML = `<div class="coverage-overall">
      <div class="coverage-overall-head"><strong>全題庫完成比率</strong><span>${cov.done.toLocaleString()} / ${cov.total.toLocaleString()} 題（${pct}%）</span></div>
      <div class="chart-bar-track"><div class="chart-bar-fill" style="width:${pct}%"></div></div>
    </div>
    <div class="small-note">按冊完成比率</div>
    <div class="coverage-books">${booksHtml || '<div class="empty-state">未有題目資料。</div>'}</div>`;
  }
  function sortPerfRows(rows) {
    return rows.sort((a, b) => {
      if (a.attempts && b.attempts) return a.accuracy - b.accuracy || b.attempts - a.attempts;
      if (a.attempts && !b.attempts) return -1;
      if (!a.attempts && b.attempts) return 1;
      return 0;
    });
  }
  function perfCardHtml(r, attr, value, extraMeta) {
    const pct = r.accuracy == null ? 0 : Math.max(0, Math.min(100, r.accuracy));
    const cls = r.attempts ? (pct < 60 ? ' low' : '') : ' untried';
    return `<div class="perf-card${cls}">
      <div class="perf-head"><strong>${escapeHtml(r.label)}</strong><button type="button" class="practice-mini" ${attr}="${escapeHtml(value)}">練習</button></div>
      <div class="perf-meta"><span>${r.attempts ? `作答 ${r.attempts} 次 · 正確率 ${pct}%` : '未做過'}</span>${extraMeta || ''}</div>
      <div class="chart-bar-track"><div class="chart-bar-fill" style="width:${pct}%"></div></div>
    </div>`;
  }
  function renderChapterPerformance() {
    const el = $('chapter-performance');
    if (!el) return;
    const perfMap = new Map(breakdown(state.progress).chapters.map(r => [r.label, r]));
    const cov = buildCoverage();
    const rows = cov.chapters.map(c => {
      const perf = perfMap.get(c.label);
      const total = c.total || 0;
      const covPct = total ? Math.round((c.done / total) * 100) : 0;
      return {
        ch: c.ch, label: c.label,
        attempts: perf ? perf.attempts : 0,
        accuracy: perf ? perf.accuracy : null,
        correct: perf ? perf.correct : 0,
        extra: `<span>完成 ${c.done}/${total}（${covPct}%）</span>`,
      };
    });
    rows.sort((a, b) => {
      if (a.attempts && b.attempts) return a.accuracy - b.accuracy || b.attempts - a.attempts;
      if (a.attempts && !b.attempts) return -1;
      if (!a.attempts && b.attempts) return 1;
      return (parseInt(a.ch, 10) || 999) - (parseInt(b.ch, 10) || 999);
    });
    el.innerHTML = rows.map(r => perfCardHtml(r, 'data-practice-ch', r.ch, r.extra)).join('') || '<div class="empty-state">未有題目資料。</div>';
  }
  function renderSkillPerformance() {
    const el = $('skill-performance');
    if (!el) return;
    const perfMap = new Map(breakdown(state.progress).skills.map(r => [r.label, r]));
    const pairSets = new Map();
    for (const q of DATA) {
      const label = skillLabel(q);
      if (!label) continue;
      if (!pairSets.has(label)) pairSets.set(label, new Set());
      pairSets.get(label).add(pairKeyOf(q));
    }
    const rows = [...pairSets.entries()].map(([label, set]) => {
      const perf = perfMap.get(label);
      return {
        label,
        attempts: perf ? perf.attempts : 0,
        accuracy: perf ? perf.accuracy : null,
        extra: `<span>題庫 ${set.size} 題</span>`,
      };
    });
    rows.sort((a, b) => {
      if (a.attempts && b.attempts) return a.accuracy - b.accuracy || b.attempts - a.attempts;
      if (a.attempts && !b.attempts) return -1;
      if (!a.attempts && b.attempts) return 1;
      return b.attempts - a.attempts || a.label.localeCompare(b.label);
    });
    el.innerHTML = rows.map(r => perfCardHtml(r, 'data-practice-skill', r.label, r.extra)).join('') || '<div class="empty-state">未有技巧資料。</div>';
  }
  function renderReviewMarked() {
    const el = $('review-marked');
    if (!el) return;
    const review = [];
    const marked = [];
    for (const [key, rec] of Object.entries(state.progress || {})) {
      if (!rec || (Number(rec.attempts) || 0) <= 0) continue;
      const q = DATA_MAP.get(key);
      if (!q) continue;
      if (rec.inReview) review.push({ q, rec });
      if (rec.marked) marked.push({ q, rec });
    }
    review.sort((a, b) => (Number(b.rec.wrong) || 0) - (Number(a.rec.wrong) || 0) || (Number(b.rec.attempts) || 0) - (Number(a.rec.attempts) || 0));
    marked.sort((a, b) => (Number(b.rec.lastSeen) || 0) - (Number(a.rec.lastSeen) || 0));
    const item = (x, kind) => {
      const wrong = Number(x.rec.wrong) || Math.max(0, (Number(x.rec.attempts) || 0) - (Number(x.rec.correct) || 0));
      const qNo = x.q.questionNo ? `第 ${x.q.questionNo} 題` : x.q.id;
      const stem = cleanStem(x.q.question || '').slice(0, 90);
      return `<div class="rm-item"><div class="rm-main"><div class="rm-title">${escapeHtml(qNo)} · ${escapeHtml(chapterLabel(x.q))} · ${escapeHtml(x.q.id)}</div><div class="rm-stem">${escapeHtml(stem)}${stem.length >= 90 ? '…' : ''}</div></div><div class="rm-count">${kind === 'review' ? `待溫 · 錯 ${wrong} 次` : '★ 已標記'}</div></div>`;
    };
    const reviewHtml = review.slice(0, 50).map(x => item(x, 'review')).join('') || '<div class="rm-empty">沒有待溫錯題，保持得不錯！</div>';
    const markedHtml = marked.slice(0, 50).map(x => item(x, 'marked')).join('') || '<div class="rm-empty">未有任何標記題目。</div>';
    el.innerHTML = `<div class="rm-section">
      <div class="rm-head"><h4>待溫錯題（${review.length} 題）</h4><button type="button" class="secondary" data-practice-action="review" ${review.length ? '' : 'disabled'}>重做待溫錯題（最多 10 題）</button></div>
      <div class="rm-list">${reviewHtml}</div>${review.length > 50 ? '<p class="small-note">只顯示首 50 題。</p>' : ''}
    </div>
    <div class="rm-section">
      <div class="rm-head"><h4>我標記的題目（${marked.length} 題）</h4><button type="button" class="secondary" data-practice-action="marked" ${marked.length ? '' : 'disabled'}>只做標記題目（最多 10 題）</button></div>
      <div class="rm-list">${markedHtml}</div>${marked.length > 50 ? '<p class="small-note">只顯示首 50 題。</p>' : ''}
    </div>`;
  }
  function renderRecentScoresChart() {
    const el = $('recent-scores-chart');
    if (!el) return;
    const items = [...state.history].slice(-24).map(h => {
      const full = h.mode === 'mock' ? (Number(h.fullScore) || Number(h.count) || 36) : (Number(h.count) || 0);
      const pct = full > 0 ? Math.round(((Number(h.correct) || 0) / full) * 100) : 0;
      const d = new Date(h.ts);
      const date = Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}/${d.getDate()}`;
      return { pct: Math.max(0, Math.min(100, pct)), label: `${h.correct || 0}/${full}`, date, kind: h.mode === 'mock' ? '模擬卷' : '練習' };
    });
    if (!items.length) { el.innerHTML = '<div class="score-chart-empty">未有測驗分數紀錄。</div>'; return; }
    el.innerHTML = items.map(x => `<div class="score-col${x.pct < 60 ? ' low' : ''}" title="${escapeHtml(`${x.date} · ${x.kind} ${x.label} · ${x.pct}%`)}"><div class="score-bar-label">${x.pct}%</div><div class="score-bar" style="height:${Math.max(4, x.pct)}%"></div><div class="score-bar-label">${escapeHtml(x.date)}</div></div>`).join('');
  }
  function startStatsPractice(pool) {
    if (!pool || !pool.length) {
      alert('此範圍暫時沒有符合目前語言篩選的題目。');
      return;
    }
    state.scope = 'all';
    document.querySelectorAll('#scope-pills .choice-pill').forEach(b => b.classList.toggle('active', b.dataset.scope === 'all'));
    startQuiz(pool, { limit: Math.min(10, pool.length) });
  }
  function statsLangPool(filterFn) {
    const lang = $('f-lang').value || 'ZH';
    return DATA.filter(q => (lang === 'BOTH' || q.lang === lang) && filterFn(q));
  }
  function practiceByChapter(ch) { startStatsPractice(statsLangPool(q => String(q.ch) === String(ch))); }
  function practiceBySkill(skill) { startStatsPractice(statsLangPool(q => skillLabel(q) === skill)); }
  function practiceReviewOrMarked(kind) { startStatsPractice(statsLangPool(q => kind === 'review' ? isInReview(q) : isMarked(q))); }

  function renderDataScreen() {
    const s = totalStats();
    $('data-acc').textContent = s.accuracy + '%';
    $('data-attempts').textContent = String(s.attempts);
    $('data-time').textContent = formatDuration(state.totalTimeSec);
    $('data-completions').textContent = String(state.completions);
    const cls = classOf(state.profile);
    const dataStudentNo = getStudentNoForProfile(state.profile);
    $('data-student-line').textContent = `學生：${state.profile}　班別：${cls || '未設定'}${dataStudentNo ? `　學生編號：${dataStudentNo}` : ''}`;

    // mock reports table
    const chMeta = mockChapterList('BOTH');
    const groups = [
      { key: 'all', label: '全部課題' },
      ...chMeta.map(c => ({ key: 'ch' + c.ch, label: `第 ${c.ch} 章${chapterTitleClean(c.title) ? ' · ' + chapterTitleClean(c.title) : ''}` })),
    ];
    const rows = groups.map(g => {
      const label = g.label;
      const rep = state.mockReports[g.key];
      if (!rep || !rep.attempts) {
        return `<tr><td>${escapeHtml(label)}</td><td class="num">0 次</td><td class="num">—</td><td class="num">—</td><td class="num">—</td><td class="num">—</td><td>—</td></tr>`;
      }
      const full = Number(rep.fullScore) || 36;
      const avgRate = Math.round((rep.totalCorrect / (rep.attempts * full)) * 100);
      return `<tr><td>${escapeHtml(label)}</td><td class="num">${rep.attempts} 次</td><td class="num">${rep.best}/${full}</td><td class="num">${rep.last}/${full}</td><td class="num">${avgRate}%</td><td class="num">${formatDuration(Math.round(rep.totalTimeSec / rep.attempts))}</td><td>${formatDateTime(rep.lastDate)}</td></tr>`;
    }).join('');
    $('mock-report').innerHTML = `<div class="table-scroll"><table class="data-table">
      <thead><tr><th>課題</th><th class="num">次數</th><th class="num">最高分</th><th class="num">最近一次</th><th class="num">平均得分率</th><th class="num">平均用時</th><th>最近日期</th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;

    // strengths / weaknesses
    const bd = breakdown(state.progress);
    function topList(rows, good) {
      const filtered = rows.filter(r => r.attempts > 0);
      const sorted = [...filtered].sort((a, b) => good ? (b.accuracy - a.accuracy || b.attempts - a.attempts) : (a.accuracy - b.accuracy || b.attempts - a.attempts));
      return sorted.slice(0, 5);
    }
    function swBox(title, rows) {
      const strong = topList(rows, true);
      const weak = topList(rows, false);
      const list = arr => arr.length ? arr.map(r => `<div class="sw-item ${arr === strong ? 'good' : 'bad'}"><span>${escapeHtml(r.label)}</span><span>${r.accuracy}% (${r.correct}/${r.attempts})</span></div>`).join('') : '<div class="empty-state">未有數據</div>';
      return `<div class="sw-box"><h4>${title}</h4><div class="sw-grid"><div><div class="small-note" style="margin-bottom:6px">強項</div><div class="sw-list">${list(strong)}</div></div><div><div class="small-note" style="margin-bottom:6px">弱項</div><div class="sw-list">${list(weak)}</div></div></div></div>`;
    }
    $('strength-weakness').innerHTML = swBox('課次', bd.chapters) + '<div style="height:14px"></div>' + swBox('技巧', bd.skills);

    // enhanced statistics (coverage / performance / review / recent scores)
    renderCoverage();
    renderChapterPerformance();
    renderSkillPerformance();
    renderReviewMarked();
    renderRecentScoresChart();

    // history
    const hist = [...state.history].reverse().slice(0, 60);
    if (!hist.length) {
      $('history-list').innerHTML = '<div class="empty-state">未有測驗紀錄。</div>';
    } else {
      $('history-list').innerHTML = hist.map(h => {
        const modeLabel = h.mode === 'mock' ? `模擬卷（${h.label}）` : '練習';
        const scoreTxt = h.mode === 'mock' ? `${h.correct}/${h.fullScore || 36}` : `${h.correct}/${h.count} · ${h.score} 分`;
        const extra = h.reason === 'abandoned' ? '（中途退出）' : h.reason === 'timeout' ? '（逾時）' : '';
        return `<div class="history-item">
          <div><div class="history-main">${escapeHtml(modeLabel)} · ${escapeHtml(scoreTxt)}${extra}</div>
          <div class="history-meta">${formatDateTime(h.ts)} · 用時 ${formatDuration(h.timeSec)}</div></div>
          <div class="history-meta">${escapeHtml(h.lang || '')}</div>
        </div>`;
      }).join('');
    }
  }

  // ---------- Teacher dashboard ----------
  function parseRosterText(text) {
    const out = [];
    for (const rawLine of String(text || '').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const parts = line.split(/[,，\t]+/).map(x => x.trim()).filter(Boolean);
      if (!parts.length) continue;
      let cls = '', name = parts[0];
      if (parts.length >= 2) {
        const a = parts[0], b = parts[1];
        const looksClass = v => /^(?:[1-6][A-Ea-e]|[SPsp][1-6]|\d{1,2}[A-Ea-e]?)$/.test(v);
        if (looksClass(a) && !looksClass(b)) { cls = a; name = b; }
        else if (looksClass(b) && !looksClass(a)) { name = a; cls = b; }
        else { name = a; cls = b; }
      }
      name = name.replace(/^[0-9]+\s+/, '').trim();
      if (name) out.push({ name, class: cls });
    }
    return out;
  }
  function ensureStudentProfile(name, cls) {
    const clean = String(name || '').trim();
    if (!clean) return;
    if (!state.profiles[clean]) state.profiles[clean] = makeProfile(clean);
    ensureProfileShape(state.profiles[clean]);
    if (cls) state.profiles[clean].class = cls;
    const existing = state.roster.find(r => r.name === clean);
    if (existing) {
      if (cls) existing.class = cls;
    } else {
      state.roster.push({ name: clean, class: cls || '' });
    }
  }
  function profileSummary(name) {
    const p = ensureProfileShape(state.profiles[name] || makeProfile(name));
    const quick = totalStats(p.progress);
    let mockAttempts = 0, mockCorrect = 0;
    for (const rec of Object.values(p.mockDetail || {})) {
      if (!rec) continue;
      mockAttempts += Number(rec.attempts) || 0;
      mockCorrect += Number(rec.correct) || 0;
    }
    const attempts = quick.attempts + mockAttempts;
    const correct = quick.correct + mockCorrect;
    const lastTs = p.history.reduce((m, h) => Math.max(m, Number(h.ts) || 0), 0);
    return {
      name, class: classOf(name),
      completions: p.completions,
      attempts, correct,
      accuracy: attempts ? Math.round((correct / attempts) * 100) : 0,
      totalTimeSec: p.totalTimeSec,
      best: p.best,
      lastTs,
    };
  }
  function renderTeacherScreen() {
    // roster chips
    $('roster-list').innerHTML = state.roster.length
      ? state.roster.map(r => `<span class="roster-chip"><strong>${escapeHtml(r.class || '—')} ${escapeHtml(r.name)}</strong><button type="button" class="mini-btn" data-switch="${escapeHtml(r.name)}">切換</button><button type="button" class="mini-btn danger" data-del="${escapeHtml(r.name)}">刪除</button></span>`).join('')
      : '<span class="empty-state">未匯入名單。</span>';

    // student table: roster order first, then other profiles
    const names = [];
    const seen = new Set();
    for (const r of state.roster) { if (!isExcludedFromOverallProfile(r.name) && !seen.has(r.name)) { names.push(r.name); seen.add(r.name); } }
    for (const n of Object.keys(state.profiles)) { if (!isExcludedFromOverallProfile(n) && !seen.has(n)) { names.push(n); seen.add(n); } }
    const rows = names.map(name => {
      const s = profileSummary(name);
      const studentNo = getStudentNoForProfile(name);
      return `<tr class="${name === state.profile ? 'active-row' : ''}">
        <td>${escapeHtml(name)}${name === state.profile ? ' <span class="badge">目前</span>' : ''}</td>
        <td>${escapeHtml(studentNo || '—')}</td>
        <td>${escapeHtml(s.class || '—')}</td>
        <td class="num">${s.completions}</td>
        <td class="num">${s.attempts}</td>
        <td class="num">${s.accuracy}%</td>
        <td class="num">${formatDuration(s.totalTimeSec)}</td>
        <td class="num">${s.best || 0}</td>
        <td>${formatDateTime(s.lastTs)}</td>
        <td><button type="button" class="mini-btn" data-switch="${escapeHtml(name)}">切換</button></td>
      </tr>`;
    }).join('');
    $('teacher-table').innerHTML = `<div class="table-scroll"><table class="data-table">
      <thead><tr><th>學生</th><th>學生編號</th><th>班別</th><th class="num">測驗次數</th><th class="num">答題數</th><th class="num">正確率</th><th class="num">累計用時</th><th class="num">最佳分數</th><th>最近活躍</th><th>操作</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="10">未有學生資料</td></tr>'}</tbody></table></div>`;

    // per-question distribution across all profiles (quick + mock)
    const agg = new Map();
    function addRec(key, rec) {
      if (!rec) return;
      const attempts = Number(rec.attempts) || 0;
      if (!attempts) return;
      let a = agg.get(key);
      if (!a) { a = { attempts: 0, correct: 0, choices: { A: 0, B: 0, C: 0, D: 0, timeout: 0, skipped: 0 } }; agg.set(key, a); }
      a.attempts += attempts;
      a.correct += Number(rec.correct) || 0;
      const c = rec.choices || {};
      for (const k of ['A', 'B', 'C', 'D', 'timeout', 'skipped']) a.choices[k] += Number(c[k]) || 0;
    }
    for (const [profileName, p] of Object.entries(state.profiles)) {
      if (!p || isExcludedFromOverallProfile(profileName)) continue;
      for (const [k, rec] of Object.entries(p.progress || {})) addRec(k, rec);
      for (const [k, rec] of Object.entries(p.mockDetail || {})) addRec(k, rec);
    }
    const items = [...agg.entries()]
      .map(([key, a]) => ({ key, ...a, q: DATA_MAP.get(key) }))
      .filter(x => x.q)
      .sort((a, b) => b.attempts - a.attempts || (a.correct / a.attempts) - (b.correct / b.attempts))
      .slice(0, 120);
    $('teacher-questions').innerHTML = items.length ? items.map(x => {
      const pct = Math.round((x.correct / x.attempts) * 100);
      return `<div class="dist-card">
        <h4>${escapeHtml(x.q.lang)} · ${escapeHtml(x.q.id)} · ${escapeHtml(chapterLabel(x.q))} · ${escapeHtml(skillLabel(x.q))}</h4>
        <p>${escapeHtml(cleanStem(x.q.question).slice(0, 160))}${cleanStem(x.q.question).length > 160 ? '…' : ''}</p>
        <div class="dist-bars">
          <span>作答 <b>${x.attempts}</b></span>
          <span class="dist-correct">正確 <b>${pct}%</b>（${x.correct}/${x.attempts}）</span>
          <span>A: <b>${x.choices.A}</b></span>
          <span>B: <b>${x.choices.B}</b></span>
          <span>C: <b>${x.choices.C}</b></span>
          <span>D: <b>${x.choices.D}</b></span>
          <span>超時: <b>${x.choices.timeout}</b></span>
        </div>
      </div>`;
    }).join('') : '<div class="empty-state">未有作答紀錄。</div>';
  }

  // ---------- keyboard / events ----------
  function handleKey(e) {
    if (!$('screen-quiz').classList.contains('active')) return;
    if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (state.mode === 'mock') {
      const map = { a: 'A', b: 'B', c: 'C', d: 'D', '1': 'A', '2': 'B', '3': 'C', '4': 'D' };
      if (map[k]) { e.preventDefault(); selectMockOption(map[k]); }
      if (k === 'enter' || k === ' ') { e.preventDefault(); if (!$('btn-next').classList.contains('hidden')) $('btn-next').click(); }
      return;
    }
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
    $('f-timer').addEventListener('change', updateAvailable);
    $('mock-lang').addEventListener('change', populateMockChapters);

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

    $('btn-start-mock').addEventListener('click', () => startMockQuiz());
    $('btn-data-mock').addEventListener('click', startMockFromDataButton);

    $('btn-edit-name').addEventListener('click', () => {
      const oldName = state.profile;
      const inputName = window.prompt('輸入你的稱呼／學生姓名', oldName);
      if (inputName === null) return;
      const newName = String(inputName).trim().slice(0, 30) || '同學';
      if (newName !== oldName) {
        const existing = !!state.profiles[newName] || state.roster.some(r => r.name === newName);
        if (existing) {
          switchProfile(newName);
        } else {
          // rename current profile (preserve data)
          saveActiveProfile();
          const p = state.profiles[oldName];
          delete state.profiles[oldName];
          p.class = '';
          ensureProfileShape(p);
          state.profiles[newName] = p;
          state.profile = newName;
          state.roster = state.roster.map(r => r.name === oldName ? { ...r, name: newName } : r);
          loadActiveProfileToState();
          saveActiveProfile();
        }
      }
      const curClass = classOf(state.profile);
      const inputClass = window.prompt('班別（例如：2A，可留空）', curClass);
      if (inputClass !== null) {
        const cls = String(inputClass).trim();
        const p = ensureProfileShape(state.profiles[state.profile]);
        p.class = cls;
        const r = state.roster.find(x => x.name === state.profile);
        if (r) r.class = cls;
        saveActiveProfile();
      }
      renderProfile();
      renderDashboard();
      updateAvailable();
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
      if (state.config.mode === 'mock') {
        startMockQuiz(state.config.chapter, state.config.lang);
      } else {
        const pool = scopedPool(filteredPool());
        if (!pool.length) { goHome(); return; }
        startQuiz(pool, { limit: state.config.count });
      }
    });

    $('btn-open-data').addEventListener('click', () => {
      renderDataScreen();
      showScreen('data');
    });
    $('btn-data-back').addEventListener('click', goHome);
    $('screen-data').addEventListener('click', e => {
      const chBtn = e.target.closest('button[data-practice-ch]');
      if (chBtn) { practiceByChapter(chBtn.dataset.practiceCh); return; }
      const skillBtn = e.target.closest('button[data-practice-skill]');
      if (skillBtn) { practiceBySkill(skillBtn.dataset.practiceSkill); return; }
      const actBtn = e.target.closest('button[data-practice-action]');
      if (actBtn) { practiceReviewOrMarked(actBtn.dataset.practiceAction); return; }
    });
    $('btn-open-teacher').addEventListener('click', () => {
      if (!isWhitelisted(currentAccountEmail)) return;
      renderTeacherScreen();
      renderWhitelistUI();
      renderLoginAllowlistUI();
      showScreen('teacher');
    });
    $('btn-teacher-back').addEventListener('click', goHome);

    // roster buttons (delegation)
    $('roster-list').addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.switch) {
        const name = btn.dataset.switch;
        switchProfile(name);
        goHome();
      } else if (btn.dataset.del) {
        const name = btn.dataset.del;
        state.roster = state.roster.filter(r => r.name !== name);
        savePersistentMeta();
        renderTeacherScreen();
      }
    });
    $('teacher-table').addEventListener('click', e => {
      const btn = e.target.closest('button[data-switch]');
      if (!btn) return;
      switchProfile(btn.dataset.switch);
      goHome();
    });
    $('btn-import-roster').addEventListener('click', () => {
      const entries = parseRosterText($('roster-input').value);
      if (!entries.length) { alert('請先輸入學生名單（每行一位）。'); return; }
      for (const e of entries) ensureStudentProfile(e.name, e.class);
      savePersistentMeta();
      $('roster-input').value = '';
      renderTeacherScreen();
    });
    $('btn-clear-roster').addEventListener('click', () => {
      if (!state.roster.length) return;
      if (!confirm('確定清除學生名單？（學生成績資料會保留）')) return;
      state.roster = [];
      savePersistentMeta();
      renderTeacherScreen();
    });
    $('btn-recalc').addEventListener('click', () => {
      saveActiveProfile();
      renderTeacherScreen();
    });
    $('btn-add-whitelist').addEventListener('click', addWhitelistFromInput);
    $('whitelist-input').addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); addWhitelistFromInput(); }
    });
    $('whitelist-list').addEventListener('click', e => {
      const btn = e.target.closest('button[data-del-whitelist]');
      if (!btn) return;
      const email = normalizeEmail(btn.dataset.delWhitelist);
      if (isAdminEmail(email)) { whitelistMessage('管理員電郵不可移除。', true); return; }
      saveWhitelist(loadWhitelist().filter(x => x !== email));
      renderWhitelistUI();
      whitelistMessage('已移除 ' + email, false);
    });
    $('btn-add-login-allow').addEventListener('click', addLoginAllowFromInput);
    $('login-allow-list').addEventListener('click', e => {
      const btn = e.target.closest('button[data-del-login-allow]');
      if (!btn) return;
      const email = normalizeEmail(btn.dataset.delLoginAllow);
      if (ADMIN_EMAILS.includes(email)) { loginAllowMessage('管理員電郵不可移除。', true); return; }
      saveLoginAllowlist(loadLoginAllowlist().filter(x => x.email !== email));
      renderLoginAllowlistUI();
      loginAllowMessage('已移除 ' + email, false);
    });
    document.addEventListener('keydown', handleKey);
  }

  // ---------- student registration / session ----------
  const DEFAULT_WHITELIST = ['ksl@fss.edu.hk'];
  const ADMIN_EMAILS = ['ksl@fss.edu.hk'];
  const DEFAULT_LOGIN_ALLOW = [
    { email: 'ksl@fss.edu.hk', zhName: '鄺劭良', enName: 'Kwong Siu Leung Kenny' },
    { email: '233429@fss.edu.hk', zhName: '陳歡璽' },
    { email: '211314@fss.edu.hk', zhName: '張琪穎' },
    { email: '211417@fss.edu.hk', zhName: '黎耀榮' },
    { email: '211122@fss.edu.hk', zhName: '李光城' },
    { email: '211123@fss.edu.hk', zhName: '李梓軒' },
    { email: '211125@fss.edu.hk', zhName: '劉峻銘' },
    { email: '211223@fss.edu.hk', zhName: '麥彬葉' },
    { email: '211101@fss.edu.hk', zhName: '陳安蕎' },
    { email: '233401@fss.edu.hk', zhName: '陳奕君' },
    { email: '211103@fss.edu.hk', zhName: '霍詠蕎' },
    { email: '211406@fss.edu.hk', zhName: '林楚燕' },
    { email: '211108@fss.edu.hk', zhName: '李昕穎' },
    { email: '211305@fss.edu.hk', zhName: '李瑜晴' },
    { email: '211307@fss.edu.hk', zhName: '吳旻瑄' },
    { email: '211210@fss.edu.hk', zhName: '柯卓言' },
    { email: '233402@fss.edu.hk', zhName: '施雅惠' },
    { email: '211410@fss.edu.hk', zhName: '蔡梓滢' },
    { email: '233129@fss.edu.hk', zhName: '尹雅慧' },
    { email: '211215@fss.edu.hk', zhName: '蔡俊森' },
    { email: '211318@fss.edu.hk', zhName: '莊庭滐' },
    { email: '211120@fss.edu.hk', zhName: '林鈞澔' },
    { email: '211121@fss.edu.hk', zhName: '李浚旻' },
    { email: '211327@fss.edu.hk', zhName: '董逸康' },
  ];
  let currentAccountEmail = '';
  function normalizeEmail(v) { return String(v || '').trim().toLowerCase(); }
  function loadAccounts() {
    const arr = safeJson(STORAGE.accounts, []);
    return Array.isArray(arr) ? arr.filter(a => a && typeof a.email === 'string' && a.email.trim()) : [];
  }
  function saveAccounts(accounts) { safeSet(STORAGE.accounts, JSON.stringify(accounts)); }
  function isValidSchoolEmail(email) {
    return /^[a-z0-9._%+-]+@fss\.edu\.hk$/i.test(email);
  }
  function loadWhitelist() {
    const raw = safeJson(STORAGE.whitelist, null);
    let list = Array.isArray(raw) ? raw.map(normalizeEmail).filter(isValidSchoolEmail) : [];
    list = [...new Set(list)];
    if (!list.length) list = DEFAULT_WHITELIST.slice();
    for (const admin of ADMIN_EMAILS) if (!list.includes(admin)) list.push(admin);
    if (!Array.isArray(raw) || raw.length !== list.length) saveWhitelist(list);
    return list;
  }
  function saveWhitelist(list) {
    const clean = [...new Set((Array.isArray(list) ? list : []).map(normalizeEmail).filter(isValidSchoolEmail))];
    safeSet(STORAGE.whitelist, JSON.stringify(clean));
  }
  function isWhitelisted(email) { return loadWhitelist().includes(normalizeEmail(email)); }
  function isAdminEmail(email) { return ADMIN_EMAILS.includes(normalizeEmail(email)); }
  function getTeacherProfileNames() {
    const whitelist = loadWhitelist();
    const accounts = loadAccounts();
    const names = new Set();
    for (const a of accounts) {
      if (whitelist.includes(normalizeEmail(a.email))) {
        const name = String(a.zhName || '').trim().slice(0, 40);
        if (name) names.add(name);
      }
    }
    return names;
  }
  function isExcludedFromOverallProfile(name) {
    const clean = String(name || '').trim();
    if (!clean) return true;
    if (clean === '同學') return true;
    return getTeacherProfileNames().has(clean);
  }
  function normalizeLoginAllowEntry(e) {
    if (!e || typeof e !== 'object') return null;
    const email = normalizeEmail(e.email);
    if (!isValidSchoolEmail(email)) return null;
    return {
      email,
      class: String(e.class || '').trim().slice(0, 20),
      zhName: String(e.zhName || '').trim().slice(0, 40),
      enName: String(e.enName || '').trim().slice(0, 80),
      createdAt: Number(e.createdAt) || Date.now(),
    };
  }
  function loadLoginAllowlist() {
    const raw = safeJson(STORAGE.loginAllowlist, null);
    const map = new Map();
    if (Array.isArray(raw)) {
      for (const item of raw) {
        const e = normalizeLoginAllowEntry(item);
        if (e && !map.has(e.email)) map.set(e.email, e);
      }
    }
    let list = [...map.values()];
    let changed = !Array.isArray(raw);
    const seeded = safeGet(STORAGE.loginAllowSeeded, '') === '2';
    if (!seeded) {
      for (const def of DEFAULT_LOGIN_ALLOW) {
        if (!list.some(x => x.email === normalizeEmail(def.email))) {
          list.push({
            email: normalizeEmail(def.email),
            class: String(def.class || '').trim().slice(0, 20),
            zhName: String(def.zhName || '').trim().slice(0, 40),
            enName: String(def.enName || '').trim().slice(0, 80),
            createdAt: Date.now(),
          });
          changed = true;
        }
      }
      safeSet(STORAGE.loginAllowSeeded, '2');
    }
    for (const admin of ADMIN_EMAILS) {
      if (!list.some(x => x.email === admin)) {
        const def = DEFAULT_LOGIN_ALLOW.find(x => x.email === admin) || { email: admin, class: '', zhName: '', enName: '' };
        list.unshift({ ...def, class: '', createdAt: Date.now() });
        changed = true;
      }
    }
    if (changed || !Array.isArray(raw) || list.length !== raw.length) saveLoginAllowlist(list);
    return list;
  }
  function saveLoginAllowlist(list) {
    const clean = [];
    for (const raw of Array.isArray(list) ? list : []) {
      const e = normalizeLoginAllowEntry(raw);
      if (!e) continue;
      const i = clean.findIndex(x => x.email === e.email);
      if (i >= 0) clean[i] = { ...clean[i], ...e }; else clean.push(e);
    }
    safeSet(STORAGE.loginAllowlist, JSON.stringify(clean));
  }
  function getLoginAllowEntry(email) {
    const e = normalizeEmail(email);
    return loadLoginAllowlist().find(x => x.email === e) || null;
  }
  function isLoginAllowed(email) {
    const e = normalizeEmail(email);
    if (!isValidSchoolEmail(e)) return false;
    return loadLoginAllowlist().some(x => x.email === e) || isWhitelisted(e);
  }
  function studentNoFromEmail(email) {
    const digits = String(email || '').match(/\d/g);
    if (!digits) return '';
    return digits.slice(0, 6).join('');
  }
  function getAccountByProfileName(name) {
    const clean = String(name || '').trim();
    if (!clean) return null;
    return loadAccounts().find(a => String(a.zhName || '').trim() === clean) || null;
  }
  function getStudentNoForProfile(name) {
    const account = getAccountByProfileName(name);
    return account ? studentNoFromEmail(account.email) : '';
  }
  function isValidZhName(name) {
    const s = String(name || '').trim();
    return s.length >= 1 && s.length <= 40 && /[\u4e00-\u9fff]/.test(s);
  }
  function isValidEnName(name) {
    const s = String(name || '').trim();
    return s.length >= 2 && s.length <= 80 && /^[A-Za-z][A-Za-z .'-]*$/.test(s) && /[A-Za-z]{2,}/.test(s);
  }
  function getSessionAccount() {
    const email = normalizeEmail(safeGet(STORAGE.session, ''));
    if (!email) return null;
    return loadAccounts().find(a => normalizeEmail(a.email) === email) || null;
  }
  function showAuthError(msg) {
    const el = $('auth-error');
    if (!el) return;
    if (!msg) { el.textContent = ''; el.classList.add('hidden'); }
    else { el.textContent = msg; el.classList.remove('hidden'); }
  }
  function setAuthGate(show) {
    const gate = $('auth-gate');
    if (!gate) return;
    gate.classList.toggle('hidden', !show);
    if (show) setTimeout(() => { const e = $('auth-email'); if (e) e.focus(); }, 60);
  }
  function renderAccount(account) {
    const badge = $('account-badge');
    const logout = $('btn-logout');
    const editBtn = $('btn-edit-name');
    const teacherCard = $('teacher-feature-card');
    currentAccountEmail = account ? normalizeEmail(account.email) : '';
    if (account) {
      if (badge) {
        badge.textContent = `${account.zhName} · ${account.enName}`;
        badge.title = account.email;
        badge.classList.remove('hidden');
      }
      if (logout) logout.classList.remove('hidden');
      if (editBtn) editBtn.classList.add('hidden');
      if (teacherCard) teacherCard.classList.toggle('hidden', !isWhitelisted(account.email));
    } else {
      if (badge) { badge.textContent = ''; badge.classList.add('hidden'); badge.removeAttribute('title'); }
      if (logout) logout.classList.add('hidden');
      if (editBtn) editBtn.classList.remove('hidden');
      if (teacherCard) teacherCard.classList.add('hidden');
    }
  }
  function activateAccount(account) {
    const profileName = String(account.zhName || '').trim().slice(0, 40) || '同學';
    if (!state.profiles[profileName]) state.profiles[profileName] = makeProfile(profileName);
    ensureProfileShape(state.profiles[profileName]);
    if (profileName !== state.profile) switchProfile(profileName);
    if (account.class) {
      const p = ensureProfileShape(state.profiles[profileName]);
      p.class = String(account.class).trim().slice(0, 20);
      const r = state.roster.find(x => x.name === profileName);
      if (r) r.class = p.class;
    }
    saveActiveProfile();
    safeSet(STORAGE.session, normalizeEmail(account.email));
    renderAccount(account);
    setAuthGate(false);
    renderProfile();
    renderDashboard();
    updateAvailable();
    goHome();
  }
  // ---------- Google Sign-In (school @fss.edu.hk accounts) ----------
  const GOOGLE_CLIENT_ID = String(window.MC_GOOGLE_CLIENT_ID || '').trim();
  function setGoogleStatus(msg) {
    const el = $('google-signin-status');
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('hidden', !msg);
  }
  function loadGoogleScript() {
    return new Promise((resolve, reject) => {
      if (window.google && google.accounts && google.accounts.id) { resolve(); return; }
      const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error('load failed')), { once: true });
        return;
      }
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('load failed'));
      document.head.appendChild(s);
    });
  }
  function extractGoogleNames(payload) {
    const fields = [payload.family_name, payload.given_name, payload.name]
      .filter(x => typeof x === 'string' && x.trim()).map(x => x.trim());
    const cjkField = fields.find(x => /[\u4e00-\u9fff]/.test(x));
    let zhName = '';
    if (cjkField) {
      const runs = cjkField.match(/[\u4e00-\u9fff·]+/g);
      zhName = runs ? runs.join('') : cjkField;
    }
    const enField = fields.find(x => /[A-Za-z]{2,}/.test(x) && !/[\u4e00-\u9fff]/.test(x))
      || fields.find(x => /[A-Za-z]{2,}/.test(x));
    let enName = '';
    if (enField) enName = enField.replace(/[\u4e00-\u9fff]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!zhName) zhName = (payload.name && /[\u4e00-\u9fff]/.test(payload.name)) ? payload.name : normalizeEmail(payload.email).split('@')[0];
    if (!enName) enName = (payload.name && /[A-Za-z]{2,}/.test(payload.name)) ? payload.name.replace(/[\u4e00-\u9fff]+/g, ' ').replace(/\s+/g, ' ').trim() : zhName;
    return { zhName: zhName.slice(0, 40), enName: enName.slice(0, 80) };
  }
  function parseGoogleCredential(credential) {
    const parts = String(credential || '').split('.');
    if (parts.length < 2) throw new Error('Google 登入憑證無效。');
    let payload;
    try {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - b64.length % 4) % 4);
      const binary = atob(padded);
      const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0));
      payload = JSON.parse(new TextDecoder('utf-8').decode(bytes));
    } catch { throw new Error('Google 登入憑證無法解讀。'); }
    if (payload.iss !== 'https://accounts.google.com' && payload.iss !== 'accounts.google.com') {
      throw new Error('Google 登入憑證來源不正確。');
    }
    if (GOOGLE_CLIENT_ID && payload.aud !== GOOGLE_CLIENT_ID) {
      throw new Error('Google 登入憑證不屬於此網站。');
    }
    if (!payload.email_verified) throw new Error('你的 Google 電郵尚未驗證。');
    const email = normalizeEmail(payload.email);
    if (!isValidSchoolEmail(email) || (payload.hd && payload.hd !== 'fss.edu.hk')) {
      throw new Error('只接受 @fss.edu.hk 學校 Google 帳戶登入。');
    }
    const names = extractGoogleNames(payload);
    return {
      email, zhName: names.zhName, enName: names.enName,
      picture: payload.picture || '', sub: payload.sub || '', name: payload.name || '',
    };
  }
  function handleGoogleCredential(response) {
    try {
      const parsed = parseGoogleCredential(response && response.credential);
      if (!isLoginAllowed(parsed.email)) {
        throw new Error('此 Google 帳戶不在登入名單，請聯絡老師將你的學校電郵加入可登入名單。');
      }
      const allow = getLoginAllowEntry(parsed.email);
      const allowZh = allow && isValidZhName(allow.zhName) ? allow.zhName : '';
      const allowEn = allow && isValidEnName(allow.enName) ? allow.enName : '';
      const allowClass = allow ? String(allow.class || '').trim().slice(0, 20) : '';
      const accounts = loadAccounts();
      let account = accounts.find(a => normalizeEmail(a.email) === parsed.email);
      if (account) {
        if (!isValidZhName(account.zhName)) account.zhName = allowZh || parsed.zhName;
        if (!isValidEnName(account.enName)) account.enName = allowEn || parsed.enName;
        if (allowZh && account.zhName !== allowZh && !state.profiles[allowZh]) account.zhName = allowZh;
        if (allowEn && account.enName !== allowEn && !state.profiles[allowEn]) account.enName = allowEn;
        if (allowClass && !account.class) account.class = allowClass;
        account.picture = parsed.picture || account.picture || '';
        account.googleSub = parsed.sub || account.googleSub || '';
        account.via = 'google';
      } else {
        account = {
          email: parsed.email,
          zhName: allowZh || parsed.zhName,
          enName: allowEn || parsed.enName,
          class: allowClass,
          picture: parsed.picture, googleSub: parsed.sub, via: 'google', createdAt: Date.now(),
        };
        accounts.push(account);
      }
      saveAccounts(accounts);
      showAuthError('');
      activateAccount(account);
    } catch (err) {
      showAuthError(String(err && err.message ? err.message : err));
    }
  }
  function setupGoogleSignIn() {
    const btn = $('google-signin-btn');
    if (!btn) return;
    if (!GOOGLE_CLIENT_ID) {
      setGoogleStatus('未設定 Google 登入 Client ID。');
      showAuthError('Google 登入尚未設定，請聯絡老師。');
      return;
    }
    if (btn.dataset.ready === '1') return;
    setGoogleStatus('正在載入 Google 登入…');
    loadGoogleScript().then(() => {
      google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: handleGoogleCredential,
        auto_select: false,
        ux_mode: 'popup',
      });
      btn.innerHTML = '';
      google.accounts.id.renderButton(btn, {
        theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill',
        logo_alignment: 'left', width: 300, locale: 'zh_TW',
      });
      btn.dataset.ready = '1';
      setGoogleStatus('請按上方按鈕，用學校 @fss.edu.hk Google 帳戶登入。');
    }).catch(() => {
      setGoogleStatus('');
      showAuthError('Google 登入載入失敗，請檢查網絡後重新載入頁面。');
    });
  }

  function initAuth() {
    loadWhitelist();
    loadLoginAllowlist();
    const accounts = loadAccounts();
    let session = getSessionAccount();
    if (session && !isLoginAllowed(session.email)) {
      session = null;
      try { localStorage.removeItem(STORAGE.session); } catch {}
    }
    if (session) {
      renderAccount(session);
      setAuthGate(false);
      const profileName = String(session.zhName || '').trim().slice(0, 40) || '同學';
      if (profileName !== state.profile) {
        if (!state.profiles[profileName]) state.profiles[profileName] = makeProfile(profileName);
        ensureProfileShape(state.profiles[profileName]);
        switchProfile(profileName);
        saveActiveProfile();
      }
      renderProfile();
      renderDashboard();
      updateAvailable();
    } else {
      renderAccount(null);
      setAuthGate(true);
    }
    setupGoogleSignIn();
    $('btn-logout').addEventListener('click', () => {
      try { localStorage.removeItem(STORAGE.session); } catch {}
      renderAccount(null);
      showAuthError('');
      setAuthGate(true);
    });
  }

  function whitelistMessage(msg, isError) {
    const el = $('whitelist-msg');
    if (!el) return;
    if (!msg) { el.textContent = ''; el.classList.add('hidden'); return; }
    el.textContent = msg;
    el.classList.remove('hidden');
    el.style.color = isError ? 'var(--bad)' : 'var(--good)';
  }
  function renderWhitelistUI() {
    const el = $('whitelist-list');
    if (!el) return;
    const list = loadWhitelist();
    el.innerHTML = list.map(email => {
      const admin = isAdminEmail(email);
      return `<span class="roster-chip"><strong>${escapeHtml(email)}</strong>${admin
        ? ' <span class="badge">管理員</span>'
        : ` <button type="button" class="mini-btn danger" data-del-whitelist="${escapeHtml(email)}">移除</button>`}</span>`;
    }).join('');
  }
  function addWhitelistFromInput() {
    const raw = String($('whitelist-input').value || '');
    const parts = raw.split(/[\s,;]+/).map(normalizeEmail).filter(Boolean);
    if (!parts.length) { whitelistMessage('請輸入電郵地址。', true); return; }
    const invalid = parts.filter(e => !isValidSchoolEmail(e));
    if (invalid.length) {
      whitelistMessage('只接受 @fss.edu.hk 電郵；無效：' + invalid.join(', '), true);
      return;
    }
    const list = loadWhitelist();
    let added = 0;
    for (const email of parts) {
      if (!list.includes(email)) { list.push(email); added += 1; }
    }
    saveWhitelist(list);
    $('whitelist-input').value = '';
    renderWhitelistUI();
    whitelistMessage(added ? `已加入 ${added} 個電郵到白名單。` : '這些電郵已在白名單。', false);
  }

  function loginAllowMessage(msg, isError) {
    const el = $('login-allow-msg');
    if (!el) return;
    if (!msg) { el.textContent = ''; el.classList.add('hidden'); return; }
    el.textContent = msg;
    el.classList.remove('hidden');
    el.style.color = isError ? 'var(--bad)' : 'var(--good)';
  }
  function parseLoginAllowLine(line) {
    const parts = String(line || '').trim().split(/[，,\t]+/).map(x => x.trim());
    if (!parts.length || !parts[0]) return null;
    const email = normalizeEmail(parts[0]);
    if (!email) return null;
    let cls = '', zh = '', en = '';
    if (parts.length <= 2) {
      const name = parts[1] || '';
      if (/[\u4e00-\u9fff]/.test(name)) zh = name;
      else en = name;
    } else if (parts.length === 3) {
      zh = parts[1]; en = parts[2];
    } else {
      cls = parts[1]; zh = parts[2]; en = parts[3];
    }
    return { email, class: cls, zhName: zh, enName: en };
  }
  function renderLoginAllowlistUI() {
    const el = $('login-allow-list');
    if (!el) return;
    const list = loadLoginAllowlist();
    el.innerHTML = list.map(e => {
      const admin = ADMIN_EMAILS.includes(e.email);
      const studentNo = studentNoFromEmail(e.email);
      const meta = [e.class, studentNo ? `學號 ${studentNo}` : '', e.zhName, e.enName].filter(Boolean).join(' · ');
      return `<span class="roster-chip"><strong>${escapeHtml(e.email)}</strong>${meta ? ` <span class="muted">${escapeHtml(meta)}</span>` : ''}${admin
        ? ' <span class="badge">管理員</span>'
        : ` <button type="button" class="mini-btn danger" data-del-login-allow="${escapeHtml(e.email)}">移除</button>`}</span>`;
    }).join('');
  }
  function addLoginAllowFromInput() {
    const rawLines = String($('login-allow-input').value || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    if (!rawLines.length) { loginAllowMessage('請輸入電郵名單。', true); return; }
    const entries = [];
    const invalid = [];
    for (const line of rawLines) {
      const parsed = parseLoginAllowLine(line);
      if (!parsed || !isValidSchoolEmail(parsed.email)) { invalid.push(line); continue; }
      entries.push({ ...parsed, createdAt: Date.now() });
    }
    if (invalid.length) {
      loginAllowMessage('只接受 @fss.edu.hk 電郵；無效行：' + invalid.join(' | '), true);
      return;
    }
    const list = loadLoginAllowlist();
    let added = 0, updated = 0;
    for (const e of entries) {
      const i = list.findIndex(x => x.email === e.email);
      if (i >= 0) {
        list[i] = { ...list[i], class: e.class || list[i].class, zhName: e.zhName || list[i].zhName, enName: e.enName || list[i].enName };
        updated += 1;
      } else {
        list.push(e); added += 1;
      }
    }
    saveLoginAllowlist(list);
    $('login-allow-input').value = '';
    renderLoginAllowlistUI();
    loginAllowMessage(`已加入 ${added} 個、更新 ${updated} 個可登入電郵。`, false);
  }

  // ---------- live sheet / init ----------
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
      applyExplanationOverrides();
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
    rebuildDataMap();
    loadPersistentData();
    state.count = 10;
    state.scope = 'all';
    renderProfile();
    renderDashboard();
    populateBooks();
    populateChapters();
    populateMockChapters();
    bindEvents();
    initAuth();
    updateAvailable();
    showScreen('start');
    initLiveSheet();
  }

  if (new URLSearchParams(location.search).has('debug')) {
    window.MC_APP_DEBUG = {
      parseGvizTable, loadSheetData,
      getData: () => DATA,
      getState: () => state,
      switchProfile,
      profileSummary,
      parseGoogleCredential,
      handleGoogleCredential,
      renderQuestion,
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
