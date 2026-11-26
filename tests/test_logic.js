// node padel/tests/test_logic.js  -> prints TEST OK
'use strict';
const assert = require('assert');
const L = require('../logic.js');

function players(n, opts = {}) {
  const r = L.rng(opts.seed || 7);
  return Array.from({ length: n }, (_, i) => ({
    id: 'p' + i, name: 'P' + i,
    level: opts.flat ? 5 : 1 + Math.round(r() * 18) / 2,
    gender: opts.mixed ? (i % 2 ? 'F' : 'M') : '',
  }));
}

function session(n, courts, format, extra = {}) {
  return Object.assign({
    format, courts, points: 0, balance: 1, similar: false, mixed: false,
    players: players(n, extra), rounds: [], teams: null,
  }, extra);
}

// Brute force: smallest sum of squared (pair sum - mean) over all pairings.
function bestPairing(levels, mean) {
  if (!levels.length) return 0;
  const [x, ...rest] = levels;
  let best = Infinity;
  rest.forEach((y, i) => {
    const others = rest.filter((_, j) => j !== i);
    best = Math.min(best, (x + y - mean) ** 2 + bestPairing(others, mean));
  });
  return best;
}

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };

// Americano across player counts: sit-outs fair after every round, equal at cycle multiples,
// everyone appears exactly once per round.
const timings = [];
for (let n = 4; n <= 20; n++) {
  for (const courts of [1, 2]) {
    const s = session(n, courts, 'americano');
    const h = L.roundHints(n, courts, 'americano');
    const rounds = Math.min(h.cycle <= 12 ? h.cycle * 2 : 10, 16);
    const t0 = Date.now();
    s.rounds = L.planRounds(s, 0, rounds, 1234);
    timings.push([n, courts, rounds, Date.now() - t0]);
    ok(s.rounds.length === rounds, `n=${n} c=${courts}: ${s.rounds.length} rounds`);
    for (let k = 1; k <= rounds; k++) {
      const part = Object.assign({}, s, { rounds: s.rounds.slice(0, k) });
      const f = L.fairness(part);
      ok(f.games[1] - f.games[0] <= 1, `n=${n} c=${courts} round ${k}: games ${f.games}`);
      if (k % h.cycle === 0) ok(f.games[0] === f.games[1], `n=${n} c=${courts}: equal at ${k}`);
    }
    for (const r of s.rounds) {
      const seen = [...r.rest];
      r.matches.forEach(m => seen.push(...m.a, ...m.b));
      ok(seen.length === n && new Set(seen).size === n, `n=${n}: everyone once per round`);
      ok(r.matches.length === h.courtsUsed, `n=${n} c=${courts}: courts used`);
    }
  }
}

// One court (the user's setup): repeat partners at the unavoidable minimum.
for (let n = 4; n <= 14; n++) {
  for (const seed of [1, 2, 3]) {
    const s = session(n, 1, 'americano', { seed });
    const h = L.roundHints(n, 1, 'americano');
    s.rounds = L.planRounds(s, 0, h.suggested, seed * 101);
    const f = L.fairness(s);
    ok(f.repeats <= f.minRepeats + (n === 6 ? 1 : 0), `1 court n=${n}: ${f.repeats} repeats, min ${f.minRepeats}`);
    ok(f.games[1] - f.games[0] <= 1, `1 court n=${n}: games ${f.games}`);
  }
}
// 8 players on one court must not split into the same two groups of four all session.
{
  const s = session(8, 1, 'americano');
  s.rounds = L.planRounds(s, 0, 8, 3);
  const groups = new Set(s.rounds.map(r => [...r.matches[0].a, ...r.matches[0].b].sort().join(',')));
  ok(groups.size > 2, '8 players: ' + groups.size + ' different groups of four');
}

// Partner rotation: 8 players / 2 courts / 7 rounds and 12 / 3 / 11 -> nobody partners twice.
for (const [n, c] of [[8, 2], [12, 3], [5, 1], [9, 2]]) {
  const s = session(n, c, 'americano', { balance: 0 });
  const h = L.roundHints(n, c, 'americano');
  s.rounds = L.planRounds(s, 0, h.full, 99);
  const f = L.fairness(s);
  ok(f.repeats === 0, `n=${n} c=${c}: ${f.repeats} partner repeats in ${h.full} rounds`);
}

// Balance: strict balance keeps the average team gap small.
{
  const s = session(8, 2, 'americano', { balance: 2 });
  s.rounds = L.planRounds(s, 0, 4, 5);
  const f = L.fairness(s);
  ok(f.gapAvg <= 1.5, 'strict balance gap avg ' + f.gapAvg);
}

