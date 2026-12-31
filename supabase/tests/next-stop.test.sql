BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
\ir helpers/fixtures.psql

SELECT plan(38);

-- Nästa stopp. Medlemmar föreslår upp till fem ställen. Det första förslaget
-- blir gruppens nästa stopp och senare förslag tar inte över. Var och en kan
-- markera Jag vill hit på flera förslag. När nästa stopp är valt kan gruppen
-- lägga till en dag, utan klockslag, och var och en svarar om dagen passar.
-- Ett nytt nästa stopp behåller dagen och svaren, en ny dag nollställer
-- svaren men inte Jag vill hit.

SELECT pg_temp.create_user('anna');
SELECT pg_temp.create_user('bertil');
SELECT pg_temp.create_user('cecilia');
SELECT pg_temp.create_user('david');
SELECT pg_temp.create_user('erik');
SELECT pg_temp.create_group('Vännerna', 'anna', ARRAY['bertil', 'cecilia', 'erik']);
SELECT pg_temp.create_group('Grannarna', 'david');
SELECT pg_temp.create_group('Tomma', 'anna');
SELECT pg_temp.create_place('Pizzerian', 'Vännerna', ARRAY['snabbt']);
SELECT pg_temp.create_place('Bistron', 'Vännerna', ARRAY['middag']);
SELECT pg_temp.create_place('Kaféet', 'Vännerna', ARRAY['snabbt']);
SELECT pg_temp.create_place('Baren', 'Vännerna', ARRAY['snabbt']);
SELECT pg_temp.create_place('Krogen', 'Vännerna', ARRAY['middag']);
SELECT pg_temp.create_place('Sushin', 'Vännerna', ARRAY['snabbt']);
SELECT pg_temp.create_place('Bageriet', 'Grannarna', ARRAY['snabbt']);

CREATE FUNCTION pg_temp.proposal(_group text, _place text)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT id FROM public.next_stop_place_proposals
  WHERE group_id = pg_temp.uid(_group) AND place_id = pg_temp.uid(_place)
$$;

CREATE FUNCTION pg_temp.next_stop(_group text)
RETURNS jsonb
LANGUAGE sql
AS $$ SELECT public.get_group_app_state_v5o(pg_temp.uid(_group)) -> 'nextStop' $$;

CREATE FUNCTION pg_temp.selected(_group text)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT p.name FROM public.group_next_place n JOIN public.places p ON p.id = n.place_id
  WHERE n.group_id = pg_temp.uid(_group)
$$;

CREATE FUNCTION pg_temp.day_answers(_group text)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT COALESCE(jsonb_agg(r -> 'response' ORDER BY r ->> 'memberId'), '[]'::jsonb)
  FROM jsonb_array_elements(
    public.get_group_app_state_v5o(pg_temp.uid(_group)) -> 'nextStopDateProposal' -> 'responses') AS r
$$;

CREATE FUNCTION pg_temp.supporters(_group text, _place text)
RETURNS int
LANGUAGE sql
AS $$
  SELECT jsonb_array_length(p -> 'supports')
  FROM jsonb_array_elements(pg_temp.next_stop(_group) -> 'proposals') AS p
  WHERE p ->> 'placeId' = pg_temp.uid(_place)::text
$$;

-- Förslag
SELECT pg_temp.act_as('david');
SELECT throws_ok(
  format('SELECT public.propose_next_stop_place_v2(%L, %L)', pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian')),
  'P0001', 'Du är inte aktiv medlem i gruppen',
  'den som inte är medlem kan inte föreslå'
);

SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  format('SELECT public.propose_next_stop_place_v2(%L, %L)', pg_temp.uid('Vännerna'), pg_temp.uid('Bageriet')),
  'P0001', 'Matstället finns inte i gruppens aktiva lista',
  'ett ställe utanför gruppens lista kan inte föreslås'
);

