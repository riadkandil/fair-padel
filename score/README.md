# Courtside

A padel score keeper for the browser: one tap per point, real padel rules, every match saved,
and a ranking for your group. **No sign-in and no server**: everything is stored in the browser
(localStorage `courtside.v1`) on the device you use. Plain HTML / CSS / JS, no build step, no
dependencies. It works offline once it has been opened over http(s) (service worker), and as a
file opened directly.

Built from the public feature set of PointTap (an Android app, not released yet; see
`../../pointtap_research/SPEC.md`), with its own name, look and code, and without accounts.

Run: launch.json `padel` (http://127.0.0.1:8772/score/), or open `index.html`.
Test: `node padel/score/tests/test_score.js` (prints `TEST OK`).

## Features

- **New match**: two teams, up to two players each (tap a name chip or type one; new names
  become players), optional team name, rules, first serve (or a coin toss).
- **Rules**: at 40-40 Golden point / Star point / Advantage; one set, best of 3 or 5; sets to 6
  or 4 games; tie-break on / off; deciding set as a full set or a super tie-break to 10. The
  rules of the last match become the next default (Settings has the defaults too).
- **Live scoring**: big team cards (tap a card or +1 A / +1 B), Undo, games and sets, set
  scores, who serves (player and side), banners for deuce, golden / star point (receivers choose
  the side), set point, match point, tie-break; "Change ends" after odd games and every 6
  tie-break points. Portrait and landscape. Keyboard: A / B / Backspace. The screen stays on
  (Wake Lock) and each point vibrates (both can be turned off).
- **Never lose a match**: every point is saved at once; a reload or a closed tab resumes it.
- **Winner screen**: final score set by set, duration, Save and exit / Rematch (the other team
  serves first) / Undo last point / Share.
- **Matches**: history filtered by player; detail with momentum chart, game-by-game grid,
  Continue (unfinished matches), Rematch, Share, Delete.
- **Ranking**: podium + list by win rate, then wins, set difference, game difference; all
  time / 30 days / 7 days; minimum matches; players can be hidden from the ranking.
- **Players**: add, rename, hide, delete (their matches keep the name); player page with
  record, win rate, set / game difference, best partner, recent form, streak, partners and
  head to head.
- **English / Arabic** (full right-to-left), dark / light / auto theme.
- **Backup**: export / import a JSON file to move the data to another phone.
- Americano / Mexicano nights: link to Fair Padel (`../`), which links back here.

## Code

- `score.js`: the engine. A match is its rules + the list of points won (`'A'` / `'B'`);
  `view(rules, events)` replays it into games, sets, server, side, deuce / deciding point,
  set point / match point, change of ends, winner. Undo = drop the last point.
  Service order A1, B1, A2, B2; a tie-break uses one slot of it (first point by the player whose
  turn it is, then two each) and the next set starts with the following slot.
- `stats.js`: `summary`, `ranking`, `player` over the saved matches (only finished matches
  count).
- `i18n.js`: strings, `app.js`: UI (hash routes `#/`, `#/new`, `#/live/<id>`, `#/match/<id>`,
  `#/matches`, `#/ranking`, `#/players`, `#/player/<id>`, `#/settings`, `#/rules`).
- Match record: `{ id, created, ended, rules, teams: [{ name, players: [ids], names: [snapshot] }],
  events: [{ t, at }], status: 'live' | 'done' | 'stopped', swap }`. Only one match is live; starting
  another marks the old one unfinished.