// Mixed doubles: every team one man + one woman.
{
  const s = session(12, 2, 'americano', { mixed: true });
  s.rounds = L.planRounds(s, 0, 6, 3);
  ok(L.fairness(s).notMixed === 0, 'mixed teams');
}

// Keeping played rounds: replanning keeps the first k rounds untouched.
{
  const s = session(10, 2, 'americano');
  s.rounds = L.planRounds(s, 0, 10, 1);
  s.rounds[0].matches[0].sa = 20; s.rounds[0].matches[0].sb = 4;
  const first = JSON.stringify(s.rounds.slice(0, 1));
  const re = L.planRounds(s, L.lastScored(s) + 1, 9, 2);
  ok(re.length === 10 && JSON.stringify(re.slice(0, 1)) === first, 'replan keeps scored rounds');
}

// Late joiner and leaver: no crash, leaver never appears again, joiner is not overloaded.
{
  const s = session(9, 2, 'americano');
  s.rounds = L.planRounds(s, 0, 3, 1);
  s.players[0].out = true;
  s.players.push({ id: 'new', name: 'New', level: 5, from: 3 });
  s.rounds = L.planRounds(s, 3, 6, 4);
  const later = s.rounds.slice(3);
  ok(later.every(r => !r.rest.includes('p0') && r.matches.every(m => ![...m.a, ...m.b].includes('p0'))), 'leaver gone');
  const played = later.filter(r => r.matches.some(m => [...m.a, ...m.b].includes('new'))).length;
  ok(played >= 4 && played <= 6, 'joiner plays ' + played + ' of 6');
}

// Fixed teams: balanced pairs and a full round robin without repeats.
for (const [n, c] of [[4, 1], [6, 1], [8, 1], [10, 1], [12, 1], [14, 1], [16, 1], [8, 2], [12, 3]]) {
  const s = session(n, c, 'teams');
  s.teams = L.makeTeams(s, 11);
  ok(s.teams.length === n / 2, 'team count');
  const lv = s.teams.map(t => L.teamLevel(s, t));
  const mean = lv.reduce((a, b) => a + b, 0) / lv.length;
  const sq = lv.reduce((a, v) => a + (v - mean) ** 2, 0);
  if (n <= 12) ok(Math.abs(sq - bestPairing(s.players.map(p => p.level), mean)) < 1e-6, `n=${n} optimal teams ${lv}`);
  const h = L.roundHints(n, c, 'teams');
  s.rounds = L.planRounds(s, 0, h.full, 8);
  const meets = new Map();
  s.rounds.forEach(r => r.matches.forEach(m => {
    const k = Math.min(m.ta, m.tb) + '-' + Math.max(m.ta, m.tb);
    meets.set(k, (meets.get(k) || 0) + 1);
  }));
  const T = n / 2;
  ok(meets.size === T * (T - 1) / 2, `n=${n}: round robin covers ${meets.size} of ${T * (T - 1) / 2}`);
  ok([...meets.values()].every(v => v === 1), `n=${n}: no repeat team matches`);
  for (let k = 1; k <= s.rounds.length; k++) {
    const g = new Array(T).fill(0);
    s.rounds.slice(0, k).forEach(r => r.matches.forEach(m => { g[m.ta]++; g[m.tb]++; }));
    ok(Math.max(...g) - Math.min(...g) <= 1, `teams n=${n} round ${k}: games ${g}`);
  }
}

// Mixed fixed teams.
{
  const s = session(8, 2, 'teams', { mixed: true });
  s.teams = L.makeTeams(s, 3);
  ok(s.teams.every(t => new Set(t.map(id => s.players.find(p => p.id === id).gender)).size === 2), 'mixed pairs');
}

// Mexicano: round 2 puts the round-1 winners together on court 1.
{
  const s = session(8, 2, 'mexicano', { flat: false });
  s.rounds = L.planRounds(s, 0, 1, 1);
  s.rounds[0].matches.forEach((m, k) => { m.sa = k ? 1 : 2; m.sb = k ? 2 : 0; });
  s.rounds = L.planRounds(s, 1, 1, 2);
  const top = L.standings(Object.assign({}, s, { rounds: s.rounds.slice(0, 1) })).rows.slice(0, 4).map(r => r.id);
  const c1 = [...s.rounds[1].matches[0].a, ...s.rounds[1].matches[0].b];
  ok(top.every(id => c1.includes(id)), 'mexicano top four on court 1');
}

