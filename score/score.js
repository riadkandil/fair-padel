/* Courtside - padel scoring engine (pure, no DOM).
 *
 * A match is its rules + the list of points won ('A' or 'B'). Everything else (games, sets,
 * server, side, deuce state, winner) is derived by replaying that list, so Undo is just
 * "drop the last point".
 *
 * Rules (official FIP options, see README):
 *   deuce     'golden'    one deciding point at the first 40-40
 *             'star'      up to two advantages, deciding point at Deuce 3
 *             'advantage' win by two, no limit
 *   bestOf    1 | 3 | 5 sets
 *   games     games per set (6, or 4 for short sets); 2-game lead, tie-break at games-all
 *   tiebreak  false = advantage sets (no tie-break)
 *   finalSet  'set' | 'super' (deciding set = super tie-break to 10)
 *   firstServer 'A' | 'B'
 *
 * Service order: A1, B1, A2, B2 ... one game each. A tie-break takes one slot of that order:
 * its first point is served by the player whose turn it is, then two points each; the next
 * set starts with the following slot.
 */
(function (root) {
  'use strict';

  const DEFAULT_RULES = { deuce: 'golden', bestOf: 3, games: 6, tiebreak: true, finalSet: 'set', firstServer: 'A' };
  const CALL = ['0', '15', '30', '40'];

  const rulesOf = r => Object.assign({}, DEFAULT_RULES, r || {});
  const other = t => (t === 'A' ? 'B' : 'A');
  const ix = t => (t === 'A' ? 0 : 1);

  // Does the side with p points (opponent q) win the game?
  function gameWon(p, q, deuce) {
    if (p < 4) return false;
    if (p - q >= 2) return true;
    if (deuce === 'golden') return q >= 3 && p > q;      // 4-3 = the golden point
    if (deuce === 'star') return q >= 5 && p > q;        // 6-5 = the star point after Deuce 3
    return false;
  }

  function initial(rulesIn) {
    const r = rulesOf(rulesIn);
    return {
      r, need: Math.floor(r.bestOf / 2) + 1,
      sets: [], setsWon: [0, 0], games: [0, 0], points: [0, 0],
      tb: false, superTb: false, rot: 0, tbRot: 0,
      finished: false, winner: null, changeEnds: false, n: 0,
      gamesPlayed: [0, 0],
    };
  }

  function startSet(s) {
    s.games = [0, 0]; s.points = [0, 0]; s.tb = false; s.superTb = false;
    if (s.r.finalSet === 'super' && s.need > 1 && s.setsWon[0] === s.need - 1 && s.setsWon[1] === s.need - 1) {
      s.tb = true; s.superTb = true; s.tbRot = s.rot;
    }
  }

  function finishSet(s, i, games, tb) {
    s.sets.push({ g: games, tb: tb || null, super: !!s.superTb });
    s.setsWon[i]++;
    s.changeEnds = (games[0] + games[1]) % 2 === 1;
    if (s.setsWon[i] >= s.need) {
      s.finished = true; s.winner = i === 0 ? 'A' : 'B';
      s.points = [0, 0]; s.games = [0, 0]; s.tb = false; s.superTb = false;
    } else {
      startSet(s);
    }
  }

  // Apply one point (mutates s).
  function apply(s, team) {
    if (s.finished) return s;
    const i = ix(team), j = 1 - i;
    s.n++; s.changeEnds = false;
    s.points[i]++;
    if (s.tb) {
      const target = s.superTb ? 10 : 7;
      if (s.points[i] >= target && s.points[i] - s.points[j] >= 2) {
        const g = s.superTb ? (i === 0 ? [1, 0] : [0, 1]) : s.games.slice();
        if (!s.superTb) g[i]++;
        s.gamesPlayed[i]++;
        s.rot = s.tbRot + 1;
        finishSet(s, i, g, s.points.slice());
      } else if ((s.points[0] + s.points[1]) % 6 === 0) {
        s.changeEnds = true;
      }
      return s;
    }
    if (gameWon(s.points[i], s.points[j], s.r.deuce)) {
      s.points = [0, 0]; s.games[i]++; s.gamesPlayed[i]++; s.rot++;
      const G = s.r.games, gi = s.games[i], gj = s.games[j];
      if (gi >= G && gi - gj >= 2) {
        finishSet(s, i, s.games.slice(), null);
      } else if (s.r.tiebreak && gi === G && gj === G) {
        s.tb = true; s.tbRot = s.rot;
      } else if ((gi + gj) % 2 === 1) {
        s.changeEnds = true;
      }
    }
    return s;
  }

  function replay(rules, events) {
    const s = initial(rules);
    for (const e of events || []) apply(s, typeof e === 'string' ? e : e.t);
    return s;
  }

  const clone = s => JSON.parse(JSON.stringify(s));

  function pointLabels(s) {
    const [a, b] = s.points;
    if (s.tb) return [String(a), String(b)];
    if (a >= 3 && b >= 3) {
      if (a === b) return ['40', '40'];
      return a > b ? ['AD', '40'] : ['40', 'AD'];
    }
    return [CALL[Math.min(a, 3)], CALL[Math.min(b, 3)]];
  }

  // Everything the scoreboard needs.
  function view(rules, events) {
    const s = replay(rules, events);
    const [a, b] = s.points;
    const k = a + b;
    const rot = s.tb ? s.tbRot + Math.floor((k + 1) / 2) : s.rot;
    const first = s.r.firstServer === 'B' ? 'B' : 'A';
    const v = {
      rules: s.r, sets: s.sets, setsWon: s.setsWon.slice(), games: s.games.slice(), points: s.points.slice(),
      labels: pointLabels(s), tiebreak: s.tb, superTiebreak: s.superTb,
      finished: s.finished, winner: s.winner, changeEnds: s.changeEnds, count: s.n,
      serving: s.finished ? null : (rot % 2 === 0 ? first : other(first)),
      serverSlot: Math.floor(rot / 2) % 2,           // 0 = first player of the serving team, 1 = second
      side: k % 2 === 0 ? 'right' : 'left',          // server serves from this side
      deuce: 0, deciding: null, setPoint: null, matchPoint: null,
      gamesTotal: s.gamesPlayed.slice(),
    };
    if (!s.tb && !s.finished && a >= 3 && b >= 3 && a === b) {
      v.deuce = a - 2;
      if (s.r.deuce === 'golden') v.deciding = 'golden';
      else if (s.r.deuce === 'star' && v.deuce >= 3) v.deciding = 'star';
    }
    if (!s.finished) {
      for (const t of ['A', 'B']) {
        const nx = apply(clone(s), t);
        if (nx.finished) v.matchPoint = v.matchPoint ? 'both' : t;
        else if (nx.sets.length > s.sets.length) v.setPoint = v.setPoint ? 'both' : t;
      }
    }
    return v;
  }

  // "6-3 7-6(7-4) [10-8]" from team A's side (tie-break points in brackets).
  function formatSets(sets, current) {
    const parts = (sets || []).map(st => {
      if (st.super && st.tb) return `[${st.tb[0]}-${st.tb[1]}]`;
      let t = `${st.g[0]}-${st.g[1]}`;
      if (st.tb) t += `(${st.tb[0]}-${st.tb[1]})`;
      return t;
    });
    if (current && (current.games[0] || current.games[1] || current.points[0] || current.points[1]) && !current.finished) {
      parts.push(current.superTiebreak ? `[${current.points[0]}-${current.points[1]}]` : `${current.games[0]}-${current.games[1]}`);
    }
    return parts.join(' ');
  }

  // One row per game (for the match timeline): { set, games: [a, b], winner, tb, points }.
  function gameLog(rules, events) {
    const s = initial(rules);
    const out = [];
    let pts = 0;
    for (const e of events || []) {
      const t = typeof e === 'string' ? e : e.t;
      const before = { sets: s.sets.length, g: s.gamesPlayed[0] + s.gamesPlayed[1], tb: s.tb, sup: s.superTb };
      apply(s, t);
      pts++;
      if (s.gamesPlayed[0] + s.gamesPlayed[1] > before.g) {
        const st = s.sets.length > before.sets ? s.sets[s.sets.length - 1] : null;
        out.push({
          set: before.sets + 1,
          games: st ? st.g.slice() : s.games.slice(),
          winner: t, tb: before.tb, super: before.sup, points: pts,
          tbScore: st && st.tb ? st.tb.slice() : null,
        });
        pts = 0;
      }
    }
    return out;
  }

  const api = { DEFAULT_RULES, rulesOf, gameWon, initial, apply, replay, view, formatSets, gameLog, pointLabels, other };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CourtScore = api;
})(typeof window !== 'undefined' ? window : globalThis);
