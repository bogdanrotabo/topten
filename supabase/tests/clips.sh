#!/usr/bin/env bash
# The clip competition on a real Postgres: the rules, then the races.
#
#   PSQL="psql -h 127.0.0.1 -U postgres" bash supabase/tests/clips.sh
#
# scripts/test-clips.mjs runs the same rules in-process, which is enough to
# develop against. What it cannot do is hold two sessions at once, and three
# of the promises this migration makes are about exactly that: twenty
# simultaneous votes from one account are one vote, twenty accounts voting at
# once are twenty votes, and five simultaneous closings save one result.
set -euo pipefail
cd "$(dirname "$0")/../.."
PSQL=${PSQL:-psql -h 127.0.0.1 -p 5432 -U postgres}
M=supabase/migrations/0030_clip_competition.sql

echo "— the clip competition: environment and migration —"
$PSQL -v ON_ERROR_STOP=1 -q -f supabase/tests/clips/00_env.sql > /dev/null
{ echo 'begin;'; cat "$M"; echo 'commit;'; } | $PSQL -v ON_ERROR_STOP=1 -q -f - > /dev/null
# Twice: a migration that cannot be applied again cannot be retried.
{ echo 'begin;'; cat "$M"; echo 'commit;'; } | $PSQL -v ON_ERROR_STOP=1 -q -f - > /dev/null
H=supabase/migrations/0031_hardening.sql
{ echo 'begin;'; cat "$H"; echo 'commit;'; } | $PSQL -v ON_ERROR_STOP=1 -q -f - > /dev/null
{ echo 'begin;'; cat "$H"; echo 'commit;'; } | $PSQL -v ON_ERROR_STOP=1 -q -f - > /dev/null
A=supabase/migrations/20261206230000_clip_admin_accounts.sql
{ echo 'begin;'; cat "$A"; echo 'commit;'; } | $PSQL -v ON_ERROR_STOP=1 -q -f - > /dev/null
{ echo 'begin;'; cat "$A"; echo 'commit;'; } | $PSQL -v ON_ERROR_STOP=1 -q -f - > /dev/null

fail=0
echo "— the rules —"
out=$($PSQL -v ON_ERROR_STOP=1 -q -f supabase/tests/clips/10_rules.sql 2>&1) || fail=1
echo "$out" | sed 's/psql:[^ ]* NOTICE: *//' | grep '^ok\|FAILED\|ERROR' || true
echo "$out" | grep -q 'FAILED\|ERROR' && fail=1

echo "— the races —"
claims() { printf '{"sub":"00000000-0000-4000-8000-0000000000%02d","email":"player%d@example.test","role":"authenticated","session_id":"0a000000-0000-4000-8000-000000000000"}' "$1" "$1"; }
owner='{"sub":"00000000-0000-4000-8000-000000000099","email":"owner@example.test","role":"authenticated","session_id":"0a000000-0000-4000-8000-000000000000"}'
as() { $PSQL -v ON_ERROR_STOP=1 -q -tA -c "select set_config('request.jwt.claims', '$1', false); $2" | tail -1; }

# 10_rules.sql leaves edition 2 open and empty. One clip goes into it.
code=$(as "$(claims 1)" "select public.clip_submit('funniest-npc-encounter','Racer','ps5','The race clip',false,'RACEclip001',true) ->> 'code'")
as "$owner" "select public.clip_admin_moderate('$code','approved')" > /dev/null

for i in $(seq 1 20); do as "$(claims 3)" "select public.clip_vote('$code', true)" > /dev/null & done; wait
n=$($PSQL -tA -c "select count(*) from public.clip_votes v join public.entries x on x.id = v.entry_id where x.code = '$code'")
if [ "$n" = "1" ]; then echo "ok — twenty simultaneous votes from one account are one vote"; else echo "FAILED — one account, $n votes"; fail=1; fi

for i in $(seq 4 20); do as "$(claims "$i")" "select public.clip_vote('$code', true)" > /dev/null & done; wait
n=$($PSQL -tA -c "select count(*) from public.clip_votes v join public.entries x on x.id = v.entry_id where x.code = '$code'")
if [ "$n" = "18" ]; then echo "ok — seventeen more accounts at once are seventeen more votes"; else echo "FAILED — expected 18 votes, found $n"; fail=1; fi

# Votes still arriving while the edition closes: every one is either counted
# in the saved result or refused, never counted and missing.
# The close is moved to the last Sunday 20:00 Zurich that has already passed,
# worked out from the clock rather than written down: a fixed date is in the
# past only until somebody runs this before it.
$PSQL -q -c "update public.editions set
    closes_at = public.clip_sunday_close(now() - interval '7 days'),
    opens_at  = public.clip_sunday_close(now() - interval '7 days') - interval '6 days'
  where slug = 'funniest-npc-encounter'" > /dev/null
for i in $(seq 1 5); do $PSQL -q -tA -c "select public.clip_finalize_due()" > /dev/null & done
for i in $(seq 21 40); do as "$(claims 2)" "select public.clip_vote('$code', true)" > /dev/null 2>&1 & done; wait
a=$($PSQL -tA -c "select count(*) from public.clip_audit where action = 'edition.finalized' and target = 'funniest-npc-encounter'")
r=$($PSQL -tA -c "select votes from public.edition_results r join public.entries x on x.id = r.entry_id where x.code = '$code'")
v=$($PSQL -tA -c "select count(*) from public.clip_votes v join public.entries x on x.id = v.entry_id where x.code = '$code'")
if [ "$a" = "1" ]; then echo "ok — five simultaneous closings saved one result"; else echo "FAILED — $a closings recorded"; fail=1; fi
if [ "$r" = "$v" ]; then echo "ok — the saved result ($r) is every vote that exists ($v)"; else echo "FAILED — result says $r, table holds $v"; fail=1; fi
exit $fail
