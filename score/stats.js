/* Courtside - match statistics (pure, no DOM). Needs score.js.
 *
 * Match record: { id, created, ended, rules, teams: [{ name, players: [playerId, ...] }, ...],
 *                 events: [{ t: 'A' | 'B', at: ms }], status: 'live' | 'done' | 'stopped' }
 * Only 'done' matches (a winner was reached) count in rankings and player stats.
 */
(function (root) {
  'use strict';
  const S = typeof module !== 'undefined' && module.exports ? require('./score.js') : root.CourtScore;

  const DAY = 86400000;

  // Result of one match: winner, sets / games per team.
  function summary(m) {
    const s = S.replay(m.rules, m.events);
    const setsWon = s.setsWon.slice();
    const games = [0, 0];
    for (const st of s.sets) { games[0] += st.g[0]; games[1] += st.g[1]; }
    games[0] += s.games[0]; games[1] += s.games[1];
    const first = m.events && m.events[0] ? m.events[0].at : m.created;
    const last = m.events && m.events.length ? m.events[m.events.length - 1].at : m.created;
    return {
      finished: s.finished, winner: s.winner, sets: s.sets, setsWon, games,
      score: S.formatSets(s.sets), duration: Math.max(0, (last || 0) - (first || 0)),
    };
  }

  const counted = (m, since) => m.status === 'done' && (!since || (m.ended || m.created) >= since);

  function blank(id) {
    return { id, played: 0, wins: 0, losses: 0, setsFor: 0, setsAgainst: 0, gamesFor: 0, gamesAgainst: 0, last: 0 };
  }

  // Ranking rows, best first: win rate, then wins, then set difference, then game difference.
  function ranking(matches, opts) {
    const o = opts || {};
    const since = o.days ? (o.now || Date.now()) - o.days * DAY : 0;
    const rows = new Map();
    for (const m of matches) {
      if (!counted(m, since)) continue;
      const r = summary(m);
      if (!r.finished) continue;
      m.teams.forEach((team, ti) => {
        const won = (ti === 0) === (r.winner === 'A');
        for (const pid of team.players || []) {
          if (!pid) continue;
          const row = rows.get(pid) || blank(pid);
          row.played++;
          if (won) row.wins++; else row.losses++;
          row.setsFor += r.setsWon[ti]; row.setsAgainst += r.setsWon[1 - ti];
          row.gamesFor += r.games[ti]; row.gamesAgainst += r.games[1 - ti];
          row.last = Math.max(row.last, m.ended || m.created || 0);
          rows.set(pid, row);
        }
      });
    }
    const hidden = new Set(o.hidden || []);
    const min = o.minMatches || 0;
    const list = [...rows.values()].filter(r => !hidden.has(r.id) && r.played >= min);
    for (const r of list) {
      r.rate = r.played ? r.wins / r.played : 0;
      r.setDiff = r.setsFor - r.setsAgainst;
      r.gameDiff = r.gamesFor - r.gamesAgainst;
    }
    list.sort((x, y) => y.rate - x.rate || y.wins - x.wins || y.setDiff - x.setDiff || y.gameDiff - x.gameDiff || x.played - y.played);
    let rank = 0, prev = null;
    list.forEach((r, i) => {
      const key = [r.rate, r.wins, r.setDiff, r.gameDiff].join('|');
      if (key !== prev) rank = i + 1;
      r.rank = rank; prev = key;
    });
    return list;
  }

  // One player's record: totals, form, partners and opponents.
  function player(matches, pid) {
    const total = blank(pid);
    const form = [];
    const partners = new Map(), opponents = new Map();
    let streak = 0, streakKind = null;
    const mine = matches
      .filter(m => counted(m) && m.teams.some(t => (t.players || []).includes(pid)))
      .sort((a, b) => (b.ended || b.created) - (a.ended || a.created));
    for (const m of mine) {
      const r = summary(m);
      if (!r.finished) continue;
      const ti = m.teams.findIndex(t => (t.players || []).includes(pid));
      const won = (ti === 0) === (r.winner === 'A');
      total.played++;
      if (won) total.wins++; else total.losses++;
      total.setsFor += r.setsWon[ti]; total.setsAgainst += r.setsWon[1 - ti];
      total.gamesFor += r.games[ti]; total.gamesAgainst += r.games[1 - ti];
      if (form.length < 10) form.push(won ? 'W' : 'L');
      if (streakKind === null) { streakKind = won ? 'W' : 'L'; streak = 1; }
      else if (streak > 0 && streakKind === (won ? 'W' : 'L') && streak === total.played - 1) streak++;
      const add = (map, id) => {
        const x = map.get(id) || { id, played: 0, wins: 0 };
        x.played++; if (won) x.wins++;
        map.set(id, x);
      };
      for (const p of m.teams[ti].players || []) if (p && p !== pid) add(partners, p);
      for (const p of m.teams[1 - ti].players || []) if (p) add(opponents, p);
    }
    const sortRel = map => [...map.values()]
      .map(x => Object.assign(x, { rate: x.wins / x.played }))
      .sort((a, b) => b.played - a.played || b.rate - a.rate);
    total.rate = total.played ? total.wins / total.played : 0;
    total.setDiff = total.setsFor - total.setsAgainst;
    total.gameDiff = total.gamesFor - total.gamesAgainst;
    return {
      total, form, streak: streakKind ? { kind: streakKind, n: streak } : null,
      partners: sortRel(partners), opponents: sortRel(opponents), matches: mine,
    };
  }

  const api = { summary, ranking, player, DAY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CourtStats = api;
})(typeof window !== 'undefined' ? window : globalThis);
