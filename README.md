# TOPTEN.ONE

A weekly gameplay-clip challenge for Grand Theft Auto VI players: one challenge
a week, ten places on the board, an archive of winners. Independent fan
community, unaffiliated with Rockstar Games. Swiss made, available worldwide.

**Live:** https://topten.one · static files on GitHub Pages · Supabase
(Postgres, Auth with Google) · one Stripe Payment Link for voluntary support.

Everything about how it is built, tested and run is in
[COMPETITION.md](COMPETITION.md).

```
npm install --no-save @electric-sql/pglite sharp
node scripts/dev.mjs          # local preview on http://localhost:4180/
node scripts/test-clips.mjs   # the database rules
node scripts/build.mjs        # write the pages from the live database
node scripts/check.mjs
```

The repository used to hold two earlier products, a pay-to-rank leaderboard and
"King of the Hill". Both are closed and their pages were removed on
28 November 2026; their code is in the history before `5414ac51`, and their
listings and payments are still in the database.
