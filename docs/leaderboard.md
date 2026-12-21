# Adding an online leaderboard

There is no server yet. Scores stay on the device. This is what is already in
place, and what is left to do.

## In place

- `lib/scores.ts` owns every score rule. An entry is `{ name, score, at }`,
  where `at` is the time in milliseconds.
- `board(scores, mode, period)` returns the top five for a mode over `day`,
  `week`, `month` or `all`. Weeks start on Monday, in local time.
- `withScore` keeps the entries any of those four boards still needs, so the
  save stays small.
- Each finished run is saved, even when it misses the all-time board. It uses
  the last initials entered.
- The High scores screen reads only from `board()` and has the four period
  buttons.

## Left to do

1. Pick a place to store scores. One table is enough: player id, name, mode,
   score, time. Index it by mode and time.
2. Send each run from `saveRun` in `components/PaintrisGame.tsx`. Queue it when
   the phone is offline.
3. Add a "You / Everyone" switch to the High scores screen. "Everyone" asks the
   server for the same mode and period.
4. Use one time zone (UTC) for the online day, week and month, so everyone
   shares the same board. The Daily seed uses local dates today
   (`dailySeed` in `lib/meta.ts`) and has to move to UTC too.
5. Check scores on the server. The game runs on the player's device, so a score
   can be faked. At least set a limit on points per piece and on how often a
   player can send.
6. Three initials are not unique. Use Game Center or a chosen name, and filter
   rude ones.
7. Update the privacy page and the App Store privacy answers. The app says it
   collects nothing, and that stops being true.
