/* Courtside - UI. No accounts: everything lives in localStorage ('courtside.v1') on this device.
 * Scoring is in score.js (replay of points), statistics in stats.js, strings in i18n.js. */
(function () {
  'use strict';
  const S = window.CourtScore, T = window.CourtStats, I = window.CourtI18n;
  const KEY = 'courtside.v1';
  const $app = document.getElementById('app');
  const $toast = document.getElementById('toast');
  const PALETTE = ['#5aa9ff', '#ffb020', '#3ee6a8', '#f472b6', '#a78bfa', '#fb7185', '#22d3ee', '#facc15', '#4ade80', '#f97316'];

  // ---------- state ----------
  const defaults = () => ({
    v: 1, players: [], matches: [],
    settings: { lang: 'en', theme: 'auto', rules: Object.assign({}, S.DEFAULT_RULES), haptics: true, awake: true },
    ui: { rankDays: 0, rankMin: 0, histPlayer: '' },
  });
  let st = load();
  let draft = null;          // new-match form
  let sheet = null;          // open bottom sheet: { kind, id }
  let lastTap = null;        // team that scored last (score pop animation)
  let toastTimer = 0;
  let wakeLock = null;

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && Array.isArray(s.matches)) return merge(s);
    } catch (e) { /* private mode or bad data */ }
    return defaults();
  }
  function merge(s) {
    const d = defaults();
    const out = Object.assign(d, s);
    out.settings = Object.assign(d.settings, s.settings || {});
    out.settings.rules = S.rulesOf(out.settings.rules);
    out.ui = Object.assign(defaults().ui, s.ui || {});
    out.players = (s.players || []).filter(p => p && p.id && p.name);
    out.matches = (s.matches || []).filter(m => m && m.id && Array.isArray(m.teams) && Array.isArray(m.events));
    return out;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast('Storage is full or blocked'); }
  }

  const t = (k, v) => I.t(st.settings.lang, k, v);
  const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = s => `<bdi class="num">${esc(s)}</bdi>`;
  const pct = r => Math.round(r * 100) + '%';
  const signed = n => (n > 0 ? '+' : '') + n;

  // ---------- icons ----------
  const P = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const ICON = {
    home: P('M4 11 12 4l8 7v9h-5v-6H9v6H4z'),
    list: P('M5 6h14M5 12h14M5 18h9'),
    rank: P('M4 20V13h4v7M10 20V8h4v12M16 20v-5h4v5'),
    users: P('M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .7 3.2 2.4 3.5 5.2'),
    gear: P('M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 0 1-2 1.2L14.8 21h-4l-.3-2.4a7 7 0 0 1-2-1.2l-1.9.7-2-3.4 1.6-1.2a7 7 0 0 1 0-3L4.6 9.3l2-3.4 1.9.7a7 7 0 0 1 2-1.2L10.8 3h4l.3 2.4a7 7 0 0 1 2 1.2l1.9-.7 2 3.4-1.6 1.2a7 7 0 0 1 0 3Z'),
    plus: P('M12 5v14M5 12h14'),
    back: P('M15 5l-7 7 7 7'),
    dots: P('M12 6h.01M12 12h.01M12 18h.01'),
    undo: P('M9 7 4 12l5 5M4 12h10a6 6 0 0 1 0 12h-2'),
    trophy: P('M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 13v4M8 20h8M9.5 17h5'),
    play: P('M8 5l11 7-11 7z'),
    share: P('M12 3v12M7 8l5-5 5 5M5 13v7h14v-7'),
    trash: P('M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3'),
    swap: P('M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7'),
    flag: P('M5 21V4M5 4h11l-2 4 2 4H5'),
    book: P('M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5'),
    edit: P('M4 20h4L19 9l-4-4L4 16zM13 7l4 4'),
    eye: P('M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'),
    arrow: P('M9 5l7 7-7 7'),
    ball: '<svg viewBox="0 0 24 24" aria-hidden="true" class="ballic"><circle cx="12" cy="12" r="9"/><path d="M4.5 7.5c3.5 2 3.5 7 0 9M19.5 7.5c-3.5 2-3.5 7 0 9"/></svg>',
  };
  const LOGO = `<svg viewBox="0 0 48 48" class="logo" aria-hidden="true"><rect x="2" y="2" width="44" height="44" rx="13" fill="var(--primary)"/>
    <rect x="11" y="12" width="26" height="24" rx="3" fill="none" stroke="var(--primary-ink)" stroke-width="2.6"/>
    <path d="M24 12v24M11 24h26" stroke="var(--primary-ink)" stroke-width="2.2"/><circle cx="31.5" cy="18" r="3.6" fill="var(--primary-ink)"/></svg>`;

  // ---------- players ----------
  const playerById = id => st.players.find(p => p.id === id);
  const playerByName = name => st.players.find(p => p.name.trim().toLowerCase() === name.trim().toLowerCase());
  function colorFor(id) {
    let h = 0;
    for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return PALETTE[h % PALETTE.length];
  }
  function addPlayer(name) {
    const n = name.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!n) return null;
    const ex = playerByName(n);
    if (ex) return ex;
    const p = { id: uid(), name: n, color: colorFor(n + Date.now()), hidden: false, created: Date.now() };
    st.players.push(p);
    return p;
  }
  function avatar(id, name, size) {
    const p = playerById(id);
    const nm = (p && p.name) || name || '?';
    const col = (p && p.color) || colorFor(nm);
    return `<span class="av ${size || ''}" style="--c:${col}">${esc([...nm][0].toUpperCase())}</span>`;
  }

  // ---------- matches ----------
  const matchById = id => st.matches.find(m => m.id === id);
  const teamLetter = ti => (ti === 0 ? 'A' : 'B');
  function teamNames(m, ti) {
    const tm = m.teams[ti];
    return (tm.players || []).map((id, k) => {
      const p = id && playerById(id);
      return p ? p.name : (tm.names && tm.names[k]) || '';
    }).filter(Boolean);
  }
  function teamLabel(m, ti) {
    const tm = m.teams[ti];
    if (tm.name) return tm.name;
    const n = teamNames(m, ti);
    return n.length ? n.join(' & ') : t(ti === 0 ? 'team_a' : 'team_b');
  }
  const liveMatch = () => st.matches.find(m => m.status === 'live');
  const sorted = () => st.matches.slice().sort((a, b) => (b.ended || b.created) - (a.ended || a.created));

  function syncStatus(m) {
    const v = S.view(m.rules, m.events);
    if (v.finished) {
      if (m.status !== 'done') { m.status = 'done'; m.ended = m.events[m.events.length - 1].at; }
    } else if (m.status === 'done') {
      m.status = 'live'; m.ended = null;
    }
    return v;
  }

  function createMatch(teams, rules) {
    // only one live match at a time: an older one becomes "unfinished"
    for (const m of st.matches) if (m.status === 'live') m.status = 'stopped';
    const m = { id: uid(), created: Date.now(), ended: null, rules: S.rulesOf(rules), teams, events: [], status: 'live', swap: false };
    st.matches.push(m);
    st.settings.rules = S.rulesOf(Object.assign({}, rules, { firstServer: 'A' }));
    save();
    return m;
  }

  function rematch(m) {
    const rules = Object.assign({}, m.rules, { firstServer: S.other(m.rules.firstServer || 'A') });
    const teams = m.teams.map(tm => ({ name: tm.name || '', players: (tm.players || []).slice(), names: (tm.names || []).slice() }));
    const n = createMatch(teams, rules);
    go('live/' + n.id);
  }

  // ---------- formatting ----------
  function fmtDate(ms) {
    if (!ms) return '';
    const d = new Date(ms), now = new Date();
    const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(now) - day(d)) / T.DAY);
    const time = d.toLocaleTimeString(st.settings.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
    if (diff === 0) return `${t('today')} ${time}`;
    if (diff === 1) return `${t('yesterday')} ${time}`;
    return d.toLocaleDateString(st.settings.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' + time;
  }
  function fmtDur(ms) {
    const m = Math.round(ms / 60000);
    if (m < 60) return t('minutes', { n: m });
    return t('hours', { h: Math.floor(m / 60), m: m % 60 });
  }
  function rulesText(r) {
    const parts = [t(r.deuce), r.bestOf === 1 ? t('one_set') : t('best_of_n', { n: r.bestOf })];
    if (r.games !== 6) parts.push(t('games_n', { n: r.games }));
    if (r.finalSet === 'super' && r.bestOf > 1) parts.push(t('super_tb'));
    if (!r.tiebreak) parts.push(t('tiebreak_rule', { n: r.games }) + ': ' + t('off'));
    return parts.join(' · ');
  }
  function scoreText(m, v) {
    v = v || S.view(m.rules, m.events);
    const s = S.formatSets(v.sets, v);
    return s || '0-0';
  }

  // ---------- routing ----------
  const route = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  function go(path) {
    const h = '#/' + path;
    if (location.hash === h) render(); else location.hash = h;
  }
  window.addEventListener('hashchange', () => { sheet = null; lastTap = null; render(); window.scrollTo(0, 0); });

  // ---------- small UI pieces ----------
  function toast(msg) {
    $toast.textContent = msg;
    $toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove('show'), 2200);
  }
  function topbar(title, opts) {
    const o = opts || {};
    return `<header class="bar">
      ${o.back ? `<button class="icon-btn flip" data-act="back" aria-label="${t('back')}">${ICON.back}</button>` : ''}
      <h1>${esc(title)}</h1>
      ${o.right || ''}
    </header>`;
  }
  function nav(active) {
    const item = (r, icon, label) => `<a href="#/${r}" class="${active === r ? 'on' : ''}">${icon}<span>${label}</span></a>`;
    return `<nav class="nav">
      <div class="nav-items">
        ${item('', ICON.home, t('nav_home'))}${item('matches', ICON.list, t('nav_matches'))}
        ${item('ranking', ICON.rank, t('nav_ranking'))}${item('players', ICON.users, t('nav_players'))}
      </div>
      <a class="fab" href="#/new" aria-label="${t('new_match')}">${ICON.plus}</a>
    </nav>`;
  }
  const seg = (name, value, items) => `<div class="seg" role="group">${items.map(([v, label]) =>
    `<button type="button" data-act="seg" data-name="${name}" data-value="${v}" class="${String(value) === String(v) ? 'on' : ''}">${label}</button>`).join('')}</div>`;
  function empty(title, sub, extra) {
    return `<div class="empty">${ICON.ball}<h3>${esc(title)}</h3><p>${esc(sub)}</p>${extra || ''}</div>`;
  }
  function matchRow(m) {
    const v = S.view(m.rules, m.events);
    const win = v.winner;
    const nameA = `<span class="${win === 'A' ? 'w' : ''}">${esc(teamLabel(m, 0))}</span>`;
    const nameB = `<span class="${win === 'B' ? 'w' : ''}">${esc(teamLabel(m, 1))}</span>`;
    const badge = m.status === 'live' ? `<span class="tag live">${t('live_badge')}</span>`
      : m.status === 'stopped' ? `<span class="tag">${t('stopped_badge')}</span>` : '';
    return `<a class="mrow" href="#/match/${m.id}">
      <div class="mrow-main"><div class="mrow-teams">${nameA} <em>${t('vs')}</em> ${nameB}</div>
      <div class="mrow-date">${badge}${esc(fmtDate(m.ended || m.created))}</div></div>
      <span class="pill">${num(scoreText(m, v))}</span></a>`;
  }

  // ---------- pages ----------
  function pageHome() {
    const live = liveMatch();
    const recent = sorted().filter(m => m.status !== 'live').slice(0, 3);
    let liveCard = '';
    if (live) {
      const v = S.view(live.rules, live.events);
      liveCard = `<a class="card livecard" href="#/live/${live.id}">
        <div><span class="tag live">${t('live_badge')}</span><h3>${esc(teamLabel(live, 0))} <em>${t('vs')}</em> ${esc(teamLabel(live, 1))}</h3>
        <p>${num(scoreText(live, v))} · ${num(v.labels.join('-'))}</p></div>
        <span class="btn small primary">${t('resume')}</span></a>`;
    }
    return `<div class="page">
      <header class="bar home"><div class="brand">${LOGO}<div><h1>${t('app_name')}</h1></div></div>
        <a class="icon-btn" href="#/settings" aria-label="${t('settings')}">${ICON.gear}</a></header>
      ${liveCard}
      <a class="hero" href="#/new"><div><h2>${t('new_match')}</h2><p>${t('tagline')}</p></div><span class="hero-go">${ICON.play}</span></a>
      <h4 class="label">${t('recent')}</h4>
      ${recent.length ? recent.map(matchRow).join('') + `<a class="link-center" href="#/matches">${t('see_all')}</a>`
        : empty(t('no_matches'), t('no_matches_sub'))}
      <a class="card linkcard" href="../index.html">${ICON.users}<div><b>${t('americano_title')}</b><p>${t('americano_sub')}</p></div><span class="flip">${ICON.arrow}</span></a>
    </div>${nav('')}`;
  }

  function newDraft(fromRules) {
    return { teams: [{ name: '', p: ['', ''] }, { name: '', p: ['', ''] }], rules: S.rulesOf(fromRules || st.settings.rules) };
  }
  function rulesForm(r, prefix) {
    const n = prefix || 'rule';
    return `
      <div class="field"><label>${t('deuce_rule')}</label>
        ${seg(n + ':deuce', r.deuce, [['golden', t('golden')], ['star', t('star')], ['advantage', t('advantage')]])}
        <p class="hint">${t(r.deuce + '_d')}</p></div>
      <div class="field"><label>${t('match_len')}</label>
        ${seg(n + ':bestOf', r.bestOf, [[1, t('one_set')], [3, t('best_of_n', { n: 3 })], [5, t('best_of_n', { n: 5 })]])}</div>
      <div class="field"><label>${t('games_set')}</label>
        ${seg(n + ':games', r.games, [[6, t('games_n', { n: 6 })], [4, t('games_n', { n: 4 })]])}</div>
      ${r.bestOf > 1 ? `<div class="field"><label>${t('deciding')}</label>
        ${seg(n + ':finalSet', r.finalSet, [['set', t('full_set')], ['super', t('super_tb')]])}</div>` : ''}
      <div class="field"><label>${t('tiebreak_rule', { n: r.games })}</label>
        ${seg(n + ':tiebreak', r.tiebreak ? 1 : 0, [[1, t('on')], [0, t('off')]])}</div>`;
  }
  function pageNew() {
    if (!draft) draft = newDraft();
    const used = new Set(draft.teams.flatMap(tm => tm.p.map(x => x.trim().toLowerCase())).filter(Boolean));
    const recentIds = [];
    for (const m of sorted()) for (const tm of m.teams) for (const id of tm.players || []) if (id && !recentIds.includes(id)) recentIds.push(id);
    const roster = recentIds.map(playerById).filter(Boolean).concat(st.players.filter(p => !recentIds.includes(p.id)).sort((a, b) => a.name.localeCompare(b.name)));
    const chips = roster.length ? `<div class="field"><label>${t('quick_pick')}</label><div class="chips">${roster.map(p =>
      `<button type="button" class="chip ${used.has(p.name.toLowerCase()) ? 'on' : ''}" data-act="pick" data-name="${esc(p.name)}">${avatar(p.id, p.name, 'xs')}${esc(p.name)}</button>`).join('')}</div></div>` : '';
    const teamBox = ti => {
      const tm = draft.teams[ti], L = teamLetter(ti);
      return `<div class="card teambox t${L}"><div class="teambox-head"><span class="badge">${L}</span>
        <input class="inp" data-draft="name:${ti}" value="${esc(tm.name)}" placeholder="${esc(t('team_name'))}" maxlength="40"></div>
        ${[0, 1].map(k => `<input class="inp" list="roster" data-draft="p:${ti}:${k}" value="${esc(tm.p[k])}" placeholder="${esc(t('player_n', { n: k + 1 }))}" maxlength="40" autocomplete="off">`).join('')}
      </div>`;
    };
    const r = draft.rules;
    return `<div class="page">
      ${topbar(t('new_match'), { back: true })}
      <datalist id="roster">${st.players.map(p => `<option value="${esc(p.name)}">`).join('')}</datalist>
      <div class="teams2">${teamBox(0)}${teamBox(1)}</div>
      ${chips}
      <h4 class="label">${t('rules')}</h4>
      <div class="card">${rulesForm(r, 'draft')}
        <div class="field"><label>${t('first_serve')}</label>
          <div class="row">${seg('draft:firstServer', r.firstServer, [['A', t('team_a')], ['B', t('team_b')]])}
          <button type="button" class="btn small" data-act="toss">${t('toss')}</button></div></div>
      </div>
      <button class="btn primary big" data-act="start">${ICON.play}${t('start')}</button>
    </div>`;
  }

  function startFromDraft() {
    const seen = new Set();
    for (const tm of draft.teams) for (const n of tm.p) {
      const k = n.trim().toLowerCase();
      if (!k) continue;
      if (seen.has(k)) { toast(t('same_player', { n: n.trim() })); return; }
      seen.add(k);
    }
    const teams = draft.teams.map(tm => {
      const ps = tm.p.map(n => n.trim()).filter(Boolean).map(addPlayer);
      return { name: tm.name.trim().slice(0, 40), players: ps.map(p => p.id), names: ps.map(p => p.name) };
    });
    const m = createMatch(teams, draft.rules);
    draft = null;
    go('live/' + m.id);
  }

  function pageLive(m) {
    const v = syncStatus(m);
    if (v.finished) return pageWinner(m, v);
    const order = m.swap ? [1, 0] : [0, 1];
    const card = ti => {
      const L = teamLetter(ti), srv = v.serving === L;
      const names = teamNames(m, ti);
      const who = srv && names.length ? (names[v.serverSlot] || names[0]) : '';
      const label = v.labels[ti];
      return `<button class="tcard t${L} ${srv ? 'srv' : ''}" data-act="point" data-team="${L}" aria-label="${esc(t('point_for', { t: teamLabel(m, ti) }))}">
        <div class="tc-head"><span class="badge">${L}</span><span class="tname">${esc(teamLabel(m, ti))}</span></div>
        <div class="tc-serve">${srv ? `<span class="serve">${ICON.ball}<span>${t('serving')}${esc(who ? ' · ' + who : '')} · ${t('side_' + v.side)}</span></span>` : ''}</div>
        <div class="tc-body"><div class="pts ${lastTap === L ? 'pop' : ''} ${label.length > 2 ? 'long' : ''}">${esc(label)}</div>
          <div class="tc-side"><div><small>${t('games')}</small><b>${v.games[ti]}</b></div><div><small>${t('sets')}</small><b>${v.setsWon[ti]}</b></div></div></div>
      </button>`;
    };
    let banner = '';
    const tl = x => esc(teamLabel(m, x === 'A' ? 0 : 1));
    if (v.matchPoint && v.matchPoint !== 'both') banner = t('match_point', { t: tl(v.matchPoint) });
    else if (v.setPoint && v.setPoint !== 'both') banner = t('set_point', { t: tl(v.setPoint) });
    else if (v.deciding === 'golden') banner = t('golden_banner');
    else if (v.deciding === 'star') banner = t('star_banner');
    else if (v.deuce) banner = v.deuce > 1 ? t('deuce_n', { n: v.deuce }) : t('deuce');
    if (v.matchPoint === 'both' || v.setPoint === 'both') banner = (v.deciding ? t(v.deciding + '_banner') + ' · ' : '') + t(v.matchPoint ? 'match_point' : 'set_point', { t: '' }).replace(/ · $/, '');
    const chips = v.sets.map((s, i) => `<span class="setchip">${num(S.formatSets([s]))}</span>`).join('');
    const mode = v.superTiebreak ? t('super_tiebreak') : v.tiebreak ? t('tiebreak') : '';
    return `<div class="live ${m.swap ? 'swapped' : ''}">
      <header class="livebar">
        <button class="icon-btn" data-act="home" aria-label="${t('nav_home')}">${ICON.home}</button>
        <div class="livebar-mid">${chips}${mode ? `<span class="tag hot">${mode}</span>` : ''}${!chips && !mode ? `<span class="muted small">${esc(rulesText(m.rules))}</span>` : ''}</div>
        <button class="icon-btn" data-act="sheet" data-kind="live" aria-label="${t('menu')}">${ICON.dots}</button>
      </header>
      <div class="banner ${banner ? 'show' : ''}" aria-live="polite">${banner}</div>
      <div class="cards">${order.map(card).join('')}</div>
      <div class="actions">
        <button class="btn tA" data-act="point" data-team="A">${num(t('point_for', { t: 'A' }))}</button>
        <button class="btn undo" data-act="undo" ${m.events.length ? '' : 'disabled'}>${ICON.undo}${t('undo')}</button>
        <button class="btn tB" data-act="point" data-team="B">${num(t('point_for', { t: 'B' }))}</button>
      </div>
      ${sheet && sheet.kind === 'live' ? liveSheet(m) : ''}
    </div>`;
  }
  function liveSheet(m) {
    return sheetWrap(`
      <button class="sheet-item" data-act="swap">${ICON.swap}${t('swap_sides')}</button>
      <a class="sheet-item" href="#/rules">${ICON.book}${t('rules_help')}</a>
      <button class="sheet-item" data-act="stop">${ICON.flag}${t('end_match')}</button>
      <button class="sheet-item danger" data-act="delete-match" data-id="${m.id}">${ICON.trash}${t('delete_match')}</button>
      <p class="sheet-note">${esc(rulesText(m.rules))}</p>`);
  }
  const sheetWrap = inner => `<div class="sheet-bg" data-act="close-sheet"></div><div class="sheet" role="dialog">${inner}
    <button class="btn" data-act="close-sheet">${t('close')}</button></div>`;

  function pageWinner(m, v) {
    const wi = v.winner === 'A' ? 0 : 1;
    const dur = T.summary(m).duration;
    return `<div class="page winner">
      <div class="trophy t${v.winner}">${ICON.trophy}</div>
      <span class="tag t${v.winner}">${esc(t(wi === 0 ? 'team_a' : 'team_b'))}</span>
      <h1 class="win-title t${v.winner}">${esc(t('wins', { t: teamLabel(m, wi) }))}</h1>
      <div class="card final">
        <small class="label">${t('final_score')}</small>
        <div class="final-score">${num(S.formatSets(v.sets))}</div>
        <div class="setchips">${v.sets.map((s, i) => `<div class="setbox"><small>${t('set_n', { n: i + 1 })}</small><b>${num(S.formatSets([s]))}</b></div>`).join('')}</div>
        <p class="muted small">${esc(teamLabel(m, 0))} ${t('vs')} ${esc(teamLabel(m, 1))} · ${t('duration')} ${esc(fmtDur(dur))}</p>
      </div>
      <button class="btn primary big" data-act="home">${t('save_exit')}</button>
      <button class="btn big" data-act="rematch" data-id="${m.id}">${t('rematch')}</button>
      <div class="row2"><button class="btn" data-act="undo">${ICON.undo}${t('undo_last')}</button>
      <button class="btn" data-act="share" data-id="${m.id}">${ICON.share}${t('share')}</button></div>
    </div>`;
  }

  function pageMatches() {
    const f = st.ui.histPlayer;
    const used = new Set(st.matches.flatMap(m => m.teams.flatMap(tm => tm.players || [])));
    const people = st.players.filter(p => used.has(p.id)).sort((a, b) => a.name.localeCompare(b.name));
    const list = sorted().filter(m => !f || m.teams.some(tm => (tm.players || []).includes(f)));
    const filter = people.length ? `<div class="chips scroll">
      <button class="chip ${!f ? 'on' : ''}" data-act="hist" data-id="">${t('everyone')}</button>
      ${people.map(p => `<button class="chip ${f === p.id ? 'on' : ''}" data-act="hist" data-id="${p.id}">${avatar(p.id, p.name, 'xs')}${esc(p.name)}</button>`).join('')}</div>` : '';
    return `<div class="page">${topbar(t('nav_matches'))}${filter}
      ${list.length ? list.map(matchRow).join('') : empty(t('no_matches'), t('no_matches_sub'))}</div>${nav('matches')}`;
  }

  function momentum(m) {
    const ev = m.events;
    if (ev.length < 2) return '';
    const W = 320, H = 90;
    let d = 0, max = 1;
    const ys = [0];
    for (const e of ev) { d += e.t === 'A' ? 1 : -1; ys.push(d); max = Math.max(max, Math.abs(d)); }
    const x = i => (i / ev.length) * W, y = val => H / 2 - (val / max) * (H / 2 - 6);
    const pts = ys.map((val, i) => `${x(i).toFixed(1)},${y(val).toFixed(1)}`).join(' ');
    // set boundaries
    const marks = [];
    const s = S.initial(m.rules);
    ev.forEach((e, i) => { const n = s.sets.length; S.apply(s, e.t); if (s.sets.length > n && i < ev.length - 1) marks.push(i + 1); });
    return `<svg class="momentum" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${t('momentum')}">
      <defs><clipPath id="ca"><rect x="0" y="0" width="${W}" height="${H / 2}"/></clipPath><clipPath id="cb"><rect x="0" y="${H / 2}" width="${W}" height="${H / 2}"/></clipPath></defs>
      ${marks.map(i => `<line x1="${x(i)}" x2="${x(i)}" y1="0" y2="${H}" class="mk"/>`).join('')}
      <line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" class="axis"/>
      <polygon points="0,${H / 2} ${pts} ${W},${H / 2}" class="fa" clip-path="url(#ca)"/>
      <polygon points="0,${H / 2} ${pts} ${W},${H / 2}" class="fb" clip-path="url(#cb)"/>
      <polyline points="${pts}" class="ln"/></svg>`;
  }

  function pageMatch(m) {
    const v = syncStatus(m);
    const sm = T.summary(m);
    const log = S.gameLog(m.rules, m.events);
    const bySet = {};
    for (const g of log) (bySet[g.set] = bySet[g.set] || []).push(g);
    const team = ti => {
      const L = teamLetter(ti);
      const names = teamNames(m, ti);
      return `<div class="mteam t${L} ${v.winner === L ? 'won' : ''}"><span class="badge">${L}</span>
        <div><b>${esc(teamLabel(m, ti))}</b>${m.teams[ti].name && names.length ? `<small>${esc(names.join(' & '))}</small>` : ''}</div>
        ${v.winner === L ? `<span class="crown">${ICON.trophy}</span>` : ''}<span class="mteam-sets">${v.setsWon[ti]}</span></div>`;
    };
    const timeline = Object.keys(bySet).map(k => {
      const games = bySet[k];
      const last = games[games.length - 1];
      return `<div class="tl-set"><small>${t('set_n', { n: k })} · ${num(last.tbScore && last.super ? `[${last.tbScore.join('-')}]` : last.games.join('-'))}</small>
        <div class="tl-games">${games.map(g => `<span class="g t${g.winner} ${g.tb ? 'tb' : ''}" title="${esc(t('points_n', { n: g.points }))}">${num(g.super ? '' + (g.tbScore || []).join('-') : g.games.join('-'))}</span>`).join('')}</div></div>`;
    }).join('');
    const status = m.status === 'live' ? `<span class="tag live">${t('live_badge')}</span>` : m.status === 'stopped' ? `<span class="tag">${t('stopped_badge')}</span>` : '';
    return `<div class="page">
      ${topbar(t('nav_matches'), { back: true, right: `<button class="icon-btn" data-act="share" data-id="${m.id}" aria-label="${t('share')}">${ICON.share}</button>` })}
      <div class="card">
        <div class="mdate">${status}${esc(fmtDate(m.created))}</div>
        ${team(0)}${team(1)}
        <div class="final-score sm">${num(scoreText(m, v))}</div>
        <p class="muted small center">${esc(rulesText(m.rules))}${sm.duration ? ' · ' + esc(fmtDur(sm.duration)) : ''}</p>
      </div>
      ${m.status !== 'done' ? `<button class="btn primary big" data-act="continue" data-id="${m.id}">${ICON.play}${t('continue_match')}</button>` : ''}
      ${m.events.length > 1 ? `<h4 class="label">${t('momentum')}</h4><div class="card">${momentum(m)}
        <div class="legend"><span class="tA">${esc(teamLabel(m, 0))}</span><span class="tB">${esc(teamLabel(m, 1))}</span></div></div>` : ''}
      ${log.length ? `<h4 class="label">${t('timeline')}</h4><div class="card">${timeline}</div>` : ''}
      <div class="row2">
        <button class="btn" data-act="rematch" data-id="${m.id}">${t('rematch')}</button>
        <button class="btn danger" data-act="delete-match" data-id="${m.id}">${ICON.trash}${t('delete_match')}</button>
      </div>
    </div>`;
  }

  function pageRanking() {
    const days = st.ui.rankDays, min = st.ui.rankMin;
    const hidden = st.players.filter(p => p.hidden).map(p => p.id);
    const rows = T.ranking(st.matches, { days, minMatches: min, hidden });
    const name = id => (playerById(id) || {}).name || '?';
    const podium = rows.length ? `<div class="podium">${[1, 0, 2].map(i => rows[i] ? `
      <a class="pod p${i + 1}" href="#/player/${rows[i].id}">${avatar(rows[i].id, name(rows[i].id), i === 0 ? 'lg' : 'md')}
        <b class="pod-name">${esc(name(rows[i].id))}</b>
        <div class="pod-box"><span class="pod-rank">${rows[i].rank}</span><strong>${pct(rows[i].rate)}</strong>
        <small>${num(t('wl', { w: rows[i].wins, l: rows[i].losses }))}</small></div></a>` : '<div class="pod empty-pod"></div>').join('')}</div>` : '';
    const list = rows.map(r => `<a class="rrow" href="#/player/${r.id}"><span class="rnum">${r.rank}</span>${avatar(r.id, name(r.id))}
      <div class="rrow-main"><b>${esc(name(r.id))}</b><small>${num(t('wl', { w: r.wins, l: r.losses }))} · ${num(t('sets_diff', { d: signed(r.setDiff) }))}</small></div>
      <strong>${pct(r.rate)}</strong></a>`).join('');
    return `<div class="page">${topbar(t('ranking_title'))}
      ${seg('ui:rankDays', days, [[0, t('all_time')], [30, t('d30')], [7, t('d7')]])}
      <div class="chips">${[[0, t('min_any')], [3, t('min_n', { n: 3 })], [5, t('min_n', { n: 5 })]].map(([v2, l]) =>
        `<button class="chip ${min === v2 ? 'on' : ''}" data-act="seg" data-name="ui:rankMin" data-value="${v2}">${l}</button>`).join('')}</div>
      ${rows.length ? podium + list + `<p class="muted small center">${t('rank_note')}</p>` : empty(t('rank_empty'), t('rank_empty_sub'))}
    </div>${nav('ranking')}`;
  }

  function pagePlayers() {
    const rk = new Map(T.ranking(st.matches, {}).map(r => [r.id, r]));
    const list = st.players.slice().sort((a, b) => a.name.localeCompare(b.name));
    return `<div class="page">${topbar(t('players_title'))}
      <form class="addrow" data-form="add-player"><input class="inp" name="name" placeholder="${esc(t('add_player'))}" maxlength="40" autocomplete="off">
        <button class="btn primary" type="submit">${ICON.plus}${t('add')}</button></form>
      ${list.length ? list.map(p => {
        const r = rk.get(p.id);
        return `<a class="rrow" href="#/player/${p.id}">${avatar(p.id, p.name)}<div class="rrow-main"><b>${esc(p.name)}</b>
          <small>${r ? num(t('wl', { w: r.wins, l: r.losses })) : '—'}${p.hidden ? ' · ' + t('hidden') : ''}</small></div>
          ${r ? `<strong>${pct(r.rate)}</strong>` : ''}<span class="flip muted">${ICON.arrow}</span></a>`;
      }).join('') : empty(t('no_players'), t('no_players_sub'))}
    </div>${nav('players')}`;
  }

  function pagePlayer(p) {
    const x = T.player(st.matches, p.id);
    const tt = x.total;
    const name = id => (playerById(id) || {}).name || '?';
    const rel = (rows, label) => rows.length ? `<h4 class="label">${label}</h4><div class="card list">${rows.map(r =>
      `<a class="relrow" href="#/player/${r.id}">${avatar(r.id, name(r.id), 'sm')}<span>${esc(name(r.id))}</span>
        <small>${num(t('wl', { w: r.wins, l: r.played - r.wins }))}</small><b>${pct(r.rate)}</b></a>`).join('')}</div>` : '';
    const best = x.partners.filter(r => r.played >= 2).sort((a, b) => b.rate - a.rate || b.played - a.played)[0];
    return `<div class="page">
      ${topbar(p.name, { back: true, right: `<button class="icon-btn" data-act="sheet" data-kind="player" data-id="${p.id}" aria-label="${t('menu')}">${ICON.dots}</button>` })}
      <div class="phead">${avatar(p.id, p.name, 'xl')}<div><h2>${esc(p.name)}</h2>
        ${p.hidden ? `<span class="tag">${t('hidden')}</span>` : ''}
        ${x.streak && x.streak.n > 1 ? `<span class="tag ${x.streak.kind === 'W' ? 'good' : ''}">${t(x.streak.kind === 'W' ? 'streak_w' : 'streak_l', { n: x.streak.n })}</span>` : ''}</div></div>
      <div class="tiles">
        <div class="tile"><small>${t('played')}</small><b>${tt.played}</b></div>
        <div class="tile"><small>${t('win_rate')}</small><b>${tt.played ? pct(tt.rate) : '—'}</b></div>
        <div class="tile"><small>${t('record')}</small><b>${num(tt.wins + '-' + tt.losses)}</b></div>
        <div class="tile"><small>${t('set_diff')}</small><b>${num(signed(tt.setDiff))}</b></div>
        <div class="tile"><small>${t('game_diff')}</small><b>${num(signed(tt.gameDiff))}</b></div>
        ${best ? `<div class="tile"><small>${t('best_partner')}</small><b class="tname-sm">${esc(name(best.id))}</b></div>` : ''}
      </div>
      ${x.form.length ? `<h4 class="label">${t('form')}</h4><div class="form">${x.form.map(f => `<span class="f${f}">${f === 'W' ? (st.settings.lang === 'ar' ? 'ف' : 'W') : (st.settings.lang === 'ar' ? 'خ' : 'L')}</span>`).join('')}</div>` : ''}
      ${rel(x.partners, t('partners'))}
      ${rel(x.opponents, t('opponents'))}
      ${x.matches.length ? `<h4 class="label">${t('matches')}</h4>${x.matches.slice(0, 20).map(matchRow).join('')}` : empty(t('no_matches'), t('no_matches_sub'))}
      ${sheet && sheet.kind === 'player' ? sheetWrap(`
        <button class="sheet-item" data-act="rename" data-id="${p.id}">${ICON.edit}${t('rename')}</button>
        <button class="sheet-item" data-act="hide" data-id="${p.id}">${ICON.eye}${t('hide_rank')}: ${p.hidden ? t('on') : t('off')}</button>
        <button class="sheet-item danger" data-act="delete-player" data-id="${p.id}">${ICON.trash}${t('delete_player')}</button>`) : ''}
    </div>`;
  }

  function pageSettings() {
    const s = st.settings;
    return `<div class="page">${topbar(t('settings'), { back: true })}
      <div class="card">
        <div class="field"><label>${t('language')}</label>${seg('set:lang', s.lang, [['en', 'English'], ['ar', 'العربية']])}</div>
        <div class="field"><label>${t('theme')}</label>${seg('set:theme', s.theme, [['auto', t('auto')], ['dark', t('dark')], ['light', t('light')]])}</div>
        <label class="toggle"><input type="checkbox" data-set="haptics" ${s.haptics ? 'checked' : ''}><span>${t('haptics')}</span></label>
        <label class="toggle"><input type="checkbox" data-set="awake" ${s.awake ? 'checked' : ''}><span>${t('awake')}</span></label>
      </div>
      <h4 class="label">${t('default_rules')}</h4>
      <div class="card">${rulesForm(s.rules, 'defrule')}<p class="hint">${t('default_rules_note')}</p></div>
      <a class="card linkcard" href="#/rules">${ICON.book}<div><b>${t('rules_help')}</b></div><span class="flip">${ICON.arrow}</span></a>
      <h4 class="label">${t('data')}</h4>
      <div class="card"><p class="hint">${t('data_note')}</p>
        <div class="row2"><button class="btn" data-act="export">${t('export')}</button>
        <label class="btn">${t('import')}<input type="file" accept="application/json,.json" data-act="import" hidden></label></div>
        <button class="btn danger" data-act="erase">${ICON.trash}${t('erase')}</button></div>
    </div>`;
  }

  function pageRules() {
    const sec = k => `<h3>${t('r_' + k + '_h')}</h3><p>${t('r_' + k)}</p>`;
    return `<div class="page">${topbar(t('rules_title'), { back: true })}
      <div class="card prose">${['points', 'deuce', 'set', 'tb', 'serve', 'super'].map(sec).join('')}</div></div>`;
  }

  // ---------- render ----------
  function applyTheme() {
    const s = st.settings.theme;
    const dark = s === 'dark' || (s === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = dark ? '#0b1411' : '#f2f5f3';
  }
  function applyLang() {
    const ar = st.settings.lang === 'ar';
    document.documentElement.lang = ar ? 'ar' : 'en';
    document.documentElement.dir = ar ? 'rtl' : 'ltr';
    document.title = t('app_name');
  }

  function render() {
    applyTheme(); applyLang();
    const [r, id] = route();
    let html;
    let live = false;
    if (r === 'new') html = pageNew();
    else if (r === 'live' && matchById(id)) { html = pageLive(matchById(id)); live = !S.view(matchById(id).rules, matchById(id).events).finished; }
    else if (r === 'match' && matchById(id)) html = pageMatch(matchById(id));
    else if (r === 'matches') html = pageMatches();
    else if (r === 'ranking') html = pageRanking();
    else if (r === 'players') html = pagePlayers();
    else if (r === 'player' && playerById(id)) html = pagePlayer(playerById(id));
    else if (r === 'settings') html = pageSettings();
    else if (r === 'rules') html = pageRules();
    else html = pageHome();
    if (r !== 'new') draft = null;
    document.body.classList.toggle('is-live', live);
    $app.innerHTML = html;
    keepAwake(live && st.settings.awake);
  }

  async function keepAwake(on) {
    try {
      if (on && !wakeLock && navigator.wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      } else if (!on && wakeLock) {
        const w = wakeLock; wakeLock = null; await w.release();
      }
    } catch (e) { wakeLock = null; }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') render(); });
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  // ---------- actions ----------
  function currentMatch() {
    const [r, id] = route();
    return (r === 'live' || r === 'match') ? matchById(id) : null;
  }
  function score(team) {
    const m = currentMatch();
    if (!m) return;
    const before = S.view(m.rules, m.events);
    if (before.finished) return;
    m.events.push({ t: team, at: Date.now() });
    if (m.status !== 'live') { for (const o of st.matches) if (o.status === 'live' && o !== m) o.status = 'stopped'; m.status = 'live'; }
    const v = syncStatus(m);
    save();
    if (st.settings.haptics && navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(v.finished ? [40, 60, 120] : 25);
    lastTap = team;
    render();
    lastTap = null;
    if (v.changeEnds && !v.finished) toast(t('change_ends'));
  }
  function undoPoint() {
    const m = currentMatch();
    if (!m || !m.events.length) return;
    m.events.pop();
    if (m.status === 'done') m.status = 'live';
    syncStatus(m);
    save();
    lastTap = null;
    if (route()[0] !== 'live') go('live/' + m.id); else render();
    toast(t('point_undone'));
  }
  async function shareMatch(m) {
    const v = S.view(m.rules, m.events);
    let text = `${teamLabel(m, 0)} ${t('vs')} ${teamLabel(m, 1)}: ${scoreText(m, v)}`;
    if (v.winner) text += ` (${t('wins', { t: teamLabel(m, v.winner === 'A' ? 0 : 1) })})`;
    try {
      if (navigator.share) { await navigator.share({ text }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); toast(t('copied')); } catch (e) { prompt('', text); }
  }
  function setRule(obj, key, value) {
    if (key === 'bestOf' || key === 'games') obj[key] = Number(value);
    else if (key === 'tiebreak') obj[key] = value === '1';
    else obj[key] = value;
  }

  $app.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el || el.tagName === 'INPUT') return;
    const act = el.dataset.act;
    const id = el.dataset.id;
    switch (act) {
      case 'point': score(el.dataset.team); break;
      case 'undo': undoPoint(); break;
      case 'back': if (history.length > 1) history.back(); else go(''); break;
      case 'home': go(''); break;
      case 'sheet': sheet = { kind: el.dataset.kind, id }; render(); break;
      case 'close-sheet': sheet = null; render(); break;
      case 'swap': { const m = currentMatch(); if (m) { m.swap = !m.swap; save(); } sheet = null; render(); break; }
      case 'stop': {
        const m = currentMatch();
        if (m && confirm(t('end_confirm'))) { m.status = 'stopped'; save(); sheet = null; go('match/' + m.id); }
        break;
      }
      case 'delete-match': {
        const m = matchById(id);
        if (m && confirm(t('delete_confirm'))) { st.matches = st.matches.filter(x => x !== m); save(); sheet = null; go('matches'); }
        break;
      }
      case 'continue': {
        const m = matchById(id);
        if (m) { for (const o of st.matches) if (o.status === 'live' && o !== m) o.status = 'stopped'; m.status = 'live'; save(); go('live/' + m.id); }
        break;
      }
      case 'rematch': { const m = matchById(id); if (m) rematch(m); break; }
      case 'share': { const m = matchById(id); if (m) shareMatch(m); break; }
      case 'seg': {
        const [scope, key] = el.dataset.name.split(':');
        const value = el.dataset.value;
        if (scope === 'draft') setRule(draft.rules, key, value);
        else if (scope === 'defrule') { setRule(st.settings.rules, key, value); save(); }
        else if (scope === 'ui') { st.ui[key] = Number(value); save(); }
        else if (scope === 'set') { st.settings[key] = value; save(); }
        render();
        break;
      }
      case 'toss': {
        const w = Math.random() < 0.5 ? 'A' : 'B';
        draft.rules.firstServer = w;
        render();
        toast(t('toss_result', { t: t(w === 'A' ? 'team_a' : 'team_b') }));
        break;
      }
      case 'pick': {
        const name = el.dataset.name, low = name.toLowerCase();
        let removed = false;
        for (const tm of draft.teams) tm.p = tm.p.map(x => { if (x.trim().toLowerCase() === low) { removed = true; return ''; } return x; });
        if (!removed) {
          const slot = [[0, 0], [0, 1], [1, 0], [1, 1]].find(([a, b]) => !draft.teams[a].p[b].trim());
          if (slot) draft.teams[slot[0]].p[slot[1]] = name;
        }
        render();
        break;
      }
      case 'start': startFromDraft(); break;
      case 'hist': st.ui.histPlayer = id || ''; save(); render(); break;
      case 'rename': {
        const p = playerById(id);
        const n = p && prompt(t('rename_prompt'), p.name);
        if (n && n.trim()) {
          const ex = playerByName(n);
          if (ex && ex !== p) toast(t('player_exists', { n: ex.name }));
          else { p.name = n.trim().slice(0, 40); save(); }
        }
        sheet = null; render();
        break;
      }
      case 'hide': { const p = playerById(id); if (p) { p.hidden = !p.hidden; save(); } sheet = null; render(); break; }
      case 'delete-player': {
        const p = playerById(id);
        if (p && confirm(t('delete_player_confirm', { n: p.name }))) {
          st.players = st.players.filter(x => x !== p);
          save(); sheet = null; go('players');
        }
        break;
      }
      case 'export': {
        const blob = new Blob([JSON.stringify({ app: 'courtside', exported: new Date().toISOString(), data: st }, null, 1)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `courtside-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        break;
      }
      case 'erase':
        if (confirm(t('erase_confirm'))) { const lang = st.settings.lang; st = defaults(); st.settings.lang = lang; save(); go(''); }
        break;
    }
  });

  $app.addEventListener('input', e => {
    const el = e.target;
    if (el.dataset.draft && draft) {
      const [kind, ti, k] = el.dataset.draft.split(':');
      if (kind === 'name') draft.teams[+ti].name = el.value;
      else draft.teams[+ti].p[+k] = el.value;
    }
  });
  $app.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.set) { st.settings[el.dataset.set] = el.checked; save(); }
    if (el.dataset.draft && draft) {
      // a typed name matching a player: highlight its chip
      const chips = $app.querySelectorAll('[data-act=pick]');
      const used = new Set(draft.teams.flatMap(tm => tm.p.map(x => x.trim().toLowerCase())));
      chips.forEach(c => c.classList.toggle('on', used.has(c.dataset.name.toLowerCase())));
    }
    if (el.dataset.act === 'import' && el.files && el.files[0]) {
      const r = new FileReader();
      r.onload = () => {
        try {
          const j = JSON.parse(r.result);
          if (!j || j.app !== 'courtside' || !j.data || !Array.isArray(j.data.matches)) throw new Error('bad');
          st = merge(j.data); save(); toast(t('imported')); go('');
        } catch (err) { toast(t('bad_backup')); }
      };
      r.readAsText(el.files[0]);
    }
  });
  $app.addEventListener('submit', e => {
    const f = e.target;
    if (f.dataset.form === 'add-player') {
      e.preventDefault();
      const name = f.elements.name.value.trim();
      if (!name) return;
      const ex = playerByName(name);
      if (ex) { toast(t('player_exists', { n: ex.name })); return; }
      addPlayer(name); save(); render();
      const inp = $app.querySelector('[data-form=add-player] input');
      if (inp) inp.focus();
    }
  });

  // keyboard: A / B / Backspace on the live screen (handy with a Bluetooth clicker or a laptop)
  document.addEventListener('keydown', e => {
    if (!document.body.classList.contains('is-live') || e.target.closest('input,textarea')) return;
    const k = e.key.toLowerCase();
    if (k === 'a' || k === 'arrowup') { e.preventDefault(); score('A'); }
    else if (k === 'b' || k === 'arrowdown') { e.preventDefault(); score('B'); }
    else if (k === 'backspace' || (k === 'z' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); undoPoint(); }
  });

  // pick up changes from another tab
  window.addEventListener('storage', e => { if (e.key === KEY) { st = load(); render(); } });

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  render();
})();
