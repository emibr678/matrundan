#!/usr/bin/env bash
set -euo pipefail
# Issue #577: två medlemmar väljer samtidigt Typ av upplevelse för samma ställe.
# Den andra väntar på radlåset, skriver inte över och får tillbaka den första
# typen. Endast syntetiska fixturer; vägrar fjärrdatabaser, även staging.
race_db_url="${MATRUNDAN_RACE_DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
if [[ "$race_db_url" != postgresql://*'@127.0.0.1:'* && "$race_db_url" != postgresql://*'@localhost:'* ]]; then
  echo "Race tests require a local disposable migration database." >&2
  exit 2
fi
user_a="57730000-0000-4000-8000-0000000000a1"
user_b="57730000-0000-4000-8000-0000000000b1"
group="57740000-0000-4000-8000-00000000000a"
place="57750000-0000-4000-8000-000000000001"
psql_race() { psql "$race_db_url" -X -v ON_ERROR_STOP=1 -At "$@"; }
race_tmp=""
cleanup() {
  psql_race -c "BEGIN;
    DELETE FROM public.group_places WHERE place_id='$place';
    DELETE FROM public.places WHERE id='$place';
    SELECT set_config('matrundan.allow_owner_change','on',true);
    DELETE FROM public.groups WHERE id='$group';
    DELETE FROM auth.users WHERE id IN ('$user_a','$user_b');
    COMMIT;" >/dev/null 2>&1 || true
  if [[ -n "$race_tmp" ]]; then rm -rf "$race_tmp"; fi
}
trap cleanup EXIT
cleanup
race_tmp="$(mktemp -d)"
psql_race -c "BEGIN;
  INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
    ('$user_a','occasion-race-a@example.invalid','{}'),('$user_b','occasion-race-b@example.invalid','{}');
  INSERT INTO public.groups(id,name,created_by) VALUES('$group','Race','$user_a');
  INSERT INTO public.memberships(group_id,user_id,role,status) VALUES
    ('$group','$user_a','owner','active'),('$group','$user_b','member','active');
  INSERT INTO public.places(id,name,category,added_by,address,city) VALUES('$place','Race-krogen','restaurang','$user_a','Racegatan 1','Teststad');
  INSERT INTO public.group_places(group_id,place_id,added_by,occasions) VALUES('$group','$place','$user_a','{}');
  COMMIT;" >/dev/null

choose_sql() {
  local user="$1" occasions="$2" app="$3" hold="$4"
  cat <<SQL
BEGIN;
SET LOCAL application_name='$app';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '$user';
SELECT array_to_string(public.set_group_place_occasions_if_missing_v1('$group', '$place', $occasions), ',');
SELECT pg_sleep($hold);
COMMIT;
SQL
}
choose_sql "$user_a" "ARRAY['middag']" matrundan_occasion_race_first 1 > "$race_tmp/first.sql"
choose_sql "$user_b" "ARRAY['snabbt','avslappnat']" matrundan_occasion_race_second 0 > "$race_tmp/second.sql"

psql_race -f "$race_tmp/first.sql" > "$race_tmp/first.log" 2>&1 &
first_pid=$!
observed=0
for _ in {1..100}; do
  if [[ "$(psql_race -c "SELECT count(*) FROM pg_stat_activity WHERE application_name='matrundan_occasion_race_first' AND wait_event='PgSleep';")" == 1 ]]; then observed=1; break; fi
  sleep 0.02
done
if [[ "$observed" != 1 ]]; then echo "First chooser never reached its transaction hold." >&2; exit 1; fi
if ! psql_race -c "SET statement_timeout='10s';" -f "$race_tmp/second.sql" > "$race_tmp/second.log" 2>&1; then
  echo "Second chooser failed:" >&2
  cat "$race_tmp/first.log" "$race_tmp/second.log" >&2
  exit 1
fi
wait "$first_pid"

first_result="$(grep -E '^[a-z,]+$' "$race_tmp/first.log" | head -1)"
second_result="$(grep -E '^[a-z,]+$' "$race_tmp/second.log" | head -1)"
stored="$(psql_race -c "SELECT array_to_string(occasions, ',') FROM public.group_places WHERE group_id='$group' AND place_id='$place';")"

fail=0
[[ "$first_result" == "middag" ]] || { echo "Expected first choice to apply, got '$first_result'" >&2; fail=1; }
[[ "$second_result" == "middag" ]] || { echo "Expected second chooser to get the first choice back, got '$second_result'" >&2; fail=1; }
[[ "$stored" == "middag" ]] || { echo "Expected the first choice to be stored, got '$stored'" >&2; fail=1; }
if [[ "$fail" != 0 ]]; then cat "$race_tmp/first.log" "$race_tmp/second.log" >&2; exit 1; fi
echo "occasion-classification race: ok (first=$first_result, second=$second_result, stored=$stored)"
