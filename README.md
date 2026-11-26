# Fair Padel

A small web app that makes fair padel games for any number of players on one court, best of 3 sets. It has no build step and
no dependencies. Everything is saved in the browser (localStorage) on the device you use.

Open `index.html` directly, or serve the folder:
`python -m http.server 8772 --directory padel`, then go to http://127.0.0.1:8772.

## Use

1. **Players**: add your group once, with a level from 1 (beginner) to 10 (strongest). M / F is only
   needed for mixed doubles. Each time you play, tick who is there. To add many at once, paste a
   list (`Sara 7 F`, `Omar, 4.5, M`).
2. **Games**: pick a format and the number of rounds. The summary tells you how many play and wait
   each round, and which round counts give everyone the same number of games.
   - **Americano**: you get a new partner every round.
   - **Mexicano**: round 1 is set by level. After that each round comes from the standings
     (1st + 4th vs 2nd + 3rd on each court).
   - **Winners stay**: the winning pair stays on together for the next game, 2 games in a row at
     most, then goes off. Losers go off at once. The free places go to the players waiting
     longest (fewest games), with new partners where possible; losers or winners only come
     straight back when too few people are waiting. Each game is made when you tap the result
     of the one before (changing that result remakes the next game while it has none).
   - **Fixed teams**: balanced pairs play a round robin.
3. After each match tap 2–0 or 2–1 on the team that won (tap again to clear). **Standings** ranks by
   wins, then set difference, then sets won; by share of matches won while some have played more.

Changes during a session:
- Tap two names in an unscored round to swap them.
- **Players** lets people leave or join mid-session.
- **Reshuffle unplayed** rebuilds every round after the last scored one.
- **Copy / Share schedule** gives a plain-text version for a group chat.

## Fairness rules (`logic.js`)

1. **Sitting out**: the player owed the most games plays next. Someone who sat out last round plays
   before someone who did not. Games per player never differ by more than one, and they are exactly
   equal after every *cycle* of rounds (players / gcd(players, places)).
2. **Partners**: a repeat partnership costs 300 x count², so everyone partners everyone before anyone
   repeats. Repeats that no schedule can avoid are reported as such.
3. **Opponents**: a repeat costs 30 x count². Waiting two rounds in a row costs 40 (only among
   players with equal priority).
4. **Level balance**: (team level gap)² x 0 / 4 / 25 (off / normal / strict). There is an optional
   "similar levels on each court" setting.
5. **Mixed doubles**: a team that is not one man + one woman costs 2000.

Players with equal priority at the cut are all tried as the group that plays (every combination,
or a sample of 150), each arranged by hill climbing on swaps. With exactly as many waiting as
playing (8 players), the forced next game of those waiting is priced too. The whole schedule is
built with several seeds and the cheapest is kept. Fixed teams follow circle-method round robins.
The logic still supports more courts (`session.courts`); the UI fixes it at 1 (`COURTS`).

Tests: `node padel/tests/test_logic.js` (prints `TEST OK`).
