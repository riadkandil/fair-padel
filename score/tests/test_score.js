// node padel/score/tests/test_score.js  -> prints TEST OK
'use strict';
const assert = require('assert');
const S = require('../score.js');
const T = require('../stats.js');

const seq = str => str.replace(/\s+/g, '').split('');
const pts = (team, n) => Array(n).fill(team);
const game = team => pts(team, 4);                       // love game
const games = (team, n) => [].concat(...Array(n).fill(0).map(() => game(team)));
let checks = 0;
const eq = (a, b, msg) => { assert.deepStrictEqual(a, b, msg); checks++; };

// --- point calls
eq(S.view({}, []).labels, ['0', '0']);
eq(S.view({}, seq('A')).labels, ['15', '0']);
eq(S.view({}, seq('AAAB')).labels, ['40', '15']);
eq(S.view({}, seq('AAABBB')).labels, ['40', '40']);

// --- golden point: one deciding point at 40-40
let v = S.view({ deuce: 'golden' }, seq('AAABBB'));
eq([v.deuce, v.deciding], [1, 'golden']);
v = S.view({ deuce: 'golden' }, seq('AAABBBB'));
eq(v.games, [0, 1], 'golden point wins the game');

// --- advantage: no limit
v = S.view({ deuce: 'advantage' }, seq('AAABBBA'));
eq([v.labels, v.games], [['AD', '40'], [0, 0]]);
v = S.view({ deuce: 'advantage' }, seq('AAABBB ABABABAB'));
eq([v.labels, v.deuce, v.games], [['40', '40'], 5, [0, 0]]);
v = S.view({ deuce: 'advantage' }, seq('AAABBB ABABAB AA'));
eq(v.games, [1, 0]);

// --- star point: two advantages, then a deciding point at Deuce 3
v = S.view({ deuce: 'star' }, seq('AAABBB AB'));
eq([v.deuce, v.deciding], [2, null]);
v = S.view({ deuce: 'star' }, seq('AAABBB AB AB'));
eq([v.deuce, v.deciding], [3, 'star']);
v = S.view({ deuce: 'star' }, seq('AAABBB AB AB B'));
eq(v.games, [0, 1], 'star point wins');
v = S.view({ deuce: 'star' }, seq('AAABBB AA'));
eq(v.games, [1, 0], 'advantage converted before Deuce 3');

// --- sets: 6-4, 7-5, tie-break at 6-6
v = S.view({}, games('A', 6));
eq([v.setsWon, v.games, S.formatSets(v.sets)], [[1, 0], [0, 0], '6-0']);
let ev = [].concat(games('A', 5), games('B', 5), games('A', 1));
v = S.view({}, ev);
eq([v.games, v.setsWon], [[6, 5], [0, 0]], '6-5 is not a set');
v = S.view({}, ev.concat(game('A')));
eq(S.formatSets(v.sets), '7-5');
ev = [].concat(games('A', 5), games('B', 5), game('A'), game('B'));
v = S.view({}, ev);
eq([v.tiebreak, v.labels], [true, ['0', '0']]);
v = S.view({}, ev.concat(pts('A', 6), pts('B', 6), ['A']));
eq([v.labels, v.setsWon], [['7', '6'], [0, 0]], '7-6 does not end a tie-break');
v = S.view({}, ev.concat(pts('A', 6), pts('B', 6), ['A', 'A']));
eq([v.setsWon, S.formatSets(v.sets)], [[1, 0], '7-6(8-6)']);
v = S.view({}, ev.concat(pts('B', 2), pts('A', 7)));
eq(S.formatSets(v.sets), '7-6(7-2)', 'tie-break to 7 ends at 7-2');

// --- advantage sets (no tie-break)
v = S.view({ tiebreak: false }, [].concat(games('A', 5), games('B', 5), game('A'), game('B'), game('A')));
eq([v.games, v.tiebreak], [[7, 6], false]);

// --- match: best of 3, super tie-break, best of 1 / 5
v = S.view({}, [].concat(games('A', 6), games('B', 6), games('A', 6)));
eq([v.finished, v.winner, S.formatSets(v.sets)], [true, 'A', '6-0 0-6 6-0']);
v = S.view({}, [].concat(games('A', 6), games('A', 6)));
eq([v.finished, v.winner], [true, 'A']);
const more = S.view({}, [].concat(games('A', 6), games('A', 6), game('B')));
eq(more.count, 48, 'points after the match ends are ignored');
v = S.view({ finalSet: 'super' }, [].concat(games('A', 6), games('B', 6)));
eq([v.tiebreak, v.superTiebreak], [true, true]);
v = S.view({ finalSet: 'super' }, [].concat(games('A', 6), games('B', 6), pts('B', 9), pts('A', 9)));
eq([v.labels, v.finished], [['9', '9'], false]);
v = S.view({ finalSet: 'super' }, [].concat(games('A', 6), games('B', 6), pts('B', 9), pts('A', 11)));
eq([v.finished, v.winner, S.formatSets(v.sets)], [true, 'A', '6-0 0-6 [11-9]']);
v = S.view({ bestOf: 1 }, games('B', 6));
eq([v.finished, v.winner], [true, 'B']);
v = S.view({ bestOf: 5 }, [].concat(games('A', 6), games('A', 6)));
eq(v.finished, false);
v = S.view({ games: 4 }, games('A', 4));
eq(v.setsWon, [1, 0], 'short sets to 4');

