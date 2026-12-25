#!/usr/bin/env bash
set -euo pipefail
# Två grupper delar samtidigt den första gemensamma uppgiften för samma ställe
# och fält. Den andra får vänta på fältlåset, sparar ändå lokalt och skapar ett
# ärende i stället för att krascha på unikhetsvillkoret. Endast syntetiska
# fixturer; vägrar fjärrdatabaser, även staging.
#
# Därefter samma kapplöpning med pennans nya sparning (v4, #590): båda sparas,
# den senare blir den aktiva uppgiften och den första gruppen får en fråga.
race_db_url="${MATRUNDAN_RACE_DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
if [[ "$race_db_url" != postgresql://*'@127.0.0.1:'* && "$race_db_url" != postgresql://*'@localhost:'* ]]; then
  echo "Race tests require a local disposable migration database." >&2
  exit 2
fi
race_tmp="$(mktemp -d)"
user_a="57000000-0000-4000-8000-0000000000a1"
user_b="57000000-0000-4000-8000-0000000000b1"
group_a="57100000-0000-4000-8000-00000000000a"
group_b="57100000-0000-4000-8000-00000000000b"
place="57200000-0000-4000-8000-000000000001"
psql_race() { psql "$race_db_url" -X -v ON_ERROR_STOP=1 -At "$@"; }
cleanup() {
  psql_race -c "BEGIN;
    DELETE FROM public.place_improvement_candidate_events WHERE candidate_id IN (SELECT id FROM public.place_improvement_candidates WHERE place_id='$place');
    DELETE FROM public.place_maintenance_events WHERE place_id='$place';
    DELETE FROM public.place_improvement_candidates WHERE place_id='$place';
    DELETE FROM public.place_shared_facts WHERE place_id='$place';
    DELETE FROM public.group_place_practical_info_history WHERE place_id='$place';
    DELETE FROM public.activity WHERE group_id IN ('$group_a','$group_b');
    DELETE FROM public.group_places WHERE place_id='$place';
    DELETE FROM public.places WHERE id='$place';
    SELECT set_config('matrundan.allow_owner_change','on',true);
    DELETE FROM public.groups WHERE id IN ('$group_a','$group_b');
    DELETE FROM auth.users WHERE id IN ('$user_a','$user_b');
    COMMIT;" >/dev/null 2>&1 || true
  rm -rf "$race_tmp"
}
trap cleanup EXIT
cleanup
race_tmp="$(mktemp -d)"
seed() {
  psql_race -c "BEGIN;
    INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
      ('$user_a','fact-race-a@example.invalid','{}'),('$user_b','fact-race-b@example.invalid','{}');
    INSERT INTO public.groups(id,name,created_by) VALUES('$group_a','Race A','$user_a'),('$group_b','Race B','$user_b');
    INSERT INTO public.memberships(group_id,user_id,role,status) VALUES
      ('$group_a','$user_a','owner','active'),('$group_b','$user_b','owner','active');
    INSERT INTO public.places(id,name,category,added_by,address,city) VALUES('$place','Race-krogen','restaurang','$user_a','Racegatan 1','Teststad');
    INSERT INTO public.group_places(group_id,place_id,added_by) VALUES('$group_a','$place','$user_a'),('$group_b','$place','$user_b');
    COMMIT;" >/dev/null
}
seed

wait_for_hold() {
  local app="$1" attempt
  for attempt in {1..100}; do
    if [[ "$(psql_race -c "SELECT count(*) FROM pg_stat_activity WHERE application_name='$app' AND wait_event='PgSleep';")" == 1 ]]; then
      return 0
    fi
    sleep 0.02
  done
  echo "First writer never reached its transaction hold." >&2
  return 1
}

share_sql() {
  local user="$1" group="$2" site="$3" app="$4" hold="$5"
  cat <<SQL
BEGIN;
SET LOCAL application_name='$app';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '$user';
SELECT public.update_group_place_practical_info_v3(
  '$group', '$place', ARRAY['website'], '$site', NULL, NULL, NULL, ARRAY['website'], NULL, NULL
)->>'website';
SELECT pg_sleep($hold);
COMMIT;
SQL
}
share_sql "$user_a" "$group_a" "https://forst.example" matrundan_fact_race_first 1 > "$race_tmp/first.sql"
share_sql "$user_b" "$group_b" "https://andra.example" matrundan_fact_race_second 0 > "$race_tmp/second.sql"

psql_race -f "$race_tmp/first.sql" > "$race_tmp/first.log" 2>&1 &
first_pid=$!
wait_for_hold matrundan_fact_race_first
if ! psql_race -c "SET statement_timeout='10s';" -f "$race_tmp/second.sql" > "$race_tmp/second.log" 2>&1; then
  echo "Second writer failed:" >&2
  cat "$race_tmp/first.log" "$race_tmp/second.log" >&2
  exit 1
fi
wait "$first_pid"

first_outcome="$(grep -E '^(shared|local_conflict|already_known)$' "$race_tmp/first.log" | head -1)"
second_outcome="$(grep -E '^(shared|local_conflict|already_known)$' "$race_tmp/second.log" | head -1)"
facts="$(psql_race -c "SELECT count(*) FROM public.place_shared_facts WHERE place_id='$place' AND field='website' AND superseded_at IS NULL;")"
b_local="$(psql_race -c "SELECT website_override FROM public.group_places WHERE group_id='$group_b' AND place_id='$place';")"
conflicts="$(psql_race -c "SELECT count(*) FROM public.place_improvement_candidates WHERE place_id='$place' AND reason='shared_fact_conflict' AND status='open';")"

fail=0
[[ "$first_outcome" == "shared" ]] || { echo "Expected first share to succeed, got '$first_outcome'" >&2; fail=1; }
[[ "$second_outcome" == "local_conflict" ]] || { echo "Expected second share to stay local, got '$second_outcome'" >&2; fail=1; }
[[ "$facts" == "1" ]] || { echo "Expected exactly one active fact, got $facts" >&2; fail=1; }
[[ "$b_local" == "https://andra.example" ]] || { echo "Group B lost its local save: '$b_local'" >&2; fail=1; }
[[ "$conflicts" == "1" ]] || { echo "Expected one conflict item, got $conflicts" >&2; fail=1; }
if [[ "$fail" != 0 ]]; then cat "$race_tmp/first.log" "$race_tmp/second.log" >&2; exit 1; fi
echo "shared-place-fact race: ok (first=$first_outcome, second=$second_outcome, facts=$facts, conflicts=$conflicts)"

cleanup
race_tmp="$(mktemp -d)"
seed
pen_sql() {
  local user="$1" group="$2" site="$3" app="$4" hold="$5"
  cat <<SQL
BEGIN;
SET LOCAL application_name='$app';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '$user';
SELECT public.update_group_place_practical_info_v4(
  '$group', '$place', ARRAY['website'], '$site', NULL, NULL
)->>'website';
SELECT pg_sleep($hold);
COMMIT;
SQL
}
pen_sql "$user_a" "$group_a" "https://forst.example" matrundan_pen_race_first 1 > "$race_tmp/first.sql"
pen_sql "$user_b" "$group_b" "https://andra.example" matrundan_pen_race_second 0 > "$race_tmp/second.sql"
psql_race -f "$race_tmp/first.sql" > "$race_tmp/first.log" 2>&1 &
first_pid=$!
wait_for_hold matrundan_pen_race_first
if ! psql_race -c "SET statement_timeout='10s';" -f "$race_tmp/second.sql" > "$race_tmp/second.log" 2>&1; then
  echo "Second pen save failed:" >&2
  cat "$race_tmp/first.log" "$race_tmp/second.log" >&2
  exit 1
fi
wait "$first_pid"
first_outcome="$(grep -E '^(shared|local|already_known)$' "$race_tmp/first.log" | head -1)"
second_outcome="$(grep -E '^(shared|local|already_known)$' "$race_tmp/second.log" | head -1)"
facts="$(psql_race -c "SELECT string_agg(website, ',') FROM public.place_shared_facts WHERE place_id='$place' AND field='website' AND superseded_at IS NULL;")"
a_state="$(psql_race <<SQL | tail -1
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '$user_a';
SELECT concat_ws(' ', info->>'websiteOverride', info->'questions'->'website'->>'kind', info->'questions'->'website'->>'value')
FROM public.get_group_place_practical_info_v3('$group_a', '$place') AS info;
SQL
)"
expected_a="https://forst.example changed https://andra.example"
if [[ "$first_outcome" != "shared" || "$second_outcome" != "shared" \
  || "$facts" != "https://andra.example" || "$a_state" != "$expected_a" ]]; then
  echo "Unexpected pen race: first=$first_outcome second=$second_outcome active=$facts group A sees '$a_state'" >&2
  cat "$race_tmp/first.log" "$race_tmp/second.log" >&2
  exit 1
fi
echo "place-fact pen race: ok (first=$first_outcome, second=$second_outcome, group A is asked)"
