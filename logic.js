/* Fair Padel - scheduling logic, no DOM.
   Loaded as a plain <script> (window.PadelLogic) so index.html also works from file://,
   and with require() in Node for the tests.

   Fairness rules, in order of priority:
   1. Sitting out: whoever is owed the most games plays (owed = rounds present x share of
      places - games played); someone who sat out last round plays before someone who did not.
      Nobody sits out twice before everyone has sat out once.
   2. Partners: a repeated partnership costs W.partner x count^2, so everybody partners
      everybody before anyone partners someone twice.
   3. Opponents: repeated opponents cost W.opp x count^2 (spreads who you play against).
   4. Level: each match is balanced on the sum of the two team levels (W.balance by setting),
      optionally with similar levels on one court (W.similar).
   5. Mixed doubles: a team that is not one man + one woman costs W.mixed.
   Each round is found by hill climbing over player swaps from many random starts; a whole
   schedule is built several times with different seeds and the cheapest one is kept. */
(function (root) {
  'use strict';

  const W = {
    partner: 300,
    opp: 30,
    balance: [0, 4, 25], // off / normal / strict, per (team level gap)^2
    similar: 1.5,        // per squared level deviation from the court mean
    mixed: 2000,
    meet: 100,           // fixed teams: per (times these two teams met)^2
    pairing: 40,         // Mexicano: per step away from 1+4 vs 2+3
    restAgain: 40,       // a player with equal priority sitting out two rounds in a row
  };

  function rng(seed) { // mulberry32
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rand) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function gcd(a, b) { while (b) { const t = a % b; a = b; b = t; } return a; }
  function swap(a, i, j) { const t = a[i]; a[i] = a[j]; a[j] = t; }
  function inc(M, n, x, y) { M[x * n + y]++; M[y * n + x]++; }

  function prep(session) {
    const ids = session.players.map(p => p.id);
    return {
      ids,
      ix: new Map(ids.map((id, i) => [id, i])),
      N: ids.length,
      level: session.players.map(p => (Number.isFinite(+p.level) ? +p.level : 5)),
      gender: session.players.map(p => p.gender || ''),
    };
  }

  function tally(session, S, rounds) {
    const N = S.N, T = (session.teams || []).length;
    const h = {
      partner: new Uint16Array(N * N), opp: new Uint16Array(N * N),
      games: new Float64Array(N), rests: new Float64Array(N), lastRest: new Int32Array(N).fill(-99),
      meet: new Uint16Array(T * T), tGames: new Float64Array(T), tLastRest: new Int32Array(T).fill(-99),
    };
    rounds.forEach((r, ri) => {
      for (const m of r.matches) {
        const a = S.ix.get(m.a[0]), b = S.ix.get(m.a[1]), c = S.ix.get(m.b[0]), d = S.ix.get(m.b[1]);
        inc(h.partner, N, a, b); inc(h.partner, N, c, d);
        inc(h.opp, N, a, c); inc(h.opp, N, a, d); inc(h.opp, N, b, c); inc(h.opp, N, b, d);
        h.games[a]++; h.games[b]++; h.games[c]++; h.games[d]++;
        if (m.ta != null) { inc(h.meet, T, m.ta, m.tb); h.tGames[m.ta]++; h.tGames[m.tb]++; }
      }
      for (const id of r.rest) { const i = S.ix.get(id); h.rests[i]++; h.lastRest[i] = ri; }
      for (const t of r.restTeams || []) h.tLastRest[t] = ri;
    });
    return h;
  }

  // Priority to play: owed games (rounds present x share of places - games played).
  // Equal keys = equally entitled to the remaining places.
  function playKeys(units, games, from, ri, slots) {
    const share = slots / units.length;
    return new Map(units.map(u => [u, Math.round(((ri - from(u)) * share - games[u]) * 1e6)]));
  }

  // By priority; ties: sat out last round first, then random.
  function playOrder(units, key, lastRest, ri, rand) {
    const tie = new Map(units.map(u => [u, rand()]));
    return units.slice().sort((x, y) => key.get(y) - key.get(x) ||
      (lastRest[y] === ri - 1) - (lastRest[x] === ri - 1) || tie.get(x) - tie.get(y));
  }

  function choose(n, k) { let c = 1; for (let i = 0; i < k; i++) c = c * (n - i) / (i + 1); return Math.round(c); }

  function subsets(items, k, limit, rand) {
    if (choose(items.length, k) <= limit) {
      const out = [], cur = [];
      (function rec(i) {
        if (cur.length === k) { out.push(cur.slice()); return; }
        for (let j = i; j <= items.length - (k - cur.length); j++) { cur.push(items[j]); rec(j + 1); cur.pop(); }
      })(0);
      return out;
    }
    const seen = new Set(), out = [];
    for (let t = 0; t < limit * 3 && out.length < limit; t++) {
      const sub = shuffle(items, rand).slice(0, k).sort((a, b) => a - b), id = sub.join(',');
      if (!seen.has(id)) { seen.add(id); out.push(sub); }
    }
    return out;
  }

  /* Who plays is fixed by priority except among players with equal priority at the cut:
     there every possible choice (or a large sample) is tried, and the one whose best
     arrangement is cheapest wins. On one court this is what keeps partners rotating.
     Sitting out twice in a row costs W.restAgain (soft: with 8 players on one court a hard
     rule would make the same two groups of four alternate all session). */
  function chooseAndArrange(order, key, slots, size, cost, rand, tries, restedLast) {
    if (order.length <= slots) return optimise(order.slice(0, slots), size, cost, rand, tries);
    const v = key.get(order[slots - 1]);
    const must = order.filter(u => key.get(u) > v);
    const tie = order.filter(u => key.get(u) === v);
    const options = subsets(tie, slots - must.length, 150, rand);
    if (options.length <= 1) return optimise(order.slice(0, slots), size, cost, rand, tries);
    const per = Math.min(tries, Math.max(3, Math.ceil(tries * 8 / options.length)));
    // When exactly as many sit out as play (8 players on one court), the ones sitting out
    // are forced to play together next round: price their game too. Exact, because the two
    // groups share no partners or opponents.
    const ahead = order.length === 2 * slots;
    let best = null;
    for (const sub of options) {
      const r = optimise(must.concat(sub), size, cost, rand, per);
      const inSub = new Set(r.pos);
      let total = r.cost + W.restAgain * tie.filter(u => !inSub.has(u) && restedLast(u)).length;
      if (ahead) total += optimise(order.filter(u => !inSub.has(u)), size, cost, rand, per).cost;
      if (!best || total < best.total - 1e-9) best = { pos: r.pos, cost: r.cost, total };
      if (best.total < 1e-9) break;
    }
    return best;
  }

  function pickPlayers(order, slots, S, mixed) {
    if (!mixed) return order.slice(0, slots);
    const half = slots / 2;
    const chosen = new Set([
      ...order.filter(i => S.gender[i] === 'M').slice(0, half),
      ...order.filter(i => S.gender[i] === 'F').slice(0, half),
    ]);
    for (const i of order) { if (chosen.size >= slots) break; chosen.add(i); }
    return order.filter(i => chosen.has(i));
  }

  /* Hill climbing over swaps. units are split into matches of `size` positions; positions
     2k, 2k+1 form one side (a team of players, or the two teams of a team match), so swaps
     inside one side are skipped. cost(pos, offset) prices one match. */
  function optimise(units, size, cost, rand, tries) {
    const nm = units.length / size;
    let best = null, bestCost = Infinity;
    for (let t = 0; t < tries; t++) {
      const pos = shuffle(units, rand);
      const costs = [];
      for (let k = 0; k < nm; k++) costs.push(cost(pos, k * size));
      let improved = true, guard = 0;
      while (improved && guard++ < 60) {
        improved = false;
        for (let i = 0; i < pos.length; i++) {
          for (let j = i + 1; j < pos.length; j++) {
            if ((i >> 1) === (j >> 1)) continue;
            const ki = Math.floor(i / size), kj = Math.floor(j / size);
            const before = ki === kj ? costs[ki] : costs[ki] + costs[kj];
            swap(pos, i, j);
            const ci = cost(pos, ki * size), cj = ki === kj ? 0 : cost(pos, kj * size);
            if (ci + cj < before - 1e-9) {
              costs[ki] = ci; if (ki !== kj) costs[kj] = cj; improved = true;
            } else swap(pos, i, j);
          }
        }
      }
      const total = costs.reduce((s, c) => s + c, 0);
      if (total < bestCost - 1e-9) { bestCost = total; best = pos.slice(); }
      if (bestCost < 1e-9) break;
    }
    return { pos: best, cost: bestCost };
  }

  function sameSex(S, x, y) { return !!S.gender[x] && S.gender[x] === S.gender[y]; }

  function playerCost(session, S, h) {
    const N = S.N, L = S.level;
    const wb = W.balance[session.balance == null ? 1 : session.balance] || 0;
    const ws = session.similar ? W.similar : 0;
    const mixed = !!session.mixed;
    return function (p, o) {
      const a = p[o], b = p[o + 1], c = p[o + 2], d = p[o + 3];
      const p1 = h.partner[a * N + b], p2 = h.partner[c * N + d];
      const o1 = h.opp[a * N + c], o2 = h.opp[a * N + d], o3 = h.opp[b * N + c], o4 = h.opp[b * N + d];
      let cost = W.partner * (p1 * p1 + p2 * p2) + W.opp * (o1 * o1 + o2 * o2 + o3 * o3 + o4 * o4);
      const gap = L[a] + L[b] - L[c] - L[d];
      cost += wb * gap * gap;
      if (ws) {
        const m = (L[a] + L[b] + L[c] + L[d]) / 4;
        cost += ws * ((L[a] - m) ** 2 + (L[b] - m) ** 2 + (L[c] - m) ** 2 + (L[d] - m) ** 2);
      }
      if (mixed) cost += W.mixed * (sameSex(S, a, b) + sameSex(S, c, d));
      return cost;
    };
  }

  function lastScored(session) {
    for (let i = session.rounds.length - 1; i >= 0; i--) {
      if (session.rounds[i].matches.some(m => m.sa != null || m.sb != null)) return i;
    }
    return -1;
  }

  // Mexicano: rank by standings (round 1: by level), courts take groups of four in rank
  // order; inside a group the split closest to 1+4 vs 2+3 that keeps teams mixed and new.
  function mexicanoPositions(session, S, h, playing, ri, rand) {
    let rank;
    if (ri === 0) {
      const tie = new Map(playing.map(i => [i, rand()]));
      rank = playing.slice().sort((x, y) => S.level[y] - S.level[x] || tie.get(x) - tie.get(y));
    } else {
      // Per-game form, so sitting out costs nothing; players without a game yet sit at the
      // group average instead of the bottom.
      const rows = standings(session).rows;
      const metric = r => (session.points > 0 ? r.avg : r.winRate + r.diffAvg * 1e-3);
      const playedRows = rows.filter(r => r.played);
      const mean = playedRows.length ? playedRows.reduce((s, r) => s + metric(r), 0) / playedRows.length : 0;
      const val = new Map(rows.map(r => [S.ix.get(r.id), r.played ? metric(r) : mean]));
      rank = playing.slice().sort((x, y) => (val.get(y) || 0) - (val.get(x) || 0) || S.level[y] - S.level[x]);
    }
    const N = S.N, pos = [];
    const splits = [[0, 3, 1, 2], [0, 2, 1, 3], [0, 1, 2, 3]];
    for (let g = 0; g < rank.length; g += 4) {
      const q = rank.slice(g, g + 4);
      let best = null, bestCost = Infinity;
      splits.forEach((s, k) => {
        const [a, b, c, d] = s.map(i => q[i]);
        let cost = W.pairing * k + W.partner * (h.partner[a * N + b] ** 2 + h.partner[c * N + d] ** 2);
        if (session.mixed) cost += W.mixed * (sameSex(S, a, b) + sameSex(S, c, d));
        if (cost < bestCost) { bestCost = cost; best = [a, b, c, d]; }
      });
      pos.push(...best);
    }
    return pos;
  }

  /* Fixed teams: matches come from circle-method round robins (team order shuffled by the
     seed; each circle round is a perfect matching, so following it never strands a pair).
     Each round takes the queued matches whose teams have played least, earliest first. */
  function circle(T, rand) {
    const teams = shuffle([...Array(T).keys()], rand);
    if (T % 2) teams.push(-1);
    const n = teams.length, rounds = [];
    for (let r = 0; r < n - 1; r++) {
      const round = [];
      for (let i = 0; i < n / 2; i++) {
        const x = teams[i], y = teams[n - 1 - i];
        if (x >= 0 && y >= 0) round.push(r % 2 ? [y, x] : [x, y]);
      }
      rounds.push(round);
      teams.splice(1, 0, teams.pop());
    }
    return rounds;
  }

  function planTeams(session, keep, add, seed) {
    const T = session.teams.length, rand = rng(seed);
    const m = Math.min(session.courts, Math.floor(T / 2));
    const rounds = session.rounds.slice(0, keep);
    if (!m) return rounds;
    const S = prep(session);
    const tl = session.teams.map(t => S.level[S.ix.get(t[0])] + S.level[S.ix.get(t[1])]);
    const games = new Array(T).fill(0), lastRest = new Array(T).fill(-99);
    const met = new Map(), k2 = (x, y) => Math.min(x, y) + '-' + Math.max(x, y);
    rounds.forEach((r, ri) => {
      r.matches.forEach(mt => { games[mt.ta]++; games[mt.tb]++; met.set(k2(mt.ta, mt.tb), (met.get(k2(mt.ta, mt.tb)) || 0) + 1); });
      (r.restTeams || []).forEach(t => { lastRest[t] = ri; });
    });
    let queue = [];
    const refill = () => { queue = queue.concat(...circle(T, rand)); };
    // Drop pairs already played from the first round robins.
    const owe = new Map(met);
    while (queue.length < T * (T - 1)) refill();
    queue = queue.filter(([x, y]) => {
      const c = owe.get(k2(x, y)) || 0;
      if (c > 0) { owe.set(k2(x, y), c - 1); return false; }
      return true;
    });
    for (let a = 0; a < add; a++) {
      const ri = rounds.length;
      if (queue.length < m * 4) refill();
      const order = queue.map((mt, i) => ({ mt, i,
        g: games[mt[0]] + games[mt[1]], met: met.get(k2(mt[0], mt[1])) || 0,
        rested: (lastRest[mt[0]] === ri - 1) + (lastRest[mt[1]] === ri - 1) }))
        .sort((p, q) => p.g - q.g || p.met - q.met || q.rested - p.rested || p.i - q.i);
      const used = new Set(), take = [];
      for (const c of order) {
        if (take.length === m) break;
        if (used.has(c.mt[0]) || used.has(c.mt[1])) continue;
        used.add(c.mt[0]); used.add(c.mt[1]); take.push(c);
      }
      const drop = new Set(take.map(c => c.i));
      queue = queue.filter((_, i) => !drop.has(i));
      const matches = take.map(({ mt: [x, y] }) => {
        games[x]++; games[y]++; met.set(k2(x, y), (met.get(k2(x, y)) || 0) + 1);
        return { ta: x, tb: y, a: session.teams[x].slice(), b: session.teams[y].slice(), sa: null, sb: null };
      }).sort((p, q) => tl[q.ta] + tl[q.tb] - tl[p.ta] - tl[p.tb]);
      const restTeams = [...Array(T).keys()].filter(t => !used.has(t));
      restTeams.forEach(t => { lastRest[t] = ri; });
      rounds.push({ matches, rest: restTeams.flatMap(t => session.teams[t]), restTeams });
    }
    return rounds;
  }

  /* Winners stay (one court): the pair that won the last game stays on together until it
     has played STAY_MAX games in a row, then goes off; losers always go off. Returns the
     staying pair (ids) or null when everyone is free to be picked. */
  const STAY_MAX = 2;
  const sameTeam = (t, u) => (t[0] === u[0] && t[1] === u[1]) || (t[0] === u[1] && t[1] === u[0]);

  function stayingTeam(session) {
    const rounds = session.rounds, prev = rounds[rounds.length - 1];
    const m = prev && prev.matches[0];
    if (!m || !isScored(m) || +m.sa === +m.sb) return null;
    const team = +m.sa > +m.sb ? m.a : m.b;
    let run = 0;
    for (let i = rounds.length - 1; i >= 0; i--) {
      const mm = rounds[i].matches[0];
      if (mm && (sameTeam(mm.a, team) || sameTeam(mm.b, team))) run++; else break;
    }
    if (run >= (session.stayMax || STAY_MAX)) return null;
    if (team.some(id => { const p = session.players.find(x => x.id === id); return !p || p.out; })) return null;
    return team.slice();
  }

  // The staying pair plays the two players owed the most games; among equals the pair that
  // makes the closest, freshest game (and does not make anyone wait twice in a row) wins.
  function winnersRound(session, S, h, units, key, order, ri, rand, team) {
    const fixed = team.map(id => S.ix.get(id));
    const others = order.filter(u => !fixed.includes(u));
    if (others.length < 2) return null;
    const v = key.get(others[1]);
    const must = others.filter(u => key.get(u) > v), tie = others.filter(u => key.get(u) === v);
    const options = must.length >= 2 ? [[]] : subsets(tie, 2 - must.length, 150, rand);
    const cost = playerCost(session, S, h);
    let best = null;
    for (const sub of options) {
      const pos = [fixed[0], fixed[1], ...must.slice(0, 2), ...sub].slice(0, 4);
      const inSub = new Set(pos);
      const total = cost(pos, 0) + W.restAgain * tie.filter(u => !inSub.has(u) && h.lastRest[u] === ri - 1).length;
      if (!best || total < best.total - 1e-9) best = { pos, total };
    }
    const p = best.pos;
    return {
      round: {
        matches: [{ a: [S.ids[p[0]], S.ids[p[1]]], b: [S.ids[p[2]], S.ids[p[3]]], sa: null, sb: null }],
        rest: units.filter(u => !p.includes(u)).map(u => S.ids[u]),
        stay: team.slice(),
      },
      cost: best.total,
    };
  }

  function buildRound(session, rand, tries) {
    const S = prep(session), ri = session.rounds.length, h = tally(session, S, session.rounds);
    const units = [];
    session.players.forEach((p, i) => { if (!p.out) units.push(i); });
    const slots = Math.min(session.courts, Math.floor(units.length / 4)) * 4;
    if (!slots) return null;
    const from = i => session.players[i].from || 0;
    const key = playKeys(units, h.games, from, ri, slots);
    let order = playOrder(units, key, h.lastRest, ri, rand);
    if (session.format === 'winners') {
      // Who comes on: players who were waiting first, then the losers of the last game, then
      // its winners (only when they leave after STAY_MAX games or too few are waiting).
      const prev = ri > 0 && session.rounds[ri - 1].matches[0];
      if (prev && isScored(prev) && +prev.sa !== +prev.sb) {
        const won = +prev.sa > +prev.sb ? prev.a : prev.b, lost = +prev.sa > +prev.sb ? prev.b : prev.a;
        const tier = u => (lost.includes(S.ids[u]) ? 1 : won.includes(S.ids[u]) ? 0 : 2);
        const k2 = new Map(units.map(u => [u, tier(u) * 1e12 + key.get(u)]));
        order = playOrder(units, k2, h.lastRest, ri, rand);
        const team = stayingTeam(session);
        const r = team && winnersRound(session, S, h, units, k2, order, ri, rand, team);
        if (r) return r;
        const c = chooseAndArrange(order, k2, slots, 4, playerCost(session, S, h), rand, tries,
          u => h.lastRest[u] === ri - 1);
        const p = c.pos;
        return {
          round: {
            matches: [{ a: [S.ids[p[0]], S.ids[p[1]]], b: [S.ids[p[2]], S.ids[p[3]]], sa: null, sb: null }],
            rest: units.filter(u => !p.includes(u)).map(u => S.ids[u]),
          },
          cost: c.total == null ? c.cost : c.total,
        };
      }
    }
    let pos, cost = 0;
    if (session.format === 'mexicano') {
      pos = mexicanoPositions(session, S, h, pickPlayers(order, slots, S, session.mixed), ri, rand);
    } else if (session.mixed) {
      const r = optimise(pickPlayers(order, slots, S, true), 4, playerCost(session, S, h), rand, tries);
      pos = r.pos; cost = r.cost;
    } else {
      const r = chooseAndArrange(order, key, slots, 4, playerCost(session, S, h), rand, tries,
        u => h.lastRest[u] === ri - 1);
      pos = r.pos; cost = r.total == null ? r.cost : r.total;
    }
    const playing = pos;
    const L = S.level, matches = [];
    for (let k = 0; k < pos.length; k += 4) {
      matches.push({
        a: [S.ids[pos[k]], S.ids[pos[k + 1]]], b: [S.ids[pos[k + 2]], S.ids[pos[k + 3]]],
        sa: null, sb: null, lv: L[pos[k]] + L[pos[k + 1]] + L[pos[k + 2]] + L[pos[k + 3]],
      });
    }
    if (session.format !== 'mexicano') matches.sort((m, n) => n.lv - m.lv);
    matches.forEach(m => { delete m.lv; });
    return { round: { matches, rest: units.filter(i => !playing.includes(i)).map(i => S.ids[i]) }, cost };
  }

  /* Keeps the first `keep` rounds and adds `add` new ones. Americano / teams schedules are
     built `seeds` times and the cheapest kept. */
  function planRounds(session, keep, add, seed, opts) {
    opts = opts || {};
    if (session.format === 'teams') return planTeams(session, keep, add, seed);
    const kept = session.rounds.slice(0, keep);
    const n = session.players.length;
    const tries = opts.tries || (n <= 12 ? 60 : n <= 24 ? 40 : 20);
    const seeds = session.format === 'mexicano' || session.format === 'winners' ? 1 : (opts.seeds || (n <= 12 ? 30 : n <= 24 ? 16 : 8));
    let best = null;
    for (let s = 0; s < seeds; s++) {
      const rand = rng((seed >>> 0) + s * 7919);
      const trial = Object.assign({}, session, { rounds: kept.slice() });
      let total = 0;
      for (let k = 0; k < add; k++) {
        const r = buildRound(trial, rand, tries);
        if (!r) break;
        trial.rounds.push(r.round); total += r.cost;
      }
      if (!best || total < best.total) best = { total, rounds: trial.rounds };
      if (total < 1e-9) break;
    }
    return best.rounds;
  }

  // Balanced fixed pairs: team level sums as equal as possible (and mixed if asked).
  function makeTeams(session, seed) {
    const S = prep(session), L = S.level;
    const units = [];
    session.players.forEach((p, i) => { if (!p.out) units.push(i); });
    if (units.length < 2 || units.length % 2) return null;
    const mean = units.reduce((s, i) => s + L[i], 0) / (units.length / 2);
    const cost = (p, o) => {
      const d = L[p[o]] + L[p[o + 1]] - mean;
      return d * d + (session.mixed && sameSex(S, p[o], p[o + 1]) ? W.mixed : 0);
    };
    const r = optimise(units, 2, cost, rng(seed), 40);
    const teams = [];
    for (let k = 0; k < r.pos.length; k += 2) {
      const pair = [r.pos[k], r.pos[k + 1]].sort((x, y) => L[y] - L[x]);
      teams.push(pair.map(i => S.ids[i]));
    }
    return teams.sort((x, y) => teamLevel(session, y) - teamLevel(session, x));
  }

  function teamLevel(session, team) {
    return team.reduce((s, id) => s + (+(session.players.find(p => p.id === id) || {}).level || 0), 0);
  }

  function isScored(m) { return m.sa != null && m.sb != null && m.sa !== '' && m.sb !== ''; }

  function rank(rows, session) {
    const counts = new Set(rows.map(r => r.played));
    const equal = counts.size <= 1;
    rows.forEach(r => {
      r.diff = r.pf - r.pa;
      r.avg = r.played ? r.pf / r.played : 0;
      r.winRate = r.played ? (r.won + r.drawn / 2) / r.played : 0;
      r.diffAvg = r.played ? r.diff / r.played : 0;
    });
    let by;
    if (session.format !== 'teams' && session.points > 0) {
      by = equal ? 'points' : 'average';
      rows.sort((x, y) => (equal ? y.pf - x.pf : y.avg - x.avg) || y.diff - x.diff || y.won - x.won);
    } else {
      by = equal ? 'wins' : 'win rate';
      rows.sort((x, y) => (equal ? (y.won + y.drawn / 2) - (x.won + x.drawn / 2) : y.winRate - x.winRate) ||
        (equal ? y.diff - x.diff : y.diffAvg - x.diffAvg) || y.pf - x.pf);
    }
    return { rows, by, equal };
  }

  function addResult(row, f, a) {
    row.played++; row.pf += f; row.pa += a;
    if (f > a) row.won++; else if (f < a) row.lost++; else row.drawn++;
  }

  function standings(session) {
    if (session.format === 'teams') return teamStandings(session);
    const rows = new Map(session.players.map(p => [p.id,
      { id: p.id, name: p.name, played: 0, won: 0, drawn: 0, lost: 0, pf: 0, pa: 0, out: !!p.out }]));
    for (const r of session.rounds) {
      for (const m of r.matches) {
        if (!isScored(m)) continue;
        const sa = +m.sa, sb = +m.sb;
        m.a.forEach(id => addResult(rows.get(id), sa, sb));
        m.b.forEach(id => addResult(rows.get(id), sb, sa));
      }
    }
    return rank([...rows.values()].filter(r => !(r.out && r.played === 0)), session);
  }

  function teamStandings(session) {
    const name = id => (session.players.find(p => p.id === id) || {}).name || '?';
    const rows = session.teams.map((t, i) => ({
      id: 't' + i, team: i, name: t.map(name).join(' & '), played: 0, won: 0, drawn: 0, lost: 0, pf: 0, pa: 0,
    }));
    for (const r of session.rounds) {
      for (const m of r.matches) {
        if (!isScored(m)) continue;
        addResult(rows[m.ta], +m.sa, +m.sb);
        addResult(rows[m.tb], +m.sb, +m.sa);
      }
    }
    return rank(rows, session);
  }

  function fairness(session) {
    const S = prep(session), h = tally(session, S, session.rounds), N = S.N;
    const active = [];
    session.players.forEach((p, i) => { if (!p.out) active.push(i); });
    const range = vals => vals.length ? [Math.min(...vals), Math.max(...vals)] : [0, 0];
    let repeats = 0, oppRepeats = 0, gaps = 0, gapMax = 0, matches = 0, notMixed = 0;
    for (let x = 0; x < N; x++) {
      for (let y = x + 1; y < N; y++) {
        repeats += Math.max(0, h.partner[x * N + y] - 1);
        oppRepeats += Math.max(0, h.opp[x * N + y] - 1);
      }
    }
    for (const r of session.rounds) {
      for (const m of r.matches) {
        const lv = ids => ids.reduce((s, id) => s + S.level[S.ix.get(id)], 0);
        const g = Math.abs(lv(m.a) - lv(m.b));
        gaps += g; gapMax = Math.max(gapMax, g); matches++;
        if (session.mixed) {
          for (const t of [m.a, m.b]) if (sameSex(S, S.ix.get(t[0]), S.ix.get(t[1]))) notMixed++;
        }
      }
    }
    const partners = active.map(i => active.filter(j => j !== i && h.partner[i * N + j] > 0).length);
    // Repeats no schedule can avoid: more partnerships than distinct pairs, or a player with
    // more games than possible partners.
    const n = active.length, perPlayer = active.reduce((s, i) => s + Math.max(0, h.games[i] - (n - 1)), 0) / 2;
    const minRepeats = session.format === 'teams' ? 0 : Math.max(0, matches * 2 - n * (n - 1) / 2, Math.ceil(perPlayer));
    return {
      minRepeats,
      games: range(active.map(i => h.games[i])),
      rests: range(active.map(i => h.rests[i])),
      partners: range(partners),
      repeats, oppRepeats, notMixed,
      gapAvg: matches ? gaps / matches : 0, gapMax,
    };
  }

  // What a format looks like for n players: places per round, sit-outs, the equal-games
  // cycle and the rounds needed for a full rotation / round robin.
  function roundHints(n, courts, format) {
    const teams = format === 'teams';
    const units = teams ? Math.floor(n / 2) : n;
    const size = teams ? 2 : 4;
    const per = Math.min(courts, Math.floor(units / size)) * size;
    if (!per) return null;
    const cycle = units / gcd(units, per);
    const full = teams
      ? Math.ceil(units * (units - 1) / 2 / (per / 2))
      : Math.ceil(n * (n - 1) / per);
    const target = Math.min(full, 8);
    let suggested = cycle;
    if (cycle <= 12) {
      suggested = Math.max(cycle, Math.round(target / cycle) * cycle);
    } else suggested = target;
    const chips = [];
    if (cycle <= 12) for (let r = cycle; r <= Math.max(full, 3 * cycle) && r <= 30 && chips.length < 6; r += cycle) chips.push(r);
    if (full <= 30 && !chips.includes(full)) chips.push(full);
    chips.sort((a, b) => a - b);
    return {
      units, per, rest: units - per, courtsUsed: per / size, cycle, full, suggested, chips,
      perPlayers: teams ? per * 2 : per,
    };
  }

  function scheduleText(session, title) {
    const name = id => (session.players.find(p => p.id === id) || {}).name || '?';
    const lines = [title || 'Padel games'];
    session.rounds.forEach((r, i) => {
      lines.push('', 'Round ' + (i + 1));
      r.matches.forEach((m, k) => {
        const score = isScored(m) ? '   ' + m.sa + '-' + m.sb : '';
        const court = r.matches.length > 1 ? 'Court ' + (k + 1) + ': ' : '';
        lines.push(court + m.a.map(name).join(' & ') + '  vs  ' + m.b.map(name).join(' & ') + score);
      });
      if (r.rest.length) lines.push('Waiting: ' + r.rest.map(name).join(', '));
    });
    return lines.join('\n');
  }

  const api = {
    W, STAY_MAX, stayingTeam, rng, shuffle, gcd, buildRound, planRounds, makeTeams, teamLevel, standings, fairness,
    roundHints, scheduleText, lastScored, isScored,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PadelLogic = api;
})(this);