SELECT public.propose_next_stop_place_v2(pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'));
SELECT pg_temp.act_as('cecilia');
SELECT public.propose_next_stop_place_v2(pg_temp.uid('Vännerna'), pg_temp.uid('Bistron'));
SELECT is(pg_temp.selected('Vännerna'), 'Pizzerian', 'det första förslaget blir nästa stopp och senare förslag tar inte över');

CREATE FUNCTION pg_temp.bistro_comment() RETURNS text LANGUAGE sql AS $$
  SELECT p ->> 'comment' FROM jsonb_array_elements(pg_temp.next_stop('Vännerna') -> 'proposals') p
  WHERE p ->> 'placeId' = pg_temp.uid('Bistron')::text
$$;

SELECT ok(NOT has_function_privilege('anon', 'public.set_next_stop_proposal_comment_v1(uuid,uuid,text)', 'EXECUTE'),
  'anonyma kan inte skriva kommentarer');
SELECT is(pg_temp.bistro_comment(), NULL::text, 'förslag kräver ingen kommentar');
SELECT public.set_next_stop_proposal_comment_v1(pg_temp.uid('Vännerna'), pg_temp.proposal('Vännerna','Bistron'), '  Testa pastan! ');
SELECT is(pg_temp.bistro_comment(), 'Testa pastan!', 'förslagsgivaren kan kommentera');
SELECT throws_ok(
  format('SELECT public.set_next_stop_proposal_comment_v1(%L,%L,%L)', pg_temp.uid('Vännerna'), pg_temp.proposal('Vännerna','Bistron'), repeat('x',281)),
  'P0001','Kommentaren får ha högst 280 tecken','för lång kommentar nekas');
SELECT public.set_next_stop_proposal_comment_v1(pg_temp.uid('Vännerna'), pg_temp.proposal('Vännerna','Bistron'), ' ');
SELECT is(pg_temp.bistro_comment(), NULL::text, 'tom text tar bort kommentaren');
SELECT public.set_next_stop_proposal_comment_v1(pg_temp.uid('Vännerna'), pg_temp.proposal('Vännerna','Bistron'), 'Pasta');
SELECT public.set_next_stop_proposal_comment_v1(pg_temp.uid('Vännerna'), pg_temp.proposal('Vännerna','Bistron'), 'Pasta på fredag?');
SELECT pg_temp.act_as('anna');
SELECT throws_ok(
  format('SELECT public.set_next_stop_proposal_comment_v1(%L,%L,%L)', pg_temp.uid('Vännerna'), pg_temp.proposal('Vännerna','Bistron'), ''),
  'P0001','Du kan bara ändra kommentaren på ditt eget aktiva förslag','inte ens ägaren får radera någon annans kommentar');
SELECT throws_ok(
  format('SELECT public.set_next_stop_proposal_comment_v1(%L,%L,%L)', pg_temp.uid('Tomma'), pg_temp.proposal('Vännerna','Bistron'), 'test'),
  'P0001','Du kan bara ändra kommentaren på ditt eget aktiva förslag','fel grupp nekas');
SELECT pg_temp.act_as('cecilia');
SELECT public.propose_next_stop_place_v2(pg_temp.uid('Vännerna'), pg_temp.uid('Kaféet'));
SELECT public.propose_next_stop_place_v2(pg_temp.uid('Vännerna'), pg_temp.uid('Baren'));
SELECT public.propose_next_stop_place_v2(pg_temp.uid('Vännerna'), pg_temp.uid('Krogen'));
SELECT throws_ok(
  format('SELECT public.propose_next_stop_place_v2(%L, %L)', pg_temp.uid('Vännerna'), pg_temp.uid('Sushin')),
  'P0001', 'Ni har redan fem ställen på förslag. Ta bort ett innan ni lägger till ett nytt.',
  'högst fem ställen kan vara på förslag'
);
SELECT is(
  public.propose_next_stop_place_v2(pg_temp.uid('Vännerna'), pg_temp.uid('Bistron')),
  pg_temp.proposal('Vännerna', 'Bistron'),
  'samma ställe kan inte föreslås två gånger'
);

-- Förslagen läggs till i ordning, i testet med olika tider.
SELECT pg_temp.act_as_admin();
UPDATE public.next_stop_place_proposals pr
SET created_at = now() - make_interval(mins => 10 - array_position(
  ARRAY['Pizzerian', 'Bistron', 'Kaféet', 'Baren', 'Krogen'], p.name))
FROM public.places p WHERE p.id = pr.place_id;
SELECT pg_temp.act_as('cecilia');

-- Jag vill hit
SELECT public.set_next_stop_place_support_v2(pg_temp.uid('Vännerna'), pg_temp.proposal('Vännerna', 'Pizzerian'), true);
SELECT public.set_next_stop_place_support_v2(pg_temp.uid('Vännerna'), pg_temp.proposal('Vännerna', 'Bistron'), true);
SELECT pg_temp.act_as('erik');
SELECT public.set_next_stop_place_support_v2(pg_temp.uid('Vännerna'), pg_temp.proposal('Vännerna', 'Bistron'), true);
SELECT is(
  jsonb_build_array(pg_temp.supporters('Vännerna', 'Pizzerian'), pg_temp.supporters('Vännerna', 'Bistron')),
  '[1, 2]'::jsonb,
  'Jag vill hit kan markeras på flera förslag och skiljer sig från vilket som är nästa stopp'
);
SELECT public.set_next_stop_place_support_v2(pg_temp.uid('Vännerna'), pg_temp.proposal('Vännerna', 'Bistron'), false);
SELECT is(pg_temp.supporters('Vännerna', 'Bistron'), 1, 'Jag vill hit kan tas tillbaka');

SELECT pg_temp.act_as('david');
SELECT throws_ok(
  format('SELECT public.set_next_stop_place_support_v2(%L, %L, true)', pg_temp.uid('Grannarna'), pg_temp.proposal('Vännerna', 'Pizzerian')),
  'P0001', 'Förslaget är inte längre aktivt',
  'en annan grupps förslag kan inte markeras'
);

SELECT pg_temp.act_as('erik');
SELECT public.set_next_stop_place_support_v2(pg_temp.uid('Vännerna'), pg_temp.proposal('Vännerna', 'Pizzerian'), true);
SELECT pg_temp.act_as_admin();
UPDATE public.memberships SET status = 'left', left_at = now()
WHERE group_id = pg_temp.uid('Vännerna') AND user_id = pg_temp.uid('erik');
SELECT pg_temp.act_as('anna');
SELECT is(pg_temp.supporters('Vännerna', 'Pizzerian'), 1, 'en tidigare medlems Jag vill hit visas inte');

-- Dag
SELECT throws_ok(
  format('SELECT public.set_next_stop_schedule_v2(%L, %L::date, %L::time)', pg_temp.uid('Vännerna'), current_date + 7, '18:00'),
  'P0001', 'Nästa stopp använder bara dag, inte klockslag',
  'ett klockslag kan inte sparas'
);
SELECT throws_ok(
  format('SELECT public.set_next_stop_schedule_v2(%L, %L::date)', pg_temp.uid('Vännerna'), current_date - 7),
  'P0001', 'Dagen kan inte ligga i det förflutna',
  'en dag i det förflutna kan inte väljas'
);
SELECT throws_ok(
  format('SELECT public.set_next_stop_schedule_v2(%L, %L::date)', pg_temp.uid('Tomma'), current_date + 7),
  'P0001', 'Välj nästa stopp innan ni lägger till en dag',
  'en dag kräver ett nästa stopp'
);
SELECT throws_ok(
  format('SELECT public.set_next_stop_day_response_v2(%L, %L)', pg_temp.uid('Vännerna'), 'can'),
  'P0001', 'Lägg till en dag för nästa stopp först',
  'ingen kan svara innan det finns en dag'
);
SELECT throws_ok(
  format('SELECT public.set_next_stop_schedule_v2(%L, %L::date, NULL, %s)', pg_temp.uid('Vännerna'), current_date + 7,
         (pg_temp.next_stop('Vännerna') ->> 'revision')::bigint - 1),
  'P0001', 'Planeringen ändrades nyss av någon annan. Ladda om och försök igen.',
  'en ändring som bygger på en gammal planering avvisas'
);

SELECT public.set_next_stop_schedule_v2(pg_temp.uid('Vännerna'), current_date + 7);
SELECT throws_ok(
  format('SELECT public.set_next_stop_day_response_v2(%L, %L)', pg_temp.uid('Vännerna'), 'maybe'),
  'P0001', 'Ogiltigt svar',
  'dagsvaret är antingen passar eller passar inte'
);
SELECT public.set_next_stop_day_response_v2(pg_temp.uid('Vännerna'), 'can');
SELECT pg_temp.act_as('bertil');
SELECT public.set_next_stop_day_response_v2(pg_temp.uid('Vännerna'), 'cannot');
SELECT is(pg_temp.day_answers('Vännerna'), '["fits", "not_fits"]'::jsonb, 'medlemmarna kan svara om dagen passar');

SELECT public.set_next_stop_day_response_v2(pg_temp.uid('Vännerna'));
SELECT is(pg_temp.day_answers('Vännerna'), '["fits"]'::jsonb, 'ett svar kan tas bort');
SELECT public.set_next_stop_day_response_v2(pg_temp.uid('Vännerna'), 'cannot');

-- Byte av nästa stopp behåller dag, svar och Jag vill hit.
SELECT pg_temp.act_as('anna');
SELECT public.select_next_stop_place_v2(pg_temp.uid('Vännerna'), pg_temp.proposal('Vännerna', 'Bistron'));
SELECT is(
  jsonb_build_array(pg_temp.selected('Vännerna'), pg_temp.next_stop('Vännerna') ->> 'plannedDate',
    pg_temp.day_answers('Vännerna'), pg_temp.supporters('Vännerna', 'Pizzerian')),
  jsonb_build_array('Bistron', (current_date + 7)::text, '["fits", "not_fits"]'::jsonb, 1),
  'ett nytt nästa stopp behåller dagen, svaren och Jag vill hit'
);

SELECT is(pg_temp.bistro_comment(), 'Pasta på fredag?', 'andra medlemmar ser uppdaterad kommentar efter byte');
-- En ny dag nollställer svaren men inte Jag vill hit.
SELECT public.set_next_stop_schedule_v2(pg_temp.uid('Vännerna'), current_date + 8);
SELECT is(
  jsonb_build_array(pg_temp.day_answers('Vännerna'), pg_temp.supporters('Vännerna', 'Pizzerian')),
  '[[], 1]'::jsonb,
  'en ny dag nollställer dagsvaren men inte Jag vill hit'
);
SELECT public.set_next_stop_day_response_v2(pg_temp.uid('Vännerna'), 'can');

-- Ta bort förslag
SELECT pg_temp.act_as('bertil');
SELECT throws_ok(
  format('SELECT public.withdraw_next_stop_place_v2(%L, %L)', pg_temp.uid('Vännerna'), pg_temp.proposal('Vännerna', 'Bistron')),
  'P0001', 'Endast förslagsställaren, ägare eller admin kan ta bort förslaget',
  'en annan medlem kan inte ta bort förslaget'
);

SELECT pg_temp.act_as('cecilia');
SELECT public.withdraw_next_stop_place_v2(pg_temp.uid('Vännerna'), pg_temp.proposal('Vännerna', 'Bistron'));
SELECT is(
  jsonb_build_array(pg_temp.selected('Vännerna'), pg_temp.day_answers('Vännerna')),
  '["Pizzerian", ["fits"]]'::jsonb,
  'när nästa stopp tas bort blir det äldsta förslaget nästa stopp och dagen behålls'
);

SELECT public.propose_next_stop_place_v2(pg_temp.uid('Vännerna'), pg_temp.uid('Bistron'));
SELECT is(pg_temp.bistro_comment(), NULL::text, 'ett nytt förslag för samma ställe är tomt');
SELECT public.withdraw_next_stop_place_v2(pg_temp.uid('Vännerna'), pg_temp.proposal('Vännerna','Bistron'));
-- Arkivering av nästa stopp flyttar till nästa förslag.
SELECT pg_temp.act_as('anna');
SELECT public.archive_group_place(pg_temp.uid('Vännerna'), pg_temp.uid('Pizzerian'));
SELECT is(
  jsonb_build_array(pg_temp.selected('Vännerna'), pg_temp.day_answers('Vännerna')),
  '["Kaféet", ["fits"]]'::jsonb,
  'ett arkiverat nästa stopp ersätts av nästa förslag med samma dag och svar'
);

-- Ägaren kan ta bort någon annans förslag.
SELECT lives_ok(
  format('SELECT public.withdraw_next_stop_place_v2(%L, %L)', pg_temp.uid('Vännerna'), pg_temp.proposal('Vännerna', 'Krogen')),
  'ägaren kan ta bort någon annans förslag'
);

SELECT pg_temp.act_as_admin();
SELECT is(
  pg_temp.client_table_privileges('public.next_stop_plans')
    || pg_temp.client_table_privileges('public.next_stop_place_proposals')
    || pg_temp.client_table_privileges('public.next_stop_place_supports')
    || pg_temp.client_table_privileges('public.next_stop_date_responses'),
  ARRAY[]::text[],
  'klienten når inte planeringen direkt'
);

-- Radering av ett registrerat besök
SELECT pg_temp.create_visit('Lunch', 'Vännerna', 'Kaféet', 'bertil', ARRAY['bertil', 'cecilia']);
SELECT pg_temp.create_visit('Middag', 'Vännerna', 'Kaféet', 'bertil', ARRAY['bertil']);
INSERT INTO public.visit_media (visit_id, group_id, storage_path, uploaded_by, mime_type, byte_size, width, height)
VALUES (pg_temp.uid('Lunch'), pg_temp.uid('Vännerna'), 'vannerna/lunch/bild.jpg', pg_temp.uid('bertil'), 'image/jpeg', 1234, 800, 600);
INSERT INTO public.memberships (group_id, user_id, role, status)
VALUES (pg_temp.uid('Grannarna'), pg_temp.uid('bertil'), 'member', 'active');
INSERT INTO public.visit_group_links (visit_id, group_id, link_type, linked_by)
VALUES (pg_temp.uid('Lunch'), pg_temp.uid('Grannarna'), 'shared', pg_temp.uid('bertil'));

SELECT pg_temp.act_as('cecilia');
SELECT throws_ok(
  format('SELECT public.delete_original_visit(%L, %L)', pg_temp.uid('Vännerna'), pg_temp.uid('Lunch')),
  'P0001', 'Endast registreraren, ägare eller admin kan radera besöket',
  'en deltagare som inte registrerade besöket kan inte radera det'
);

SELECT pg_temp.act_as('david');
SELECT throws_ok(
  format('SELECT public.delete_original_visit(%L, %L)', pg_temp.uid('Grannarna'), pg_temp.uid('Lunch')),
  'P0001', 'Endast registreraren, ägare eller admin kan radera besöket',
  'ägaren av en grupp besöket delats till kan inte radera det'
);

SELECT pg_temp.act_as('bertil');
SELECT is(
  public.delete_original_visit(pg_temp.uid('Vännerna'), pg_temp.uid('Lunch')),
  ARRAY['vannerna/lunch/bild.jpg'],
  'registreraren kan radera besöket och får bildernas sökvägar för städning'
);
SELECT pg_temp.act_as_admin();
SELECT is(
  (SELECT count(*)::int FROM public.visits WHERE id = pg_temp.uid('Lunch'))
    + (SELECT count(*)::int FROM public.visit_group_links WHERE visit_id = pg_temp.uid('Lunch')),
  0,
  'besöket försvinner från alla grupper'
);

SELECT pg_temp.act_as('anna');
SELECT lives_ok(
  format('SELECT public.delete_original_visit(%L, %L)', pg_temp.uid('Vännerna'), pg_temp.uid('Middag')),
  'gruppens ägare kan radera ett besök som någon annan registrerade'
);

SELECT * FROM finish();
ROLLBACK;
