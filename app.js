/* Fair Padel - UI. State lives in localStorage ('fairpadel.v1'); scheduling is in logic.js. */
(function () {
  'use strict';
  const L = window.PadelLogic;
  const KEY = 'fairpadel.v1';
  const $app = document.getElementById('app');
  const $toast = document.getElementById('toast');

  const FORMATS = {
    americano: {
      name: 'Americano',
      tag: 'Rotating partners',
      text: 'New partner every round. Everyone plays with and against as many different people as possible.',
    },
    mexicano: {
      name: 'Mexicano',
      tag: 'Matched by results',
      text: 'Round 1 by level, then by results: of those due to play, 1st + 4th vs 2nd + 3rd.',
    },
    winners: {
      name: 'Winners stay',
      tag: 'King of the court',
      text: 'The winning pair stays on together for the next game, 2 games in a row at most, then goes off. Losers go off.',
    },
    teams: {
      name: 'Fixed teams',
      tag: 'Balanced pairs',
      text: 'Pairs with equal total level stay together. Teams play a round robin against each other.',
    },
  };
  const BALANCE = ['Off', 'Normal', 'Strict'];
  // One court, best of three sets: results are 2-0 or 2-1 (from the left team's side).
  const COURTS = 1;

  const defaults = () => ({
    players: [],
    settings: { format: 'americano', courts: COURTS, rounds: 0, points: 0, balance: 1, similar: false, mixed: false },
    session: null,
    tab: 'players',
  });

  let state = load();
  let sel = null;       // tap-to-swap: { r: round index | 'teams', id }
  let undo = null;      // { label, restore: fn }
  let toastTimer = 0;

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && Array.isArray(s.players)) {
        const d = defaults();
        const out = Object.assign(d, s, { settings: Object.assign(d.settings, s.settings || {}) });
        out.settings.courts = COURTS; out.settings.points = 0;
        return out;
      }
    } catch (e) { /* private mode / bad data */ }
    return defaults();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtLevel = v => (Math.round(v * 10) / 10).toString();
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));
  const here = () => state.players.filter(p => p.here);
  const clampLevel = v => Math.min(10, Math.max(1, Math.round(v * 2) / 2));

  function toast(msg, undoFn) {
    undo = undoFn ? { restore: undoFn } : null;
    $toast.innerHTML = '<span>' + esc(msg) + '</span>' + (undoFn ? '<button data-act="undo">Undo</button>' : '');
    $toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $toast.classList.remove('show'); undo = null; }, undoFn ? 6000 : 3000);
  }

  function snapshot() {
    const copy = JSON.stringify(state.session);
    return () => { state.session = JSON.parse(copy); sel = null; save(); render(); };
  }

  /* ---------- icons ---------- */
  const ICON = {
    ball: '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="var(--ball)"/><path d="M6 7c6 5 6 13 0 18M26 7c-6 5-6 13 0 18" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>',
    check: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10.5l3.2 3.2L15 6.8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    x: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    shuffle: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 6h3.5c2 0 3 1 4 3l1 2c1 2 2 3 4 3H17M3 14h3.5c1.2 0 2-.4 2.7-1.2M17 6h-1.5c-1.2 0-2 .4-2.7 1.2M14.5 3.5L17 6l-2.5 2.5M14.5 11.5L17 14l-2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    copy: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="6.5" y="6.5" width="10" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M13.5 4.5V4a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 4v7A1.5 1.5 0 0 0 5 12.5h.5" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>',
    plus: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    minus: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    users: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="7.5" cy="7" r="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M2.5 16.5c.6-2.8 2.6-4.3 5-4.3s4.4 1.5 5 4.3M13 4.3a3 3 0 0 1 0 5.4M14.6 12.4c1.5.5 2.5 1.8 2.9 4.1" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    flag: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 17.5V3M5 3.5h9l-2 3.5 2 3.5H5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    next: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h11M11 5.5l4.5 4.5-4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };

  /* ---------- render ---------- */
  function render() {
    const t = state.tab;
    const n = here().length;
    const hasScores = state.session && state.session.rounds.some(r => r.matches.some(L.isScored));
    $app.innerHTML = `
      <header class="top">
        <div class="brand">${ICON.ball}<div><h1>Fair Padel</h1><p>Fair teams and games for any number of players</p></div></div>
        <a class="scorer-link" href="score/">Live scorer</a>
      </header>
      <nav class="tabs" role="tablist">
        ${tab('players', 'Players', n ? n + '' : '')}
        ${tab('play', 'Games', state.session ? 'live' : '')}
        ${tab('standings', 'Standings', hasScores ? '' : '')}
      </nav>
      <main>${t === 'players' ? viewPlayers() : t === 'play' ? viewPlay() : viewStandings()}</main>
      <footer class="foot">Saved on this device only.</footer>`;
  }

  function tab(id, label, badge) {
    return `<button role="tab" class="tab ${state.tab === id ? 'on' : ''}" aria-selected="${state.tab === id}" data-act="tab" data-val="${id}">
      ${label}${badge ? `<span class="badge ${badge === 'live' ? 'live' : ''}">${badge}</span>` : ''}</button>`;
  }

  /* ---------- players ---------- */
  function viewPlayers() {
    const ps = state.players, n = here().length;
    const rows = ps.map(p => `
      <li class="prow ${p.here ? '' : 'off'}" data-id="${p.id}">
        <button class="check" data-act="here" aria-pressed="${!!p.here}" title="${p.here ? 'Playing today' : 'Not playing today'}">${ICON.check}</button>
        <input class="pname" data-act="rename" value="${esc(p.name)}" aria-label="Name" maxlength="24">
        <div class="stepper" title="Level 1 (beginner) to 10 (strongest)">
          <button data-act="lvl" data-val="-0.5" aria-label="Lower level">${ICON.minus}</button>
          <span class="lv">${fmtLevel(p.level)}</span>
          <button data-act="lvl" data-val="0.5" aria-label="Raise level">${ICON.plus}</button>
        </div>
        <button class="gender g${p.gender || 'N'}" data-act="gender" title="Gender (only used for mixed doubles)">${p.gender || '–'}</button>
        <button class="icon del" data-act="del" aria-label="Remove ${esc(p.name)}">${ICON.x}</button>
      </li>`).join('');
    return `
      <section class="card">
        <form id="addForm" class="add-row" autocomplete="off">
          <input id="newName" name="name" placeholder="Add a player" maxlength="24" aria-label="Player name">
          <button class="btn primary" type="submit">${ICON.plus}<span>Add</span></button>
        </form>
        <details class="bulk">
          <summary>Paste a list</summary>
          <textarea id="bulk" rows="5" placeholder="One player per line, level and gender optional:&#10;Sara 7 F&#10;Omar, 4.5, M&#10;Lina"></textarea>
          <button class="btn" data-act="bulk">Add all</button>
        </details>
      </section>
      <section class="card">
        <div class="card-head">
          <h2>${ps.length ? `${n} of ${ps.length} playing today` : 'No players yet'}</h2>
          ${ps.length ? `<div class="mini"><button class="link" data-act="allin">All</button><button class="link" data-act="allout">None</button></div>` : ''}
        </div>
        ${ps.length ? `<p class="hint">Tick who is here today. Level 1 = beginner, 10 = strongest: it is used to balance teams. M / F only matters for mixed doubles.</p>
        <ul class="plist">${rows}</ul>
        ${n >= 4 ? `<button class="btn primary wide" data-act="tab" data-val="play">Set up games for ${n} ${ICON.next}</button>` : ''}`
        : `<p class="hint">Add the people in your group once. Next time just tick who is here.</p>`}
      </section>`;
  }

  /* ---------- games ---------- */
  function viewPlay() {
    return state.session ? viewSession() : viewSetup();
  }

  function setupProblem(st, ps) {
    const n = ps.length;
    if (n < 4) return `Tick at least 4 players on the Players tab (now ${n}).`;
    if (st.format === 'teams' && n % 2) return `Fixed teams need an even number of players (now ${n}). Add or untick one, or pick Americano.`;
    if (st.mixed) {
      const m = ps.filter(p => p.gender === 'M').length, f = ps.filter(p => p.gender === 'F').length;
      if (m < 2 || f < 2) return `Mixed doubles needs at least 2 men and 2 women marked M / F (now ${m} M, ${f} F).`;
    }
    return '';
  }

  function viewSetup() {
    const st = state.settings, ps = here(), n = ps.length;
    const hints = L.roundHints(n, st.courts, st.format);
    const rounds = st.rounds || (hints ? hints.suggested : 1);
    const problem = setupProblem(st, ps);
    const formats = Object.entries(FORMATS).map(([k, f]) => `
      <button class="fmt ${st.format === k ? 'on' : ''}" data-act="set" data-key="format" data-val="${k}" aria-pressed="${st.format === k}">
        <b>${f.name}</b><small>${f.tag}</small><span>${f.text}</span>
      </button>`).join('');
    let summary = '';
    if (hints && !problem) {
      const unit = st.format === 'teams' ? 'team' : 'player';
      const parts = [];
      parts.push(st.format === 'teams'
        ? `${plural(hints.units, 'team')} on one court: 2 teams play${hints.rest ? `, ${hints.rest} ${hints.rest === 1 ? 'waits' : 'wait'}` : ''} each round.`
        : `${n} players on one court: 4 play${hints.rest ? `, ${hints.rest} ${hints.rest === 1 ? 'waits' : 'wait'}` : ''} each round.`);
      if (hints.rest) {
        parts.push(hints.cycle <= 30
          ? `Every ${plural(hints.cycle, 'round')} each ${unit} has played exactly the same number of games; in between it never differs by more than one.`
          : `Games per ${unit} never differ by more than one.`);
      }
      if (st.format === 'americano') parts.push(`Everyone partners everyone else once in about ${plural(hints.full, 'round')}.`);
      if (st.format === 'teams') parts.push(`A full round robin takes ${plural(hints.full, 'round')}.`);
      if (st.format === 'mexicano') parts.push('Rounds are made one at a time from the scores.');
      if (st.format === 'winners') {
        parts.length = 0;
        parts.push(`${n} players on one court: 4 play${hints.rest ? `, ${hints.rest} ${hints.rest === 1 ? 'waits' : 'wait'}` : ''}.`);
        parts.push('Winners stay on together for one more game, then go off; losers go off at once. The places go to whoever has played least, with new partners where possible.');
        if (n - 4 < 2) parts.push('With so few players waiting, losers sometimes have to stay on.');
        parts.push('Each game is made when you tap the result of the one before.');
      }
      summary = parts.join(' ');
    }
    const roundsFair = !hints || !hints.rest || rounds % hints.cycle === 0;
    return `
      <section class="card">
        <h2>Format</h2>
        <div class="fmts">${formats}</div>
      </section>
      <section class="card">
        <div class="fields">
          ${st.format !== 'mexicano' && st.format !== 'winners' ? `
          <div class="field">
            <label>Rounds ${st.rounds ? `<button class="link" data-act="set" data-key="rounds" data-val="0">auto</button>` : '<em>auto</em>'}</label>
            <div class="stepper big">
              <button data-act="rounds" data-val="-1" aria-label="Fewer rounds">${ICON.minus}</button>
              <span>${rounds}</span>
              <button data-act="rounds" data-val="1" aria-label="More rounds">${ICON.plus}</button>
            </div>
            ${hints && hints.chips.length > 1 ? `<div class="chips">${hints.chips.map(c => `<button class="chip ${c === rounds ? 'on' : ''}" data-act="set" data-key="rounds" data-val="${c}">${c}</button>`).join('')}</div>` : ''}
            ${!roundsFair ? `<p class="warn">With ${rounds} rounds some ${st.format === 'teams' ? 'teams' : 'players'} get one game more. Pick a multiple of ${hints.cycle} for equal games.</p>` : ''}
          </div>` : ''}
          <div class="field">
            <label>Scoring</label>
            <b class="fixed">Best of 3 sets</b>
            <small>After each match tap the result: 2–0 or 2–1. Standings count wins, then set difference.</small>
          </div>
        </div>
      </section>
      <section class="card">
        <h2>Fairness</h2>
        <div class="field">
          <label>Balance teams by level</label>
          <div class="seg">${BALANCE.map((b, i) => `<button class="${+st.balance === i ? 'on' : ''}" data-act="set" data-key="balance" data-val="${i}">${b}</button>`).join('')}</div>
        </div>
        ${st.format === 'americano' ? toggle('similar', 'Similar levels in each game', 'Strong players play strong players, beginners play beginners. Partners still rotate.') : ''}
        ${toggle('mixed', 'Mixed doubles', 'Every team is one man and one woman (mark M / F on the Players tab).')}
        <p class="rules">Always on: whoever has played the fewest games plays next, waiting two rounds in a row is avoided where possible, and repeated partners and opponents are kept to the minimum.</p>
      </section>
      <section class="card go">
        ${problem ? `<p class="warn">${problem}</p>` : `<p class="summary">${summary}</p>`}
        <button class="btn primary wide big" data-act="start" ${problem ? 'disabled' : ''}>${ICON.shuffle}<span>Make the games</span></button>
      </section>`;
  }

  function toggle(key, label, text) {
    const on = !!state.settings[key];
    return `<button class="toggle ${on ? 'on' : ''}" data-act="set" data-key="${key}" data-val="${!on}" role="switch" aria-checked="${on}">
      <span class="sw"></span><span><b>${label}</b><small>${text}</small></span></button>`;
  }

  function nameOf(s, id) { const p = s.players.find(x => x.id === id); return p ? p.name : '?'; }
  function levelOf(s, id) { const p = s.players.find(x => x.id === id); return p ? +p.level : 0; }

  function viewSession() {
    const s = state.session, f = L.fairness(s);
    const scoredUpTo = L.lastScored(s);
    const active = s.players.filter(p => !p.out).length;
    const unit = s.format === 'teams' ? 'teams' : 'players';
    const chips = [
      [`Games each`, f.games[0] === f.games[1] ? f.games[0] : `${f.games[0]}–${f.games[1]}`, f.games[1] - f.games[0] <= (s.format === 'winners' ? 2 : 1)],
      [`Sit-outs each`, f.rests[0] === f.rests[1] ? f.rests[0] : `${f.rests[0]}–${f.rests[1]}`, f.rests[1] - f.rests[0] <= (s.format === 'winners' ? 2 : 1)],
    ];
    if (s.format !== 'teams') {
      chips.push([f.minRepeats ? `Repeat partners (${f.minRepeats} unavoidable)` : 'Repeat partners', f.repeats, f.repeats <= f.minRepeats]);
    }
    chips.push(['Avg level gap', fmtLevel(f.gapAvg), f.gapAvg <= 1.5]);
    if (s.mixed) chips.push(['Not mixed', f.notMixed, f.notMixed === 0]);
    const rounds = s.rounds.map((r, i) => viewRound(s, r, i, i <= scoredUpTo)).join('');
    const mexNext = s.format === 'mexicano' || s.format === 'winners';
    const winners = s.format === 'winners';
    const lastDone = s.rounds.length && s.rounds[s.rounds.length - 1].matches.every(L.isScored);
    return `
      <section class="card head">
        <div class="card-head">
          <div>
            <h2>${FORMATS[s.format].name}</h2>
            <p class="meta">${active} players · 1 court · best of 3 sets · balance ${BALANCE[s.balance].toLowerCase()}${s.similar ? ' · similar levels' : ''}${s.mixed ? ' · mixed' : ''}</p>
          </div>
          <button class="btn ghost small" data-act="end">${ICON.flag}<span>New</span></button>
        </div>
        <div class="fair">${chips.map(([l, v, good]) => `<div class="fchip ${good ? 'good' : 'meh'}"><b>${v}</b><span>${l}</span></div>`).join('')}</div>
        <div class="actions">
          <button class="btn" data-act="copy">${ICON.copy}<span>${navigator.share ? 'Share' : 'Copy'} schedule</span></button>
          ${!mexNext || scoredUpTo < s.rounds.length - 1 ? `<button class="btn" data-act="reshuffle">${ICON.shuffle}<span>Reshuffle unplayed</span></button>` : ''}
          ${s.format !== 'teams' ? `<button class="btn" data-act="roster">${ICON.users}<span>Players</span></button>` : ''}
        </div>
        ${s.dirty ? `<div class="banner">Players changed. Rounds without scores still use the old line-up. <button class="btn primary small" data-act="reshuffle">Update them</button></div>` : ''}
        ${state.rosterOpen && s.format !== 'teams' ? viewRoster(s) : ''}
        <p class="hint">After a match tap 2–0 or 2–1 on the team that won. Tap two names in a round without a result to swap them.</p>
      </section>
      ${s.format === 'teams' ? viewTeams(s) : ''}
      ${rounds}
      <div class="after">
        ${winners
          ? (lastDone
            ? `<button class="btn primary wide big" data-act="next">${ICON.next}<span>Make game ${s.rounds.length + 1}</span></button>`
            : '<p class="hint center">The next game appears as soon as you tap the result of this one.</p>')
          : mexNext
          ? `<button class="btn primary wide big" data-act="next">${ICON.next}<span>Make round ${s.rounds.length + 1}</span></button>
             ${!lastDone ? '<p class="hint center">Tap the result of this round first so the next one uses the standings.</p>' : ''}`
          : `<button class="btn" data-act="addround">${ICON.plus}<span>Add a round</span></button>
             ${s.rounds.length > 1 && scoredUpTo < s.rounds.length - 1 ? `<button class="btn ghost" data-act="droplast">${ICON.minus}<span>Remove last round</span></button>` : ''}`}
      </div>`;
  }

  function viewRoster(s) {
    const inSession = new Set(s.players.map(p => p.id));
    const others = state.players.filter(p => !inSession.has(p.id));
    return `<div class="roster">
      <p class="hint">Someone left or arrived? Tap to switch. New players are not pushed to catch up on missed games.</p>
      <div class="chips">
        ${s.players.map(p => `<button class="chip ${p.out ? '' : 'on'}" data-act="rtoggle" data-id="${p.id}">${p.out ? '' : ICON.check}${esc(p.name)}</button>`).join('')}
        ${others.map(p => `<button class="chip add" data-act="radd" data-id="${p.id}">${ICON.plus}${esc(p.name)}</button>`).join('')}
      </div>
    </div>`;
  }

  function viewTeams(s) {
    const locked = s.rounds.some(r => r.matches.some(L.isScored));
    const lv = s.teams.map(t => L.teamLevel(s, t));
    return `<section class="card">
      <div class="card-head"><h2>Teams</h2>${locked ? '' : `<button class="btn ghost small" data-act="reteam">${ICON.shuffle}<span>New teams</span></button>`}</div>
      <ol class="teams">${s.teams.map((t, i) => `
        <li><span class="tno">${i + 1}</span>
          ${t.map(id => pl(s, id, 'teams', locked)).join('<span class="amp">&</span>')}
          <span class="lvl" title="Team level">${fmtLevel(lv[i])}</span></li>`).join('')}
      </ol>
      <p class="hint">Team levels differ by at most ${fmtLevel(Math.max(...lv) - Math.min(...lv))}. ${locked ? '' : 'Tap two names to swap players between teams.'}</p>
    </section>`;
  }

  function pl(s, id, r, locked) {
    const on = sel && sel.r === r && sel.id === id;
    return locked
      ? `<span class="pl">${esc(nameOf(s, id))}</span>`
      : `<button class="pl ${on ? 'sel' : ''}" data-act="pick" data-r="${r}" data-id="${id}">${esc(nameOf(s, id))}</button>`;
  }

  function viewRound(s, r, i, locked) {
    const scored = r.matches.filter(L.isScored).length;
    const swapLocked = locked || s.format === 'teams' || r.matches.some(L.isScored);
    const matches = r.matches.map((m, k) => {
      const la = m.a.reduce((x, id) => x + levelOf(s, id), 0), lb = m.b.reduce((x, id) => x + levelOf(s, id), 0);
      const win = L.isScored(m) ? (+m.sa > +m.sb ? 'a' : +m.sb > +m.sa ? 'b' : '') : '';
      // Result buttons sit on each team: tap 2-0 or 2-1 on the winners (tap again to clear).
      const wins = side => `<div class="wins" role="group" aria-label="This team won">${[[2, 0], [2, 1]].map(([w, l]) => {
        const sa = side === 'a' ? w : l, sb = side === 'a' ? l : w;
        const on = L.isScored(m) && +m.sa === sa && +m.sb === sb;
        return `<button class="res ${on ? 'on' : ''}" data-act="result" data-r="${i}" data-m="${k}" data-val="${sa}-${sb}" aria-pressed="${on}" title="This team won ${w}-${l}">${w}–${l}</button>`;
      }).join('')}</div>`;
      const stays = ids => !!r.stay && ids.every(id => r.stay.includes(id));
      const note = (side, ids) => {
        if (s.format !== 'winners') return win === side ? '<span class="won">won</span>' : '';
        if (win === side) return `<span class="won">${stays(ids) ? 'won 2 in a row · off next' : 'won · stays on'}</span>`;
        return stays(ids) ? '<span class="stay">stayed on · 2nd game</span>' : '';
      };
      const team = (side, ids, lv) => `<div class="side ${side === 'b' ? 'right' : ''} ${win === side ? 'win' : win ? 'lost' : ''}">
          <div class="names">${ids.map(id => pl(s, id, i, swapLocked)).join('')}<span class="lvl">${fmtLevel(lv)}</span></div>
          ${note(side, ids)}${wins(side)}</div>`;
      return `<div class="match">
        ${r.matches.length > 1 ? `<div class="court">Court ${k + 1}</div>` : ''}
        ${team('a', m.a, la)}
        <div class="vs">vs</div>
        ${team('b', m.b, lb)}
      </div>`;
    }).join('');
    const rest = r.rest.length
      ? `<div class="rest"><span>Waiting</span>${r.rest.map(id => pl(s, id, i, swapLocked || s.format === 'teams')).join('')}</div>` : '';
    return `<section class="card round ${scored === r.matches.length ? 'done' : ''}" id="round-${i}">
      <div class="card-head"><h3>${s.format === 'winners' ? 'Game' : 'Round'} ${i + 1}</h3><span class="rstat" data-rstat="${i}">${roundStatus(r)}</span></div>
      ${matches}${rest}
    </section>`;
  }

  function roundStatus(r) {
    const n = r.matches.filter(L.isScored).length;
    return n === r.matches.length ? `${ICON.check} played` : n ? `${n}/${r.matches.length} played` : '';
  }

  /* ---------- standings ---------- */
  function viewStandings() {
    const s = state.session;
    if (!s) return `<section class="card"><h2>Standings</h2><p class="hint">Start games on the Games tab and enter scores to see the table.</p></section>`;
    const st = L.standings(s);
    const anyScore = st.rows.some(r => r.played);
    if (!anyScore) return `<section class="card"><h2>Standings</h2><p class="hint">No results yet. Tap 2–0 or 2–1 under each match on the Games tab.</p></section>`;
    const note = st.by === 'wins'
      ? 'Ranked by wins, then set difference, then sets won.'
      : 'Ranked by share of matches won (then set difference per match), because not everyone has played the same number of matches yet.';
    return `<section class="card">
      <h2>Standings</h2>
      <p class="hint">${note}</p>
      <div class="tablewrap"><table class="table">
        <thead><tr><th>#</th><th class="l">${s.format === 'teams' ? 'Team' : 'Player'}</th><th title="Matches played">P</th><th title="Won">W</th><th title="Lost">L</th>
          <th title="Sets won - sets lost">Sets</th><th title="Set difference">+/-</th><th title="Share of matches won">Win %</th></tr></thead>
        <tbody>${st.rows.map((r, i) => `<tr class="${i < 3 && r.played ? 'top' + (i + 1) : ''}">
          <td>${i + 1}</td><td class="l">${esc(r.name)}</td><td>${r.played}</td><td><b>${r.won}</b></td><td>${r.lost}</td>
          <td>${r.pf}–${r.pa}</td><td>${r.diff > 0 ? '+' : ''}${r.diff}</td><td>${r.played ? Math.round(r.winRate * 100) + '%' : '–'}</td></tr>`).join('')}
        </tbody></table></div>
    </section>`;
  }

  /* ---------- actions ---------- */
  function addPlayer(name, level, gender) {
    name = name.trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!name) return false;
    if (state.players.some(p => p.name.toLowerCase() === name.toLowerCase())) { toast(name + ' is already on the list'); return false; }
    state.players.push({ id: uid(), name, level: clampLevel(level == null ? 5 : level), gender: gender || '', here: true });
    return true;
  }

  function parseLine(line) {
    let parts = /[,;\t]/.test(line) ? line.split(/[,;\t]/).map(x => x.trim()).filter(Boolean) : line.trim().split(/\s+/);
    let gender = '', level = null;
    for (let k = 0; k < 2 && parts.length > 1; k++) {
      const last = parts[parts.length - 1];
      if (!gender && /^[mfwh]$/i.test(last)) { gender = /^[mh]$/i.test(last) ? 'M' : 'F'; parts.pop(); continue; }
      if (level == null && /^\d+([.,]\d+)?$/.test(last)) { level = parseFloat(last.replace(',', '.')); parts.pop(); continue; }
    }
    return { name: parts.join(' '), level, gender };
  }

  function start() {
    const st = state.settings, ps = here();
    if (setupProblem(st, ps)) return;
    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
    const s = {
      format: st.format, courts: COURTS, points: 0, balance: +st.balance,
      similar: st.format === 'americano' && !!st.similar, mixed: !!st.mixed, seed,
      players: ps.map(p => ({ id: p.id, name: p.name, level: p.level, gender: p.gender || '', from: 0 })),
      rounds: [], teams: null, created: Date.now(),
    };
    if (s.format === 'teams') s.teams = L.makeTeams(s, seed);
    const hints = L.roundHints(ps.length, st.courts, st.format);
    const count = s.format === 'mexicano' || s.format === 'winners' ? 1 : (st.rounds || hints.suggested);
    s.rounds = L.planRounds(s, 0, count, seed);
    state.session = s;
    state.rosterOpen = false;
    sel = null;
    save(); render();
    window.scrollTo(0, 0);
  }

  function nextSeed(s) { s.seed = (s.seed * 1103515245 + 12345) >>> 0; return s.seed; }

  function reshuffle() {
    const s = state.session, keep = L.lastScored(s) + 1;
    const live = s.format === 'mexicano' || s.format === 'winners';
    const count = live ? (keep < s.rounds.length ? 1 : 0) : s.rounds.length - keep;
    if (count <= 0) {
      if (s.dirty) { s.dirty = false; save(); render(); toast('The next round will use the new line-up'); }
      else toast('Every round already has scores');
      return;
    }
    const back = snapshot();
    s.rounds = L.planRounds(s, keep, count, nextSeed(s));
    s.dirty = false; sel = null;
    save(); render();
    toast(`Reshuffled ${count === 1 ? 'round ' + (keep + 1) : 'rounds ' + (keep + 1) + '–' + (keep + count)}`, back);
  }

  function swapIn(list, a, b) { return list.map(x => (x === a ? b : x === b ? a : x)); }

  function pick(r, id) {
    const s = state.session;
    const scored = r === 'teams' ? s.rounds.some(rd => rd.matches.some(L.isScored)) : s.rounds[r].matches.some(L.isScored);
    if (scored) { sel = null; toast('This round already has scores'); render(); return; }
    if (!sel || sel.r !== r) { sel = { r, id }; render(); return; }
    if (sel.id === id) { sel = null; render(); return; }
    const a = sel.id, b = id;
    sel = null;
    if (r === 'teams') {
      s.teams = s.teams.map(t => swapIn(t, a, b));
      s.rounds.forEach(rd => {
        rd.matches.forEach(m => { m.a = s.teams[m.ta].slice(); m.b = s.teams[m.tb].slice(); });
        rd.rest = (rd.restTeams || []).flatMap(t => s.teams[t]);
      });
    } else {
      const rd = s.rounds[r];
      rd.matches.forEach(m => { m.a = swapIn(m.a, a, b); m.b = swapIn(m.b, a, b); });
      rd.rest = swapIn(rd.rest, a, b);
    }
    save(); render();
    toast(`Swapped ${nameOf(s, a)} and ${nameOf(s, b)}`);
  }

  function rosterToggle(id, addFromList) {
    const s = state.session;
    const keep = L.lastScored(s) + 1;
    let p = s.players.find(x => x.id === id);
    if (addFromList && !p) {
      const src = state.players.find(x => x.id === id);
      if (!src) return;
      p = { id: src.id, name: src.name, level: src.level, gender: src.gender || '', from: keep, out: true };
      s.players.push(p);
      src.here = true;
    }
    if (p.out) {
      // Coming (back) in: start neutral, as if their games so far matched their share.
      const games = s.rounds.slice(0, keep).reduce((n, r) => n + r.matches.filter(m => [...m.a, ...m.b].includes(id)).length, 0);
      const activeN = s.players.filter(x => !x.out).length + 1;
      const share = Math.min(s.courts, Math.floor(activeN / 4)) * 4 / activeN || 1;
      p.from = keep - games / share;
      p.out = false;
    } else {
      if (s.players.filter(x => !x.out).length <= 4) { toast('At least 4 players are needed'); return; }
      p.out = true;
    }
    s.dirty = true;
    save(); render();
  }

  async function copySchedule() {
    const s = state.session;
    const text = L.scheduleText(s, 'Padel - ' + FORMATS[s.format].name + ' (' + new Date(s.created).toLocaleDateString() + ')');
    if (navigator.share) {
      try { await navigator.share({ title: 'Padel games', text }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(text); toast('Schedule copied - paste it in your group chat'); return; } catch (e) { /* fall back */ }
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('Schedule copied'); } catch (e) { toast('Could not copy'); }
    ta.remove();
  }

  function setResult(r, k, val) {
    const m = state.session.rounds[r].matches[k];
    const [a, b] = val.split('-').map(Number);
    if (L.isScored(m) && +m.sa === a && +m.sb === b) { m.sa = null; m.sb = null; }
    else { m.sa = a; m.sb = b; }
    const s = state.session, last = s.rounds.length - 1;
    if (s.format === 'winners') {
      // Who plays next depends on this result: make (or remake) the next game right away.
      if (r === last && L.isScored(m)) {
        s.rounds = L.planRounds(s, last + 1, 1, nextSeed(s));
        save(); render();
        const el = document.getElementById('round-' + (last + 1));
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      if (r === last - 1 && !s.rounds[last].matches.some(L.isScored)) {
        s.rounds = L.isScored(m) ? L.planRounds(s, last, 1, nextSeed(s)) : s.rounds.slice(0, last);
        save(); render();
        toast(L.isScored(m) ? `Game ${last + 1} changed to follow the new result` : `Game ${last + 1} removed until there is a result`);
        return;
      }
    }
    save(); render();
  }

  document.addEventListener('submit', e => {
    if (e.target.id !== 'addForm') return;
    e.preventDefault();
    const input = document.getElementById('newName');
    const { name, level, gender } = parseLine(input.value);
    if (addPlayer(name, level, gender)) { save(); render(); document.getElementById('newName').focus(); }
  });

  document.addEventListener('change', e => {
    const t = e.target, act = t.dataset.act;
    if (act === 'rename') {
      const p = state.players.find(x => x.id === t.closest('.prow').dataset.id);
      const name = t.value.trim().replace(/\s+/g, ' ');
      if (p && name) {
        p.name = name;
        const sp = state.session && state.session.players.find(x => x.id === p.id);
        if (sp) sp.name = name;
        save();
      } else if (p) t.value = p.name;
    }
  });

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b || b.tagName === 'INPUT' || b.tagName === 'SELECT') return;
    const act = b.dataset.act, row = b.closest('.prow');
    const p = row && state.players.find(x => x.id === row.dataset.id);
    const st = state.settings, s = state.session;
    switch (act) {
      case 'tab': state.tab = b.dataset.val; sel = null; save(); render(); window.scrollTo(0, 0); break;
      case 'undo': if (undo) { const u = undo; undo = null; $toast.classList.remove('show'); u.restore(); } break;
      case 'here': p.here = !p.here; save(); render(); break;
      case 'lvl': p.level = clampLevel(+p.level + +b.dataset.val); save(); render(); break;
      case 'gender': p.gender = { '': 'M', M: 'F', F: '' }[p.gender || '']; save(); render(); break;
      case 'del': {
        const i = state.players.indexOf(p), removed = p;
        state.players.splice(i, 1); save(); render();
        toast(removed.name + ' removed', () => { state.players.splice(i, 0, removed); save(); render(); });
        break;
      }
      case 'allin': state.players.forEach(x => { x.here = true; }); save(); render(); break;
      case 'allout': state.players.forEach(x => { x.here = false; }); save(); render(); break;
      case 'bulk': {
        const lines = document.getElementById('bulk').value.split(/\n/).map(x => x.trim()).filter(Boolean);
        let n = 0;
        lines.forEach(line => { const r = parseLine(line); if (addPlayer(r.name, r.level, r.gender)) n++; });
        save(); render();
        if (n) toast(plural(n, 'player') + ' added');
        break;
      }
      case 'set': {
        const k = b.dataset.key, v = b.dataset.val;
        st[k] = v === 'true' ? true : v === 'false' ? false : /^\d+$/.test(v) ? +v : v;
        if (k === 'format') st.rounds = 0;
        save(); render(); break;
      }
      case 'result': setResult(+b.dataset.r, +b.dataset.m, b.dataset.val); break;
      case 'rounds': {
        const h = L.roundHints(here().length, st.courts, st.format);
        const cur = st.rounds || (h ? h.suggested : 1);
        st.rounds = Math.min(40, Math.max(1, cur + +b.dataset.val)); save(); render(); break;
      }
      case 'start': start(); break;
      case 'end': {
        const back = snapshot();
        state.session = null; sel = null; save(); render();
        toast('Games cleared', back);
        break;
      }
      case 'reshuffle': reshuffle(); break;
      case 'reteam': {
        const back = snapshot();
        s.teams = L.makeTeams(s, nextSeed(s));
        s.rounds = L.planRounds(s, 0, s.rounds.length, nextSeed(s));
        sel = null; save(); render();
        toast('New balanced teams', back);
        break;
      }
      case 'addround': s.rounds = L.planRounds(s, s.rounds.length, 1, nextSeed(s)); save(); render(); break;
      case 'droplast': {
        const back = snapshot();
        s.rounds.pop(); save(); render(); toast('Last round removed', back); break;
      }
      case 'next': {
        const keep = s.rounds.length;
        s.rounds = L.planRounds(s, keep, 1, nextSeed(s));
        s.dirty = false;
        save(); render();
        const el = document.getElementById('round-' + keep);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        break;
      }
      case 'pick': pick(b.dataset.r === 'teams' ? 'teams' : +b.dataset.r, b.dataset.id); break;
      case 'roster': state.rosterOpen = !state.rosterOpen; save(); render(); break;
      case 'rtoggle': rosterToggle(b.dataset.id, false); break;
      case 'radd': rosterToggle(b.dataset.id, true); break;
      case 'copy': copySchedule(); break;
    }
  });

  render();
})();