// Standings with best-of-3 sets: win rate while games differ, wins when equal; set difference.
{
  const s = session(5, 1, 'americano');
  s.rounds = L.planRounds(s, 0, 2, 1);
  s.rounds.forEach(r => r.matches.forEach(m => { m.sa = 2; m.sb = 1; }));
  ok(L.standings(s).by === 'win rate', 'win-rate ranking with unequal games');
  s.rounds = L.planRounds(s, 2, 3, 1);
  s.rounds.forEach((r, i) => r.matches.forEach(m => { m.sa = i % 2 ? 0 : 2; m.sb = i % 2 ? 2 : 1; }));
  const st = L.standings(s);
  ok(st.by === 'wins' && st.rows.every(r => r.played === 4), 'wins ranking after 5 rounds');
  ok(st.rows.every(r => r.pf + r.pa >= 2 * r.played), 'sets counted');
  ok(L.scheduleText(s).includes('Waiting:'), 'text export');
}

// Winners stay: the winning pair plays the next game together, at most 2 in a row, then goes off.
{
  const same = (t, u) => (t[0] === u[0] && t[1] === u[1]) || (t[0] === u[1] && t[1] === u[0]);
  const ids = m => [...m.a, ...m.b];
  // Scripted: team A wins twice -> off; losers always off while enough players wait.
  const s = session(8, 1, 'winners');
  s.rounds = L.planRounds(s, 0, 1, 1);
  const g1 = s.rounds[0].matches[0];
  g1.sa = 2; g1.sb = 1;
  s.rounds = L.planRounds(s, 1, 1, 2);
  const g2 = s.rounds[1].matches[0];
  ok(same(g2.a, g1.a), 'winners stay together for game 2');
  ok(g1.b.every(id => !ids(g2).includes(id)), 'losers go off');
  ok(same(s.rounds[1].stay, g1.a), 'round marks the staying pair');
  g2.sa = 2; g2.sb = 0;
  s.rounds = L.planRounds(s, 2, 1, 3);
  const g3 = s.rounds[2].matches[0];
  ok(g1.a.every(id => !ids(g3).includes(id)), 'after 2 in a row the winners go off');
  ok(!s.rounds[2].stay, 'nobody stays after 2 in a row');
  // Challengers win -> they stay, the old winners go off.
  g3.sa = 0; g3.sb = 2;
  s.rounds = L.planRounds(s, 3, 1, 4);
  const g4 = s.rounds[3].matches[0];
  ok(same(g4.a, g3.b) && g3.a.every(id => !ids(g4).includes(id)), 'new winners stay, losers off');
}
// Random results: no pair plays 3 in a row; with 8+ players nobody plays 3 games in a row; with
// fewer the games still go on.
for (const n of [4, 5, 6, 7, 8, 9, 10, 12]) {
  for (const seed of [1, 2, 3]) {
    const s = session(n, 1, 'winners', { seed });
    const r = L.rng(seed * 13);
    for (let k = 0; k < 30; k++) {
      s.rounds = L.planRounds(s, k, 1, seed * 100 + k);
      const m = s.rounds[k].matches[0];
      if (r() < 0.5) { m.sa = 2; m.sb = r() < 0.5 ? 0 : 1; } else { m.sb = 2; m.sa = r() < 0.5 ? 0 : 1; }
    }
    ok(s.rounds.length === 30, `winners n=${n}: 30 games`);
    let worstPair = 0, worstPlayer = 0;
    for (let k = 0; k < 30; k++) {
      for (const t of [s.rounds[k].matches[0].a, s.rounds[k].matches[0].b]) {
        let run = 0;
        for (let j = k; j >= 0 && [s.rounds[j].matches[0].a, s.rounds[j].matches[0].b].some(u => (u[0] === t[0] && u[1] === t[1]) || (u[0] === t[1] && u[1] === t[0])); j--) run++;
        worstPair = Math.max(worstPair, run);
      }
      for (const id of [...s.rounds[k].matches[0].a, ...s.rounds[k].matches[0].b]) {
        let run = 0;
        for (let j = k; j >= 0 && [...s.rounds[j].matches[0].a, ...s.rounds[j].matches[0].b].includes(id); j--) run++;
        worstPlayer = Math.max(worstPlayer, run);
      }
    }
    if (n >= 6) ok(worstPair <= 2, `winners n=${n}: a pair played ${worstPair} in a row`);
    if (n >= 8) ok(worstPlayer <= 2, `winners n=${n}: a player played ${worstPlayer} in a row`);
    const f = L.fairness(s);
    if (n >= 6) ok(f.games[1] - f.games[0] <= 5, `winners n=${n}: games ${f.games}`);
  }
}

const slow = timings.filter(t => t[3] > 2000);
console.log('slowest', timings.sort((a, b) => b[3] - a[3]).slice(0, 3).map(t => `n=${t[0]} c=${t[1]} r=${t[2]}: ${t[3]} ms`).join(', '));
ok(slow.length === 0, 'planning time');
console.log(checks + ' checks');
console.log('TEST OK');
