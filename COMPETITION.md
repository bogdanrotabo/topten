# TOPTEN.ONE — the weekly GTA VI clip competition

One challenge a week, ten places on the board, an archive of winners. Players
on PS5 and Xbox Series X|S enter a link to their own YouTube clip; a moderator
approves it; anyone watches; a signed-in account votes once per clip, free.
The edition closes on Sunday at 20:00 Europe/Zurich and its result is saved.

The first edition is **The Cleanest Landing**. Production starts with that one
edition and nobody in it.

Independent fan community. Unaffiliated with Rockstar Games. There is no
Rockstar API anywhere in this: a player types a name, picks a platform and
pastes a link.

**Nothing here is live until the owner does the three steps under
[Activation](#activation).** The branch changes files only; the migration has
not been applied to the production database.

---

## What was there before, and what happens to it

Hosting is unchanged: static files on GitHub Pages, Supabase behind them.

| Address | Before | Now |
|---|---|---|
| `/` | the single-page "arena" (pay to back a name) | the current edition; between editions, the winner's poster |
| `/classic/` | — | **removed on 28 Nov 2026** at the owner's request, with its three Stripe Payment Links deactivated. The arena page is in the history at `4d705da9:index.html` |
| `/vote/` `/enter/` `/archive/` `/admin/` | — | new |
| `/clip/<code>/` | — | one clip; permanent. Written as a file at the next rebuild after approval; until then `404.html` draws it |
| `/edition/<slug>/` | — | one edition and its result; permanent |
| the 72 ranking pages, `/find/`, `/back/` `/thanks/` `/claim/` `/badge/`, `/dashboard.html`, `/about.html` | paid rankings, their receipts and dashboard | **removed on 28 Nov 2026** at the owner's request, and the Stripe Payment Link they used deactivated. They answer 404. Code in the history before `5414ac51` |
| `/terms.html` `/privacy.html` | paid rankings only | rewritten for the competition, on its own template |
| `404.html` | "Nothing here" | the same, and it draws `/clip/…` and `/edition/…` addresses that have no file yet |

No redirect was added: no old address has an equivalent here.

Data: `listings`, `payments`, `site_visits` and every function of the paid
rankings are exactly as they were. Clip votes are a new table. No payment and
no earlier vote is carried over to anybody.

## The database — `supabase/migrations/0030_clip_competition.sql`

Additive: six new tables, twenty new functions, one cron job, one seeded row.

- `editions` — a check constraint refuses any closing time that is not Sunday
  20:00 Europe/Zurich. `clip_sunday_close()` computes it in Zurich wall-clock
  time, so it is 20:00 on both sides of a clock change.
- `entries` — `pending → approved | rejected | withdrawn`. Unique partial
  indexes: one live entry per player per edition, one per video, one per name.
- `clip_votes` — primary key `(entry_id, user_id)`. A double click, a retry and
  two racing requests all meet that index; one row is written.
- `edition_results` — the final order, saved once by `clip_finalize()`.
- `clip_reports`, `clip_audit` — reports, and an append-only audit trail.

RLS is on for all six with no policy, and table privileges are revoked: the
browser reaches them only through `clip_*` functions (SECURITY DEFINER, empty
`search_path`), each of which decides who is asking.

Order: valid votes, then the clip approved first, then the row id.
Closing: `clip_board()` saves the result on the first read after the close,
and `pg_cron` runs `clip_finalize_due()` every five minutes as well. Both are
idempotent. A vote holds a shared lock on the edition row and the closing takes
an exclusive one, so a vote is either in the saved result or refused.

Admin: the same gate as the existing dashboard — the address on the token is
in `admin_emails` **and** the session was made by Google.

## Hardening — `supabase/migrations/0031_hardening.sql`

After the first audit of the live site (28 Nov 2026):

- **Only a Google account enters, votes or reports.** The auth service also
  accepts email and GitHub sign-ups at its API; a trigger on `entries`,
  `clip_votes` and `clip_reports` refuses any writer whose session was not made
  by Google. It holds whatever the auth settings are.
- **Five entries per player per edition**, counting withdrawn and rejected ones.
- **The visit log** bounds every column it accepts.
- **The closed paid rankings** can no longer be called from outside: `EXECUTE`
  on their public functions is revoked from `anon` and `authenticated`.
- **The Supabase client is served from this site** (`assets/vendor/`, pinned),
  not fetched from a code host at sign-in, and the content policy no longer
  allows any script host but this one and Google's tag.
- **The page hides itself inside another site's frame.**
- **The build stops** if it cannot read the database, instead of writing the
  seeded edition over real pages.

## Sign-in

Supabase Auth, Google only (the provider the admin dashboard already uses).
Watching needs no account. `supabase-js` is loaded only for a visitor who has
a session or presses "Sign in".

## Files

| Path | What |
|---|---|
| `assets/c/app.js`, `assets/c/competition.css` | every page of the competition |
| `assets/cover/` | the edition's cover: desktop panorama, phone portrait, story backdrop, link card. `src/` holds the originals |
| `scripts/build-competition.mjs` | writes the pages; called by `scripts/build.mjs` |
| `scripts/make-cover.mjs` | cuts a cover into the sizes the page asks for |
| `scripts/dev.mjs` | local preview with a real (in-process) database |
| `scripts/test-clips.mjs`, `supabase/tests/clips/` | the rules, executed |
| `supabase/tests/clips.sh` | the same on a server, plus the races; runs in CI |

The cover is an original illustration generated for this edition (Figma AI,
file "TOPTEN.ONE — The Cleanest Landing cover art" in the owner's drafts).
A new edition needs `assets/cover/src/<name>-wide.png` and `-tall.png`, then
`node scripts/make-cover.mjs <name> "Edition Title"`, and `cover: <name>`.

## Local preview

```
npm install --no-save @electric-sql/pglite sharp
node scripts/dev.mjs
```

http://localhost:4180/ — the yellow bar switches the test player and the
scenario (`populated`, `empty`, `winner`, `next`). Every seeded row is marked
`is_test`; thumbnails are crops of the cover because the video ids are fake.
None of it can reach production.

```
node scripts/test-clips.mjs      # 75 rules on an in-process Postgres
```

## Activation

In this order. Step 1 before step 3, or the front page has no board to read.

1. **Supabase → Authentication → URL configuration.** Site URL
   `https://topten.one`; add `https://topten.one/**` to the redirect list.
   (If it is missing, sign-in still works: the visitor comes back to the front
   page and is sent on to where they were.)
2. **Apply `0030_clip_competition.sql`** to project `iezclmijwrtjibgflfqj`
   (SQL editor, or the Supabase connector's `apply_migration`). It seeds
   edition 1, which opens at that moment and closes on the first Sunday 20:00
   Zurich at least five days later. Check: `select public.clip_board(null);`
   returns the edition with `"entries": []`. To choose other dates first,
   edit the `insert` at the bottom of the file, or change them afterwards on
   `/admin/` → Editions.
3. **Merge `feat/gta-vi-clip-competition` into `main`.** GitHub Pages deploys;
   the rebuild workflow (now hourly) rewrites the pages from the database.

Then, on the live site: open `/`, sign in, open `/admin/`.

## Going back

- **The site only:** `git revert -m 1 <merge commit>` and push. The arena is
  the front page again within a deploy; the database can stay as it is.
- **The database too:** the block at the bottom of the migration (drops the
  six tables, the functions and the cron job). It deletes entries and votes.
- Nothing in the old product was changed, so there is nothing of it to restore.

## What is still the owner's call

- The competition sections of `terms.html` and `privacy.html` are a draft.
- Next challenges on the front page ("Funniest NPC Encounter", "Best Night
  Drive", "Closest Finish") are a teaser; each needs scheduling on `/admin/`.