// --- set point / match point
v = S.view({}, [].concat(games('A', 5), pts('A', 3)));
eq(v.setPoint, 'A');
v = S.view({}, [].concat(games('A', 6), games('A', 5), pts('A', 3)));
eq(v.matchPoint, 'A');
v = S.view({ deuce: 'golden' }, [].concat(games('A', 6), games('A', 5), seq('AAABBB')));
eq(v.matchPoint, 'A', 'golden point at 5-0 in set 2 is match point for A');

// --- serving: A1, B1, A2, B2; first point from the right
v = S.view({}, []);
eq([v.serving, v.serverSlot, v.side], ['A', 0, 'right']);
v = S.view({}, seq('A'));
eq(v.side, 'left');
eq([S.view({}, game('A')).serving, S.view({}, game('A')).serverSlot], ['B', 0]);
eq([S.view({}, games('A', 2)).serving, S.view({}, games('A', 2)).serverSlot], ['A', 1]);
eq([S.view({}, games('A', 3)).serving, S.view({}, games('A', 3)).serverSlot], ['B', 1]);
eq(S.view({ firstServer: 'B' }, []).serving, 'B');
// tie-break at 6-6: 12 games played -> slot 12 = A1 serves point 1, then B1 two points, then A2 ...
const tbStart = [].concat(games('A', 5), games('B', 5), game('A'), game('B'));
const srv = n => { const x = S.view({}, tbStart.concat(pts('A', n))); return x.serving + x.serverSlot; };
eq([0, 1, 2, 3, 4, 5].map(srv), ['A0', 'B0', 'B0', 'A1', 'A1', 'B1']);
// next set starts with the slot after the tie-break's first server (B1)
const after = S.view({}, tbStart.concat(pts('A', 7)));
eq([after.setsWon, after.serving + after.serverSlot], [[1, 0], 'B0']);

// --- change ends: after odd games, every 6 tie-break points
eq(S.view({}, game('A')).changeEnds, true);
eq(S.view({}, games('A', 2)).changeEnds, false);
eq(S.view({}, tbStart.concat(pts('A', 3), pts('B', 3))).changeEnds, true);

// --- game log
const log = S.gameLog({}, [].concat(games('A', 6), seq('AABBAA')));
eq(log.length, 7);
eq([log[5].games, log[5].set, log[6].games, log[6].set, log[6].points], [[6, 0], 1, [1, 0], 2, 6]);

// --- stats
const now = Date.UTC(2026, 10, 24);
const mk = (id, a, b, ev, ago, status) => ({
  id, created: now - ago * T.DAY, ended: now - ago * T.DAY, rules: {}, status: status || 'done',
  teams: [{ name: 'A', players: a }, { name: 'B', players: b }],
  events: ev.map((t, i) => ({ t, at: now - ago * T.DAY + i * 1000 })),
});
const win = t => [].concat(games(t, 6), games(t, 6));
const ms = [
  mk('m1', ['om', 'yo'], ['ka', 'ah'], win('A'), 1),
  mk('m2', ['om', 'ma'], ['no', 'yo'], win('B'), 2),
  mk('m3', ['ka', 'ah'], ['om', 'ha'], [].concat(games('A', 6), games('B', 6), games('B', 6)), 40),
  mk('m4', ['om', 'yo'], ['ka', 'ah'], games('A', 3), 0, 'live'),
];
let rk = T.ranking(ms, { now });
const row = id => rk.find(r => r.id === id);
eq([row('om').played, row('om').wins, row('om').losses, row('om').setDiff], [3, 2, 1, 1]);
eq([row('yo').played, row('yo').wins, row('yo').rate], [2, 2, 1]);
eq(rk[0].id, 'yo', 'best win rate first');
eq(row('ka').played, 2);
rk = T.ranking(ms, { now, days: 30 });
eq([row('om').played, row('ha')], [2, undefined], '30-day window drops m3');
rk = T.ranking(ms, { now, hidden: ['yo'] });
eq(row('yo'), undefined, 'hidden players are left out');
rk = T.ranking(ms, { now, minMatches: 3 });
eq(rk.map(r => r.id), ['om']);
const p = T.player(ms, 'om');
eq([p.total.played, p.form, p.streak], [3, ['W', 'L', 'W'], { kind: 'W', n: 1 }]);
eq(p.partners.find(x => x.id === 'yo'), { id: 'yo', played: 1, wins: 1, rate: 1 });
eq(p.opponents.find(x => x.id === 'ka').played, 2);
const sm = T.summary(ms[2]);
eq([sm.winner, sm.score, sm.games], ['B', '6-0 0-6 0-6', [6, 12]]);

console.log(`${checks} checks`);
console.log('TEST OK');
